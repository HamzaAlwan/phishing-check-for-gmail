import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { findTracker, unwrapTracker } from "../src/detection/trackers.js";

const codes = (result) => result.findings.map(({ code }) => code);
const run = (text, href, address = "news@acme.example") =>
  analyzeMessage({ sender: { name: "Acme", address }, links: [{ text, href }], text: "News", attachments: [] });

test("newly listed mail trackers and link-protection services are recognised", () => {
  for (const href of [
    "https://clicks.mlsend.com/abc",
    "https://x.mjt.lu/lnk/abc",
    "https://shop.lt.acemlnb.com/Prod/link-tracker?x=1",
    "https://via.intercom-clicks.com/x",
    "https://protect-us.mimecast.com/s/abc",
    "https://linkprotect.cudasvc.com/url?a=x",
    "https://secure-web.cisco.com/1abc/https%3A%2F%2Fshop.example%2F",
  ]) {
    assert.ok(findTracker(new URL(href)), href);
  }
});

test("Barracuda and Cisco rewrites are decoded to the real destination", () => {
  assert.equal(
    unwrapTracker(new URL("https://linkprotect.cudasvc.com/url?a=https%3a%2f%2fevil.example%2flogin&c=E,1,x&typo=1"))
      ?.hostname,
    "evil.example",
  );
  assert.equal(
    unwrapTracker(new URL("https://secure-web.cisco.com/1Abc-XYZ/https%3A%2F%2Fevil.example%2Flogin"))?.hostname,
    "evil.example",
  );
  const decoded = run("www.acme.example", "https://linkprotect.cudasvc.com/url?a=https%3a%2f%2fevil.example%2f&c=E");
  assert.ok(codes(decoded).some((code) => code.includes("mismatch")));
});

test("the sender's own domain shown over an unlisted tracker is no longer Suspicious alone", () => {
  const result = run("www.acme.example", "https://click.unlisted-esp.example/abc");
  assert.equal(result.label, "Safe", String(result.score));
  assert.ok(codes(result).includes("link-own-domain-mismatch"));
  // Without a click-tracking host name it stays a full mismatch: that is the classic disguise.
  assert.ok(codes(run("www.acme.example", "https://acme-billing.example/pay")).includes("link-domain-mismatch"));
  const listed = run("www.acme.example", "https://clicks.mlsend.com/abc");
  assert.deepEqual(codes(listed), ["link-tracked"]);
});

test("a third-party brand shown over a different destination keeps full weight", () => {
  const result = run("www.paypal.com", "https://click.unlisted-esp.example/abc");
  assert.ok(codes(result).includes("link-domain-mismatch"));
  assert.ok(result.score >= 25);
  // A mismatch is full weight when the sender's own name points somewhere else and something else is wrong too.
  const withRequest = analyzeMessage({
    sender: { name: "Acme", address: "news@acme.example" },
    links: [{ text: "www.acme.example", href: "https://acme-login.example/x" }],
    text: "Please confirm your password.",
    attachments: [],
  });
  assert.notEqual(withRequest.label, "Safe");
});

test("newly listed shorteners count", () => {
  for (const href of [
    "https://ow.ly/abc",
    "https://buff.ly/abc",
    "https://tiny.cc/abc",
    "https://v.gd/abc",
    "https://t.ly/abc",
    "https://s.id/abc",
  ]) {
    assert.ok(codes(run("Read more", href)).includes("link-shortener"), href);
  }
});

// ROADMAP 3.17, false alarms on today's mail (2026-11-26), candidate 2. c.gle is Google's own short-link host in its
// mail; any other site's name over it stays unverified, and a brand the sender doesn't own still counts as a mismatch.
// dm-cn.aliyuncs.com stays unlisted: Alibaba Cloud documents it only as Direct Mail's unsubscribe endpoint.
test("Google's c.gle links in Google's own mail are tracked, not mismatched", () => {
  assert.equal(
    findTracker(new URL("https://c.gle/ANiao5r1AbCdEf"), { senderOrganization: "google.com" })?.name,
    "Google",
  );
  assert.equal(findTracker(new URL("https://c.gle/ANiao5r1AbCdEf")), null);
  const result = run("studio.example", "https://c.gle/ANiao5r1AbCdEf", "no-reply@google.com");
  assert.deepEqual(codes(result), ["link-tracked"]);
  assert.equal(result.label, "Safe");
});

test("a brand the sender doesn't own, shown over c.gle, is still a mismatch", () => {
  for (const address of ["billing@pay-desk.example", "news@acme.example"]) {
    const result = run("www.paypal.com", "https://c.gle/ANiao5r1AbCdEf", address);
    assert.ok(codes(result).includes("link-domain-mismatch"), address);
    assert.notEqual(result.label, "Safe", address);
  }
});

// The same security report says attackers borrow c.gle links, so the entry counts only in mail from Google's own
// domain: from anyone else, another site's name over a c.gle link is a mismatch like over any unknown host.
test("another sender's c.gle link under a site's name is still a mismatch", () => {
  const result = run("studio.example", "https://c.gle/ANiao5r1AbCdEf", "news@acme.example");
  assert.ok(codes(result).includes("link-domain-mismatch"));
  assert.ok(!codes(result).includes("link-tracked"));
  assert.notEqual(result.label, "Safe");
});

// Until 2026-12-10 this host was left unlisted for want of a source; the entry in trackers.js now names the evidence.
test("a Direct Mail address without a readable destination hides nothing a brand name can borrow", () => {
  const unreadable = "https://dm-cn.aliyuncs.com/trace/v1/click?x=1";
  assert.deepEqual(codes(run("forum.acme.example", unreadable)), ["link-tracked"]);
  assert.ok(codes(run("www.paypal.com", unreadable)).includes("link-domain-mismatch"));
});

// Alibaba Cloud Direct Mail click tracking: a signed address on the service's own host that carries the destination.
const DIRECT_MAIL =
  "https://dm-cn.aliyuncs.com/trace/v1/report?bid=2026115&env=abc&msgid=x1&to=abc&ts=1793879191&type=0&url=";
const directMail = (destination) => DIRECT_MAIL + encodeURIComponent(destination) + "&v=1.0&sign=0123abcd";

test("Alibaba Direct Mail click tracking is decoded to the real destination", () => {
  assert.equal(findTracker(new URL(directMail("https://discord.com/invite/x")))?.name, "Alibaba Cloud Direct Mail");
  assert.equal(unwrapTracker(new URL(directMail("https://discord.com/invite/x")))?.hostname, "discord.com");
  const honest = run("discord.com", directMail("https://discord.com/invite/x"));
  assert.deepEqual(codes(honest), []);
  assert.equal(honest.label, "Safe");
  const disguised = run("www.paypal.com", directMail("https://evil.example/login"));
  assert.ok(codes(disguised).includes("link-domain-mismatch"));
});

test("only the tracking address of the Direct Mail host is a tracker", () => {
  // Without a destination the link stays a tracker whose end is unknown.
  const bare = "https://dm-cn.aliyuncs.com/trace/v1/report?bid=1&sign=0123abcd";
  assert.equal(unwrapTracker(new URL(bare)), null);
  assert.deepEqual(codes(run("Open", bare)), ["link-tracked"]);
  // Two destinations are ambiguous, and another path on the host is not the tracking redirect.
  assert.equal(unwrapTracker(new URL(directMail("https://a.example/") + "&url=https%3A%2F%2Fb.example%2F")), null);
  assert.equal(unwrapTracker(new URL("https://dm-cn.aliyuncs.com/other?url=https%3A%2F%2Fa.example%2F")), null);
  // Alibaba's storage hosts hold anyone's files and are no tracker.
  for (const href of [
    "https://files.oss-cn-hangzhou.aliyuncs.com/x.html",
    "https://aliyuncs.com/",
    "https://dm-cn.aliyuncs.com.evil.example/trace/v1/report",
  ])
    assert.equal(findTracker(new URL(href)), null, href);
});

test("the regional Direct Mail hosts are decoded like the Chinese one, and no other name is", () => {
  for (const region of ["cn", "sg", "us", "de"]) {
    const href = `https://dm-${region}.aliyuncs.com/trace/v1/report?bid=1&url=https%3A%2F%2Fevil.example%2Fx&sign=0123abcd`;
    assert.equal(findTracker(new URL(href))?.name, "Alibaba Cloud Direct Mail", region);
    assert.equal(unwrapTracker(new URL(href))?.hostname, "evil.example", region);
  }
  const unknown = new URL("https://dm-xx.aliyuncs.com/trace/v1/report?url=https%3A%2F%2Fevil.example%2Fx");
  assert.equal(findTracker(unknown), null);
  assert.equal(unwrapTracker(unknown), null);
});
