// ROADMAP 3.17, false alarms on today's mail (2026-11-26), candidate 3: a catalog brand's own mail linking to its own
// help centre on a customer-support platform (<brand>.zendesk.com/hc/...) is not a look-alike. The exemption is the
// narrowest one: Gmail's report must show DMARC passed for a sender on that brand's own domain, the host must be
// exactly the brand's catalog key on a listed platform (Zendesk only: support.zendesk.com, "Host mapping - Changing the
// URL of your help center", checked 2026-11-26), and the path must be the help centre's /hc/. Phishing in Nazario 2024
// links to such a help centre from other senders' domains, so those keep the finding.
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
const HELP = "https://dropbox.zendesk.com/hc/en-us/articles/360001234567";
const run = (address, href, { headers = report("pass"), name = "Dropbox", text = "Visit our Help Centre" } = {}) =>
  analyzeMessage(
    { sender: { name, address }, links: [{ text, href }], text: "Your files are ready.", attachments: [] },
    headers ? { headers } : {},
  );
const codes = (result) => result.findings.map(({ code }) => code);

test("a brand's own mail linking to its own Zendesk help centre is not a look-alike", () => {
  for (const address of ["no-reply@dropbox.com", "notices@email.dropbox.com"]) {
    const result = run(address, HELP);
    assert.ok(!codes(result).includes("link-lookalike"), address);
    assert.equal(result.label, "Safe", address);
  }
});

test("without Gmail's DMARC pass the help-centre link stays a look-alike", () => {
  for (const headers of [null, report("fail"), report("none"), { ...report("pass"), binding: "weak" }]) {
    const result = run("no-reply@dropbox.com", HELP, { headers });
    assert.ok(codes(result).includes("link-lookalike"), JSON.stringify(headers?.methods?.[2] ?? null));
    assert.notEqual(result.label, "Safe");
  }
});

test("the brand's help centre linked from another sender's domain stays a look-alike", () => {
  for (const address of [
    "transfer@files-notice.example",
    "dropbox@gmail.com",
    "no-reply@dropbox.example",
    "service@paypal.com",
  ]) {
    const result = run(address, HELP);
    assert.ok(codes(result).includes("link-lookalike"), address);
    assert.notEqual(result.label, "Safe", address);
  }
});

test("only the exact brand key on a listed platform, on its help-centre path, is exempt", () => {
  for (const href of [
    "https://dropbox-help.zendesk.com/hc/en-us",
    "https://help.dropbox.zendesk.com/hc/en-us",
    "https://dropbox.zendesk.com/access/unauthenticated",
    "https://dropbox.zendesk.com/",
    "https://dropbox.freshdesk.com/support/home",
    "https://dropbox.zendesk.com.files-notice.example/hc/en-us",
  ]) {
    const result = run("no-reply@dropbox.com", href);
    assert.ok(codes(result).includes("link-lookalike"), href);
    assert.notEqual(result.label, "Safe", href);
  }
});
