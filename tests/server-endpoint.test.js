// ROADMAP 3.17 candidate A (rejected, November 2026): reading an ISAPI-style ".dll?query" link as a server page
// would clear six 2001-2002 legitimate emails but lost a held-back 2025 phishing email whose only signal was such a
// link, so a .dll link stays a download. A .exe, .msi or other program with a query string is a download in any case:
// signed and tokenised download links (presigned storage URLs, release mirrors) put the file name in the path and the
// signature in the query. These cases guard both decisions.
import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { linkWarning } from "../src/detection/click-risk.js";

const SENDER = "news@contoso.example";
const run = (links, text = "Please see below.") =>
  analyzeMessage({ sender: { name: "Sender", address: SENDER }, links, text, attachments: [] });
const codes = (result) => result.findings.map(({ code }) => code);

test("a .dll link with a query string is still read as a program download (candidate A rejected)", () => {
  for (const [text, href] of [
    ["Check the online version here", "http://travel.fabrikam.example/pub/agent.dll?qscr=open&itid=12345678"],
    ["View item", "http://auction.fabrikam.example/ws/ISAPI.dll?ViewItem&item=1566539449"],
    ["Daily chart", "http://www.chartshop.example/scripts/runisa.DLL?AO:495SHOP::DAILY"],
  ]) {
    const result = run([{ text, href }]);
    assert.ok(codes(result).includes("link-file-download"), href);
    assert.equal(linkWarning({ text, href }, result, { senderAddress: SENDER })?.kind, "download", href);
  }
});

test("a program with a query string is still a download, whatever the query says", () => {
  for (const href of [
    "https://files.cdn-host.example/invoice.exe?id=1",
    "https://dl.cdn-host.example/setup.exe?token=9f2c1a7b&expires=1767225600",
    "https://bucket.s3.amazonaws.com/update.msi?X-Amz-Signature=abc&X-Amz-Expires=600",
    "https://x.example/b/photo.scr?x=1",
    "https://x.example/b/helper.DLL",
    "https://x.example/b/helper.dll?",
  ]) {
    const result = run([{ text: "Get it here", href }]);
    assert.ok(codes(result).includes("link-file-download"), href);
    assert.equal(result.label, "Suspicious", href);
  }
});

test("a script or web page labelled as a document is still disguised with a query string", () => {
  for (const [text, href] of [
    ["View invoice", "https://billing-docs.example/inv/INV-2291.exe?id=1"],
    ["Open the document", "https://x.example/doc/scan.js?v=2"],
    ["View your statement", "https://share-file.example/d/Statement_Nov.html?id=8812"],
    ["Download PDF", "https://x.example/f/report.pdf.scr?dl=1"],
  ]) {
    const result = run([{ text, href }]);
    assert.ok(codes(result).includes("link-file-disguised"), text + " " + href);
    assert.equal(result.label, "Suspicious", href);
  }
});

test("a program download behind a redirect page is still a download", () => {
  for (const href of [
    "https://www.google.com/url?q=https://files.cdn-host.example/setup.exe?token=1",
    "https://www.google.com/url?q=https%3A%2F%2Ffiles.cdn-host.example%2Finvoice.exe%3Fid%3D1",
  ]) {
    const result = run([{ text: "Get it here", href }]);
    assert.ok(codes(result).includes("link-file-download"), href);
  }
});
