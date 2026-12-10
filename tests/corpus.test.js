import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { corpus, corpusOptions } from "./fixtures/corpus.js";

const rank = { Safe: 0, Suspicious: 1, "Likely phishing": 2 };

for (const item of corpus) {
  test(`corpus: ${item.id}`, () => {
    const result = analyzeMessage(item.snapshot, corpusOptions(item));
    const { expect } = item;
    if (expect.outOfScope || expect.arguable) {
      assert.ok(expect.why, `${item.id} needs a ruling in "why"`);
      return;
    }
    const detail = `${item.id}: ${result.label} (${result.score}) ${result.findings.map((f) => f.code).join(", ")}`;
    const met = expect.label ? result.label === expect.label : rank[result.label] >= rank[expect.atLeast];
    // A real email the rules get wrong today keeps its true label and says why; once a change fixes it, the note goes.
    const accepted = expect.acceptedMiss ?? expect.acceptedFalseAlarm;
    if (accepted) {
      assert.equal(item.source, "real", `${item.id}: only real mail records an accepted miss or false alarm`);
      assert.ok(accepted.length >= 20, `${item.id} needs a one-line reason`);
      assert.equal(met, false, `${detail} now gets its true label; remove the accepted note`);
      return;
    }
    assert.ok(met, detail);
  });
}

test("real entries: every one records its origin, and accepted notes match the kind", () => {
  const real = corpus.filter((item) => item.source === "real");
  for (const item of real) {
    assert.ok(item.origin, `${item.id} names the corpus and message it came from`);
    assert.ok(item.id.startsWith("real-"), item.id);
    if (item.expect.acceptedMiss) assert.equal(item.kind, "phish", item.id);
    if (item.expect.acceptedFalseAlarm) assert.equal(item.kind, "legit", item.id);
  }
});
