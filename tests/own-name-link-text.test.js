// ROADMAP 3.17, false alarms on today's mail (2026-11-26), candidate 1: link text that names only the sender's own
// domain over a link to another site impersonates nobody once the From address is known to be genuine (a blog
// service's notice whose social links read "blogs.example"). The exemption is narrow: it needs Gmail's report with
// DMARC passed for the sender (headers read), and never applies to a catalog brand's address, to the reader's own
// organisation, to a destination that carries the sender's name (the classic disguise "acme.example" over
// "acme-billing.example"), or to a link that another link rule flags. Without headers the text is the classic
// disguise and keeps its full weight.
import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";

const report = (dmarc) => ({
  binding: "strong",
  source: "From Gmail",
  context: "gmail",
  methods: [
    { method: "spf", status: "pass" },
    { method: "dkim", status: "pass" },
    { method: "dmarc", status: dmarc },
  ],
  passedFor: { dkim: [], spf: null },
  replyTo: null,
});
const PASSED = report("pass");
const run = (address, links, { text = "See the latest below.", ownAddress, headers = PASSED, sensitivity } = {}) =>
  analyzeMessage(
    { sender: { name: "Notices", address }, links, text, attachments: [] },
    { ...(ownAddress && { ownAddress }), ...(headers && { headers }), ...(sensitivity && { sensitivity }) },
  );
const codes = (result) => result.findings.map(({ code }) => code);
const mismatch = (result) => codes(result).some((code) => code.endsWith("domain-mismatch"));

test("the sender's own domain as link text over another site is no mismatch once DMARC passed", () => {
  for (const href of [
    "https://twitter.com/blogsnotices",
    "https://www.facebook.com/blogsnotices",
    "https://www.instagram.com/blogsnotices/",
    "https://www.youtube.com/@blogsnotices",
  ]) {
    for (const sensitivity of ["standard", "high"]) {
      const result = run("donotreply@blogs.example", [{ text: "www.blogs.example", href }], { sensitivity });
      assert.ok(!mismatch(result), href);
      assert.equal(result.label, "Safe", href + " " + sensitivity);
    }
  }
});

test("without Gmail's DMARC pass the sender's own domain over another site stays a mismatch", () => {
  for (const headers of [null, report("fail"), report("none"), { ...PASSED, binding: "weak" }]) {
    const result = run("donotreply@blogs.example", [{ text: "blogs.example", href: "https://twitter.com/blogs" }], {
      headers,
    });
    assert.ok(codes(result).includes("link-domain-mismatch"), JSON.stringify(headers?.methods?.[2]));
    assert.notEqual(result.label, "Safe");
  }
});

test("a catalog brand's own domain over another site stays a mismatch", () => {
  for (const [address, text, href] of [
    ["service@paypal.com", "www.paypal.com", "https://account-review.example/login"],
    ["no-reply@google.com", "google.com", "https://secure-check.example/"],
  ]) {
    const result = run(address, [{ text, href }]);
    assert.ok(codes(result).includes("link-domain-mismatch"), text);
    assert.notEqual(result.label, "Safe", text);
  }
});

test("the reader's own organisation shown over another site stays a mismatch", () => {
  const result = run(
    "it-support@contoso.example",
    [{ text: "portal.contoso.example", href: "https://mail-quota.example/x" }],
    { ownAddress: "me@contoso.example" },
  );
  assert.ok(codes(result).includes("link-domain-mismatch"));
  assert.notEqual(result.label, "Safe");
});

test("a destination that carries the sender's name stays a mismatch", () => {
  for (const href of [
    "https://acme-billing.example/pay",
    "https://login-acme.example/",
    "https://acmeservices.example/",
  ]) {
    const result = run("news@acme.example", [{ text: "www.acme.example", href }]);
    assert.ok(codes(result).includes("link-domain-mismatch"), href);
    assert.equal(result.label, "Suspicious", href);
  }
});

test("the sender's own domain over a link another rule flags stays a mismatch", () => {
  for (const href of [
    "https://bit.ly/3abcdef",
    "http://192.0.2.10/login",
    "https://www.paypa1.com/signin",
    "https://files.cdn-host.example/update.exe",
    "https://sites.google.com/view/acme-account",
  ]) {
    const result = run("news@acme.example", [{ text: "acme.example", href }]);
    assert.ok(codes(result).includes("link-domain-mismatch"), href);
    assert.notEqual(result.label, "Safe", href);
  }
});

test("another site's name beside the sender's own still counts", () => {
  const result = run("news@acme.example", [{ text: "acme.example and paypal.com", href: "https://twitter.com/acme" }]);
  assert.ok(codes(result).includes("link-domain-mismatch"));
});
