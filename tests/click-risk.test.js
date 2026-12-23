import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { linkWarning } from "../src/detection/click-risk.js";
import { splitHost } from "../src/ui/host.js";

const neutral = { name: "Sam", address: "sam@neutral.example" };

function warnings(links, sender = neutral) {
  const result = analyzeMessage({ sender, links, text: "Hello", attachments: [] });
  return links.map((link) => linkWarning(link, result, { senderAddress: sender.address }));
}

test("a link whose text shows another domain is interrupted and names both", () => {
  const [warning] = warnings([{ text: "paypal.com", href: "https://evil-site.net/login" }]);
  assert.equal(warning.kind, "mismatch");
  assert.equal(warning.shown, "paypal.com");
  assert.equal(warning.destination, "evil-site.net");
  assert.match(warning.reason, /paypal\.com/u);
  assert.match(warning.reason, /evil-site\.net/u);
});

test("ordinary links are never interrupted, even next to a flagged one", () => {
  const [bad, good, plain] = warnings([
    { text: "paypal.com", href: "https://evil-site.net/login" },
    { text: "shop.example", href: "https://shop.example/help" },
    { text: "Read more", href: "https://news.example/story" },
  ]);
  assert.ok(bad);
  assert.equal(good, null);
  assert.equal(plain, null);
});

test("a link to a look-alike of a known brand is interrupted", () => {
  const [warning] = warnings([{ text: "Open your account", href: "https://paypa1.com/account" }]);
  assert.equal(warning.kind, "lookalike");
  assert.equal(warning.destination, "paypa1.com");
  assert.match(warning.reason, /PayPal/u);
});

// Some look-alikes count only because the sender claims that brand; the click warning agrees with the report.
test("a look-alike that counts because the sender claims the brand is interrupted too", () => {
  for (const [name, href, brand] of [
    ["Microsoft Outlook", "https://outlook-secure.example/x", /Microsoft/u],
    ["Chase Bank", "https://chasse.com/x", /Chase/u],
    ["PayPal", "https://paypa1.com/x", /PayPal/u],
  ]) {
    const [warning] = warnings([{ text: "Read the message", href }], { name, address: "x@neutral.example" });
    assert.equal(warning?.kind, "lookalike", name);
    assert.match(warning.reason, brand, name);
  }
});

test("a link to a bare IP address is interrupted", () => {
  const [warning] = warnings([{ text: "View invoice", href: "http://192.0.2.10/invoice" }]);
  assert.equal(warning.kind, "ip");
  assert.equal(warning.destination, "192.0.2.10");
});

test("a sign-in link away from the claimed brand is interrupted; the brand's own sign-in link is not", () => {
  const sender = { name: "PayPal", address: "service@paypal-alerts.example" };
  const [away, own] = warnings(
    [
      { text: "Sign in", href: "https://secure-check.example/session" },
      { text: "Sign in", href: "https://www.paypal.com/signin" },
    ],
    sender,
  );
  assert.equal(away.kind, "signin");
  assert.equal(away.destination, "secure-check.example");
  assert.equal(own, null);
});

test("weak link signals alone never interrupt", () => {
  const [shortener, suffix] = warnings([
    { text: "Details", href: "https://bit.ly/abc" },
    { text: "Details", href: "https://shop.zip/abc" },
  ]);
  assert.equal(shortener, null);
  assert.equal(suffix, null);
});

test("an opaque click tracker is not interrupted because its destination is unknown", () => {
  const [warning] = warnings([{ text: "paypal.com", href: "https://example.r.us-west-1.awstrack.me/opaque" }]);
  assert.equal(warning, null);
});

test("nothing is interrupted without a checked result", () => {
  const link = { text: "paypal.com", href: "https://evil-site.net/login" };
  assert.equal(linkWarning(link, null, {}), null);
  assert.equal(linkWarning(link, { status: "unavailable", findings: [] }, {}), null);
  assert.equal(linkWarning({ text: "x", href: "mailto:a@b.example" }, { status: "checked", findings: [] }, {}), null);
});

test("a warning carries the registrable domain and marks cut link text", () => {
  const long = "secure-login.account-verification.customer-support-portal.billing.different-domain-name.example";
  assert.ok(long.length >= 90);
  const [mismatch] = warnings([{ text: "paypal.com", href: `https://${long}/login` }]);
  assert.equal(mismatch.destination, long);
  assert.equal(mismatch.registrable, "different-domain-name.example");
  const [ip] = warnings([{ text: "View the invoice " + "for October ".repeat(10), href: "http://192.0.2.10/invoice" }]);
  assert.equal(ip.registrable, "192.0.2.10");
  assert.ok(ip.text.length <= 80);
  assert.ok(ip.text.endsWith("…"));
  const [short] = warnings([{ text: "View invoice", href: "http://192.0.2.10/invoice" }]);
  assert.equal(short.text, "View invoice");
  const [brand] = warnings([{ text: "paypal.com", href: "https://paypal.com.account-verify.example/login" }]);
  assert.equal(brand.registrable, "account-verify.example");
});

test("splitHost singles out the registrable domain, including internationalised and IP hosts", () => {
  assert.deepEqual(splitHost("paypal.com.account-verify.example", "account-verify.example"), {
    prefix: "paypal.com.",
    domain: "account-verify.example",
  });
  assert.deepEqual(splitHost("xn--pypal-4ve.example", "xn--pypal-4ve.example"), {
    prefix: "",
    domain: "xn--pypal-4ve.example",
  });
  assert.deepEqual(splitHost("login.xn--pypal-4ve.example", "xn--pypal-4ve.example"), {
    prefix: "login.",
    domain: "xn--pypal-4ve.example",
  });
  assert.deepEqual(splitHost("192.0.2.10", "192.0.2.10"), { prefix: "", domain: "192.0.2.10" });
  assert.deepEqual(splitHost("odd.example", ""), { prefix: "", domain: "odd.example" });
});

// The hosts the report names in its link-lookalike details ("A link goes to <host>, which imitates <brand>.").
function lookalikeHosts(result) {
  const finding = result.findings.find(({ code, points }) => code === "link-lookalike" && points > 0);
  return new Set(
    (finding?.details ?? [])
      .map((detail) => /^A link goes to (\S+), which imitates /u.exec(detail)?.[1])
      .filter(Boolean),
  );
}

test("every link the report flags as a look-alike gets a warning, also when the links imitate different brands", () => {
  const sender = { name: "Chase Bank", address: "x@neutral.example" };
  const links = [
    { text: "Read", href: "https://paypa1.com/x" },
    { text: "Read", href: "https://chasse.com/x" },
  ];
  const result = analyzeMessage({ sender, links, text: "Hello", attachments: [] });
  assert.deepEqual([...lookalikeHosts(result)], ["paypa1.com", "chasse.com"]);
  const [paypal, chase] = links.map((link) => linkWarning(link, result, { senderAddress: sender.address }));
  assert.equal(paypal?.kind, "lookalike");
  assert.match(paypal.reason, /looks like PayPal/u);
  assert.equal(chase?.kind, "lookalike");
  assert.match(chase.reason, /looks like Chase/u);
});

test("for every corpus message and its evasion variants, each link behind a link-lookalike finding gets a warning", async () => {
  const { corpus, corpusOptions } = await import("./fixtures/corpus.js");
  const { variants } = await import("./fixtures/evasions.js");
  const { inspectLink } = await import("../src/detection/links.js");
  const { defaultCatalog } = await import("../src/detection/catalog.js");
  const { senderDomain } = await import("../src/detection/domains.js");
  const cases = [
    ...corpus.map((entry) => ({ entry, key: entry.id, snapshot: entry.snapshot })),
    ...Array.from(variants(corpus), ({ entry, key, snapshot }) => ({ entry, key, snapshot })),
  ];
  let flagged = 0;
  for (const { entry, key, snapshot } of cases) {
    const result = analyzeMessage(snapshot, corpusOptions(entry));
    const hosts = lookalikeHosts(result);
    if (!hosts.size) continue;
    const senderAddress = snapshot.sender?.address;
    const senderOrganization = senderDomain(senderAddress)?.organization;
    for (const link of snapshot.links ?? []) {
      const host = inspectLink(link, defaultCatalog, { senderOrganization }).destination?.host;
      if (!hosts.has(host)) continue;
      flagged++;
      assert.notEqual(linkWarning(link, result, { senderAddress }), null, `${key}: ${link.href}`);
    }
  }
  assert.ok(flagged > 0, `the corpus holds look-alike links (${flagged})`);
});

// A first message from a sender the reader has never had mail from: the result is quiet but can't be vouched for.
const newSender = { name: "Ann", address: "ann@acme-billing.example" };

function newSenderWarnings(links, options = { firstContact: true }) {
  const result = analyzeMessage({ sender: newSender, links, text: "Hello", attachments: [] }, options);
  return { result, warned: links.map((link) => linkWarning(link, result, { senderAddress: newSender.address })) };
}

// A link to another site is what makes such a message one that can't be vouched for.
const elsewhere = { text: "Read the notes", href: "https://notes.example/story" };

test("a new sender's sign-in, pay, verify, review and download links ask, on its own domain or elsewhere", () => {
  const links = [
    { text: "Sign in", href: "https://acme-billing.example/account" },
    { text: "Read more", href: "https://portal.example/login" },
    { text: "Pay now", href: "https://acme-billing.example/invoice" },
    { text: "Verify your email", href: "https://pay-portal.example/v" },
    { text: "Review the document", href: "https://pay-portal.example/r" },
    { text: "Download the file", href: "https://acme-billing.example/get" },
    { text: "Download", href: "https://files.example/get" },
  ];
  const { result, warned } = newSenderWarnings(links);
  assert.ok(result.unvouched);
  assert.deepEqual(
    warned.map((warning) => warning?.kind),
    links.map(() => "new-sender"),
  );
  assert.equal(warned[0].destination, "acme-billing.example");
  assert.equal(warned[0].registrable, "acme-billing.example");
  assert.equal(warned[0].text, "Sign in");
  assert.equal(
    warned[3].reason,
    "This is the first message from acme-billing.example, and this link asks you to sign in, pay or open something at pay-portal.example.",
  );
});

test("plain links of a new sender open as usual", () => {
  const { result, warned } = newSenderWarnings([
    elsewhere,
    { text: "Unsubscribe", href: "https://acme-billing.example/unsubscribe" },
    { text: "Our article", href: "https://acme-billing.example/blog" },
  ]);
  assert.ok(result.unvouched);
  assert.deepEqual(warned, [null, null, null]);
});

test("the same action link asks nothing when the sender is not new to the reader", () => {
  const { result, warned } = newSenderWarnings(
    [elsewhere, { text: "Pay now", href: "https://pay-portal.example/i" }],
    {},
  );
  assert.equal(result.unvouched, undefined);
  assert.deepEqual(warned, [null, null]);
});

test("a new sender's action link to a catalog brand opens as usual, unless anyone can publish that page", () => {
  const { result, warned } = newSenderWarnings([
    elsewhere,
    { text: "Sign in", href: "https://www.paypal.com/signin" },
    { text: "Review the form", href: "https://docs.google.com/forms/d/e/abc/viewform" },
  ]);
  assert.ok(result.unvouched);
  assert.equal(warned[1], null);
  assert.equal(warned[2]?.kind, "new-sender");
});

test("on a warning a new sender's action links still ask, after the strong findings", () => {
  const { result, warned } = newSenderWarnings([
    { text: "paypal.com", href: "https://evil-site.net/login" },
    { text: "Pay now", href: "https://pay-portal.example/i" },
    { text: "Our article", href: "https://acme-billing.example/blog" },
  ]);
  assert.notEqual(result.label, "Safe");
  assert.equal(result.unvouched, undefined);
  assert.equal(warned[0].kind, "mismatch");
  assert.equal(warned[1].kind, "new-sender");
  assert.equal(warned[2], null);
});

test("a new sender's action link asks among many links, and a footer link does not", () => {
  const padding = Array.from({ length: 12 }, (_, index) => ({
    text: "",
    href: "https://acme-billing.example/p/" + index,
  }));
  const { warned } = newSenderWarnings([
    ...padding,
    { text: "Sign in to listen", href: "https://acme-billing.example/voicemail" },
    { text: "Update your preferences", href: "https://acme-billing.example/list" },
  ]);
  assert.equal(warned[12]?.kind, "new-sender");
  assert.equal(warned[13], null);
});

test("a new sender's own sign-in or document link alone leaves the message unvouched, and that link asks", () => {
  for (const text of ["Sign in to listen", "View document"]) {
    const { result, warned } = newSenderWarnings([{ text, href: "https://acme-billing.example/s/1" }]);
    assert.deepEqual(result.unvouched, { sender: "acme-billing.example", reason: "action" }, text);
    assert.equal(warned[0]?.kind, "new-sender", text);
  }
});

test("in the inbox corpus, a result that names an action link has a link that asks", async () => {
  const { inboxCorpus } = await import("./fixtures/corpus-inbox.js");
  let checked = 0;
  for (const { id, snapshot, ownAddress } of inboxCorpus) {
    const result = analyzeMessage(snapshot, { ownAddress, firstContact: true, firstAddress: true });
    if (result.unvouched?.reason !== "action") continue;
    checked++;
    const asking = snapshot.links.filter((link) =>
      linkWarning(link, result, { senderAddress: snapshot.sender.address }),
    );
    assert.ok(asking.length > 0, id);
  }
  assert.ok(checked >= 3, "the corpus holds own-site action links");
});
