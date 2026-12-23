import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";

const link = (host, text = "Read the notes") => ({ text, href: `https://${host}/page` });
const mail = (fields = {}) => ({
  sender: { name: "Sam", address: "sam@acme.example" },
  links: [],
  text: "Here are the notes from today.",
  attachments: [],
  ...fields,
});
const fresh = (fields, options) => analyzeMessage(mail(fields), { firstContact: true, ...options });
const elsewhere = { links: [link("pay.example")] };
const gmailSender = { sender: { name: "Sam", address: "Sam.Lee@gmail.com" } };

test("a quiet message from a new sender with a link elsewhere is not vouched for", () => {
  const result = fresh(elsewhere);
  assert.equal(result.label, "Safe");
  assert.equal(result.score, 0);
  assert.deepEqual(result.unvouched, { sender: "acme.example", reason: "link", site: "pay.example", moreSites: 0 });
});

test("several sites are counted once each", () => {
  const links = [link("pay.example"), link("www.pay.example"), link("two.example"), link("three.example")];
  assert.deepEqual(fresh({ links }).unvouched, {
    sender: "acme.example",
    reason: "link",
    site: "pay.example",
    moreSites: 2,
  });
});

test("the reason is the link, then the attachment, then a weak sign", () => {
  const attachments = ["report.pdf"];
  const weak = { text: "Dear customer, here are the notes." };
  assert.equal(fresh({ ...elsewhere, ...weak, attachments }).unvouched.reason, "link");
  assert.deepEqual(fresh({ ...weak, attachments }).unvouched, { sender: "acme.example", reason: "attachment" });
  assert.ok(fresh(weak).score > 0);
  assert.deepEqual(fresh(weak).unvouched, { sender: "acme.example", reason: "weak" });
});

test("nothing to act on, or a known sender, leaves the quiet result", () => {
  assert.equal(fresh().unvouched, undefined);
  assert.equal(analyzeMessage(mail(elsewhere)).unvouched, undefined);
});

test("a newsletter's many links are no reason, and only web links are counted", () => {
  const sites = (count) => Array.from({ length: count }, (_, index) => link(`site${index}.example`));
  assert.equal(fresh({ links: sites(8) }).unvouched?.reason, "link");
  assert.equal(fresh({ links: sites(9) }).unvouched?.reason === "link", false);
  const contact = { text: "Write to me", href: "mailto:sam@other.example" };
  assert.equal(fresh({ links: [contact] }).unvouched, undefined);
  assert.equal(fresh({ links: [...sites(8), contact] }).unvouched?.reason, "link");
});

test("links to the sender's own site or a known brand are no reason", () => {
  assert.equal(fresh({ links: [link("help.acme.example")] }).unvouched, undefined);
  assert.equal(fresh({ links: [link("www.paypal.com")] }).unvouched, undefined);
});

test("a redirect is read through to the site it leads to", () => {
  const href = "https://www.google.com/url?q=" + encodeURIComponent("https://pay.example/page");
  assert.equal(fresh({ links: [{ text: "Read the notes", href }] }).unvouched?.site, "pay.example");
});

test("a warning at the reader's sensitivity replaces the middle result", () => {
  const links = [{ text: "Read the notes", href: "http://192.0.2.10/guide" }];
  assert.ok(fresh({ links }, { sensitivity: "standard" }).unvouched);
  const high = fresh({ links }, { sensitivity: "high" });
  assert.equal(high.label, "Suspicious");
  assert.equal(high.unvouched, undefined);
});

test("trusted senders and the reader's own organisation are vouched for", () => {
  assert.equal(fresh(elsewhere, { allowlist: ["acme.example"] }).unvouched, undefined);
  assert.equal(fresh(elsewhere, { ownAddress: "me@acme.example" }).unvouched, undefined);
});

test("a free-mail sender is new by address, also for a reader on the same service", () => {
  const options = { ownAddress: "me@gmail.com" };
  const message = mail({ ...gmailSender, ...elsewhere });
  const result = analyzeMessage(message, { ...options, firstAddress: true });
  assert.equal(result.unvouched.sender, "sam.lee@gmail.com");
  assert.ok(result.findings.some(({ code, points }) => code === "sender-first-contact-address" && points === 0));
  assert.equal(analyzeMessage(message, { ...options, firstContact: true }).unvouched, undefined);
  const own = analyzeMessage(message, { ownAddress: "sam.lee@gmail.com", firstAddress: true });
  assert.equal(own.unvouched, undefined);
});

test("a new free-mail address changes no score, trusted or not", () => {
  const message = mail({ ...gmailSender, text: "Dear customer, please pay invoice 1042 by bank transfer." });
  for (const allowlist of [[], ["sam.lee@gmail.com", "Sam.Lee@gmail.com"]]) {
    const known = analyzeMessage(message, { allowlist });
    const first = analyzeMessage(message, { allowlist, firstAddress: true });
    assert.equal(first.score, known.score);
    assert.deepEqual(first.trust, known.trust);
  }
});

test("passed authentication does not vouch for a new sender", () => {
  const methods = ["spf", "dkim", "dmarc"].map((method) => ({ method, status: "pass" }));
  const headers = { binding: "strong", context: "gmail", methods };
  assert.ok(fresh(elsewhere, { headers }).unvouched);
});

test("a warning from a new free-mail address looks as it did: the note is left out, the new sender is kept", () => {
  const message = mail({ sender: { name: "PayPal", address: "sam.lee@gmail.com" } });
  const { newSender, ...first } = analyzeMessage(message, { firstAddress: true });
  assert.notEqual(first.label, "Safe");
  assert.equal(newSender, "sam.lee@gmail.com");
  assert.deepEqual(first, analyzeMessage(message));
});

test("the result names a new sender, whatever its label, and no sender the reader knows or trusts", () => {
  assert.equal(fresh().newSender, "acme.example");
  assert.equal(fresh(elsewhere).newSender, "acme.example");
  assert.equal(analyzeMessage(mail(elsewhere)).newSender, undefined);
  assert.equal(fresh(elsewhere, { ownAddress: "me@acme.example" }).newSender, undefined);
});

test("a link on the sender's own site that asks the reader to act is a reason", () => {
  const own = (text, path = "/page") => ({ links: [{ text, href: "https://acme.example" + path }] });
  for (const text of ["Sign in to listen", "View document", "Confirm email", "Download the file"]) {
    assert.deepEqual(fresh(own(text)).unvouched, { sender: "acme.example", reason: "action" }, text);
  }
  assert.deepEqual(fresh(own("Open your account", "/login")).unvouched, { sender: "acme.example", reason: "action" });
  assert.equal(fresh(own("Read the notes")).unvouched, undefined);
  assert.equal(analyzeMessage(mail(own("Sign in to listen"))).unvouched, undefined);
});

test("a link elsewhere is named before an action link, and an action link before an attachment", () => {
  const action = { text: "Sign in", href: "https://acme.example/start" };
  assert.equal(fresh({ links: [action, link("pay.example")] }).unvouched.reason, "link");
  assert.equal(fresh({ links: [action], attachments: ["report.pdf"] }).unvouched.reason, "action");
});

test("a sign-in link to a known brand's own site is no reason", () => {
  const brand = { links: [{ text: "Log in", href: "https://www.paypal.com/signin" }] };
  assert.equal(fresh(brand).unvouched, undefined);
});

test("an action link is a reason however many links surround it, so padding cannot switch it off", () => {
  const padding = Array.from({ length: 12 }, (_, index) => ({ text: "", href: "https://acme.example/p/" + index }));
  const action = { text: "Sign in to listen", href: "https://acme.example/voicemail" };
  assert.deepEqual(fresh({ links: [...padding, action] }).unvouched, { sender: "acme.example", reason: "action" });
  assert.equal(fresh({ links: padding }).unvouched, undefined);
});

test("a footer's unsubscribe, preferences and legal links are no reason", () => {
  const footer = ["Unsubscribe", "Update your preferences", "Manage email preferences", "Privacy Statement"];
  for (const text of [...footer, "Cookies statement", "User Agreement", "Microsoft Services Agreement"]) {
    const links = [{ text, href: "https://acme.example/list" }];
    assert.equal(fresh({ links }).unvouched, undefined, text);
  }
  for (const text of ["Sign the agreement", "View your statement"]) {
    const links = [{ text, href: "https://acme.example/list" }];
    assert.equal(fresh({ links }).unvouched?.reason, "action", text);
  }
});

test('a bare "Click here" or "Continue" link is a reason', () => {
  for (const text of ["Click here", "Continue"]) {
    const links = [{ text, href: "https://acme.example/next" }];
    assert.deepEqual(fresh({ links }).unvouched, { sender: "acme.example", reason: "action" }, text);
  }
});

test("a shared file on a large file service counts as a link elsewhere; the service's own pages do not", () => {
  const shared = [
    "https://drive.google.com/file/d/1AbC/view",
    "https://docs.google.com/document/d/1AbC/edit",
    "https://www.dropbox.com/scl/fi/abc/plan.pdf",
    "https://1drv.ms/b/s!abc",
  ];
  for (const href of shared) {
    assert.equal(fresh({ links: [{ text: "The plan", href }] }).unvouched?.reason, "link", href);
  }
  for (const href of ["https://drive.google.com/", "https://www.dropbox.com/plans", "https://onedrive.live.com/"]) {
    const result = fresh({ links: [{ text: "The plan", href }] });
    assert.notEqual(result.unvouched?.site, new URL(href).hostname, href);
  }
});

test("a look-alike letter does not hide a link's request to act", () => {
  const links = [{ text: "S\u0456gn in", href: "https://acme.example/start" }];
  assert.deepEqual(fresh({ links }).unvouched, { sender: "acme.example", reason: "action" });
});

test("a page anyone can publish counts as a link elsewhere, also on a known brand's host", () => {
  const form = { text: "Complete the form", href: "https://docs.google.com/forms/d/e/1FAIpQLSexample/viewform" };
  assert.deepEqual(fresh({ links: [form] }).unvouched, {
    sender: "acme.example",
    reason: "link",
    site: "docs.google.com",
    moreSites: 0,
  });
  assert.equal(fresh({ links: [link("docs.google.com")] }).unvouched, undefined);
});

test("a message that is mostly images is a reason, after links and attachments", () => {
  const images = { count: 1, mostlyImages: true };
  assert.deepEqual(fresh({ images, text: "Scan to keep access" }).unvouched, {
    sender: "acme.example",
    reason: "images",
  });
  assert.equal(fresh({ images, attachments: ["report.pdf"] }).unvouched.reason, "attachment");
  assert.equal(fresh({ images: { count: 1, mostlyImages: false } }).unvouched, undefined);
  assert.equal(analyzeMessage(mail({ images })).unvouched, undefined);
});
