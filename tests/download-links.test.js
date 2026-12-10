import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { linkWarning } from "../src/detection/click-risk.js";

const run = (links, { address = "news@contoso.example", text = "Please see below." } = {}) =>
  analyzeMessage({ sender: { name: "Sender", address }, links, text, attachments: [] });
const find = (result, code) => result.findings.find((finding) => finding.code === code);
const codes = (result) => result.findings.map(({ code }) => code);

test("a link to a program or disk-image file on another owner's site adds 25 and interrupts a click", () => {
  for (const href of [
    "https://files.cdn-host.example/tools/setup.exe",
    "https://cdn-host.example/a/update.ISO",
    "https://x.example/b/Install.msi?x=1",
    "https://x.example/app.apk",
    "https://x.example/viewer.dmg#a",
    "https://x.example/remote.rdp",
    "https://x.example/c/notes.one",
  ]) {
    const link = { text: "Get it here", href };
    const result = run([link]);
    assert.equal(find(result, "link-file-download")?.points, 25, href);
    assert.equal(result.label, "Suspicious", href);
    const warning = linkWarning(link, result, { senderAddress: "news@contoso.example" });
    assert.equal(warning?.kind, "download", href);
    assert.match(warning.reason, /can run a program/u);
  }
});

test("a document-style label over a program, script or web-page file adds 28 instead", () => {
  for (const [text, href] of [
    ["View invoice", "https://billing-docs.example/inv/INV-2291.exe"],
    ["Open the document", "https://x.example/doc/scan.js"],
    ["View your document", "https://share-file.example/d/Statement_Nov.html"],
    ["Rechnung ansehen", "https://x.example/r/rechnung.htm"],
    ["Voicemail (0:42)", "https://x.example/vm/message.svg"],
    ["Download PDF", "https://x.example/f/report.pdf.exe"],
  ]) {
    const result = run([{ text, href }]);
    assert.equal(find(result, "link-file-disguised")?.points, 28, text);
    assert.ok(!codes(result).includes("link-file-download"), text);
    assert.equal(result.label, "Suspicious", text);
    assert.equal(
      linkWarning({ text, href }, result, { senderAddress: "news@contoso.example" })?.kind,
      "download",
      text,
    );
  }
});

test("help pages ending in .html, PDF and Office files, and the sender's own downloads stay unflagged", () => {
  for (const [text, href, address] of [
    ["Read the documentation", "https://docs.fabrikam.example/guide/setup.html"],
    ["Track your parcel", "https://www.dhl.com/gb-en/home/tracking.html"],
    ["Download the user guide", "https://help.fabrikam.example/download.html"],
    ["View invoice", "https://billing.fabrikam.example/inv/INV-2291.pdf"],
    ["Open the document", "https://files.fabrikam.example/q3/report.docx"],
    ["Download the installer", "https://downloads.contoso.example/v4/setup.exe", "news@contoso.example"],
    ["View your statement", "https://contoso.example/statements/nov.html", "billing@contoso.example"],
    ["Get the app", "https://www.microsoft.com/en-us/download/confirmation.aspx?id=1"],
    ["Our office", "https://maps.example/place/web.archive.org/example.com"],
    ["Source", "https://code.example/repo/src/app.js"],
  ]) {
    const result = run([{ text, href }], address ? { address } : {});
    assert.ok(!codes(result).some((code) => code.startsWith("link-file-")), `${text} ${href}`);
    assert.equal(result.score, 0, `${text} ${href}`);
  }
});
