import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { corpus, corpusOptions } from "./fixtures/corpus.js";
import { ACCEPTED_MISSES, TRANSFORMS, variants } from "./fixtures/evasions.js";

const rank = { Safe: 0, Suspicious: 1, "Likely phishing": 2 };

for (const { entry, transform, key, snapshot } of variants(corpus)) {
  test(`evasion ${key}`, () => {
    const original = analyzeMessage(entry.snapshot, corpusOptions(entry));
    const result = analyzeMessage(snapshot, corpusOptions(entry));
    const detail = `${key}: ${original.label} (${original.score}) -> ${result.label} (${result.score})`;
    if (entry.kind === "legit") {
      assert.equal(result.label, original.label, detail);
      return;
    }
    const survived = rank[result.label] >= rank[original.label];
    if (ACCEPTED_MISSES[key]) assert.equal(survived, false, `${detail} now survives; remove it from ACCEPTED_MISSES`);
    else assert.ok(survived, detail);
  });
}

test("every accepted miss names a real transformation and corpus entry and gives a reason", () => {
  for (const [key, reason] of Object.entries(ACCEPTED_MISSES)) {
    const [transform, id] = key.split(":");
    assert.ok(TRANSFORMS[transform], key);
    assert.ok(
      corpus.some((entry) => entry.id === id),
      key,
    );
    assert.ok(reason.length > 40, key);
  }
});

test("every transformation changes something and padding really adds 20,000 characters", () => {
  const sample = corpus.find(({ id }) => id === "phish-it-password-expiry");
  for (const [name, { apply }] of Object.entries(TRANSFORMS)) {
    if (name === "swapped-ending") continue;
    assert.notEqual(JSON.stringify(apply(sample.snapshot)), JSON.stringify(sample.snapshot), name);
  }
  assert.ok(TRANSFORMS.padding.apply(sample.snapshot).text.length >= sample.snapshot.text.length + 20_000);
  const swapped = TRANSFORMS["swapped-ending"].apply(corpus.find(({ id }) => id === "phish-netflix-typo").snapshot);
  assert.equal(swapped.sender.address, "billing@netflx.net");
});
