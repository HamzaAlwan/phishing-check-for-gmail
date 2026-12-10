import assert from "node:assert/strict";
import test from "node:test";
import { verdictView } from "../src/ui/ai-verdict.js";

test("the reason preserves the provider's prose and abbreviations", () => {
  const reason = "The U.S. account matches the sender; this reduces concern but does not prove legitimacy.";
  const view = verdictView({
    verdict: "low-risk",
    reason,
    localLabel: "Safe",
  });
  assert.equal(view.label, "Low risk");
  assert.equal(view.reason, reason);
});
test("agreement with the local check is stated, and a disagreement names the local label", () => {
  assert.deepEqual(verdictView({ verdict: "low-risk", reason: "Fine.", localLabel: "Safe" }).agreement, {
    agrees: true,
    text: "Matches the local check",
  });
  assert.deepEqual(verdictView({ verdict: "likely-phishing", reason: "Bad.", localLabel: "Safe" }).agreement, {
    agrees: false,
    text: "Local check: Low risk in available checks",
  });
  assert.equal(verdictView({ verdict: "uncertain", reason: "Unclear.", localLabel: "Safe" }).agreement, null);
  assert.equal(verdictView({ verdict: "suspicious", reason: "Odd.", localLabel: undefined }).agreement, null);
});

test("evidence ids become the extension's own labels, in the model's order", () => {
  const view = verdictView({
    verdict: "suspicious",
    reason: "Odd.",
    evidence: ["request-wording", "reviewer-instruction"],
    localLabel: "Suspicious",
  });
  assert.deepEqual(view.evidence, [
    { id: "request-wording", label: "Request wording" },
    { id: "reviewer-instruction", label: "Instruction to the reviewer" },
  ]);
});

test("unknown evidence ids, markup and a missing list give no tags", () => {
  assert.deepEqual(verdictView({ verdict: "suspicious", reason: "Odd." }).evidence, []);
  assert.deepEqual(
    verdictView({ verdict: "suspicious", reason: "Odd.", evidence: ["<b>x</b>", "constructor", "made-up"] }).evidence,
    [],
  );
});
