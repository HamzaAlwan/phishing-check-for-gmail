// ROADMAP 3.17 candidate C (rejected, November 2026): link text showing another site's name over a link to the
// sender's own domain stays a full mismatch. Weakening it when the shown name is no catalog brand cleared 62 to 68
// genuine 2002 newsletters ("Dilbert.com", "News.com: Top CIOs" over the publisher's click tracker) but lost a
// held-back 2025 phishing email that does exactly that. These cases guard the decision and the cases any later
// change must keep.
import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";

const run = (address, links, text = "See the latest below.") =>
  analyzeMessage({ sender: { name: "News", address }, links, text, attachments: [] });
const codes = (result) => result.findings.map(({ code }) => code);

test("another site's name over the sender's own destination is still a mismatch", () => {
  for (const [text, href] of [
    ["Dilbert.com", "http://ummail4.unitedmedia.example/c/abc123"],
    ["SecureDocs.com", "https://unitedmedia.example/view?id=7"],
    ["http://www.voltexx.example", "https://www.unitedmedia.example/r/1"],
  ]) {
    const result = run("news@unitedmedia.example", [{ text, href }]);
    assert.ok(codes(result).includes("link-domain-mismatch"), text);
    assert.equal(result.label, "Suspicious", text);
  }
});

test("a brand, a look-alike or a publishing platform over any destination stays a mismatch", () => {
  for (const [address, text, href] of [
    ["billing@payments-desk.example", "paypal.com", "https://payments-desk.example/login"],
    ["billing@payments-desk.example", "www.paypa1.com", "https://payments-desk.example/login"],
    ["billing@payments-desk.example", "docs.example.com", "https://payments-desk.web.app/doc"],
  ]) {
    const result = run(address, [{ text, href }]);
    assert.ok(codes(result).includes("link-domain-mismatch"), text);
    assert.notEqual(result.label, "Safe", text);
  }
});
