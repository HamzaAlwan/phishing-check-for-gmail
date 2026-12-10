// A sender you trust, proven by Gmail's report (DMARC passed), linking to its own domain: the link text may show any
// site (a privacy notice that prints an authority's address over the sender's own click tracker), because the link
// goes to the sender you chose to trust. From the owner's mailbox, 2026-12-10. Without trust the shape stays a
// mismatch: any sender passes DMARC for a domain of its own (ROADMAP, "Decided against").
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
const TRACKED = { text: "edpb.europa.eu", href: "https://links.photo-site.example/s/c/abc/17" };
const run = ({ allowlist, headers = report("pass"), links = [TRACKED] } = {}) =>
  analyzeMessage(
    {
      sender: { name: "Photo Site", address: "news@arrow.photo-site.example" },
      links,
      text: "Our terms changed.",
      attachments: [],
    },
    { ...(allowlist && { allowlist }), ...(headers && { headers }) },
  );
const mismatch = (result) => result.findings.some(({ code }) => code === "link-domain-mismatch");

test("a trusted, proven sender's link to its own domain is no mismatch, whatever its text shows", () => {
  for (const allowlist of [["photo-site.example"], ["news@arrow.photo-site.example"]]) {
    const result = run({ allowlist });
    assert.equal(mismatch(result), false);
    assert.equal(result.label, "Safe");
    assert.ok(result.trust);
  }
});

test("without trust the same message stays Suspicious", () => {
  const result = run();
  assert.ok(mismatch(result));
  assert.equal(result.label, "Suspicious");
  assert.ok(mismatch(run({ allowlist: ["another-site.example"] })));
});

test("trust alone is not proof: without Gmail's report, or with DMARC failed, the mismatch stays", () => {
  assert.ok(mismatch(run({ allowlist: ["photo-site.example"], headers: null })));
  assert.ok(mismatch(run({ allowlist: ["photo-site.example"], headers: report("fail") })));
});

test("a trusted sender's link to someone else's site under another name stays a mismatch", () => {
  const away = [{ text: "edpb.europa.eu", href: "https://photo-site-terms.example/notice" }];
  assert.ok(mismatch(run({ allowlist: ["photo-site.example"], links: away })));
});
