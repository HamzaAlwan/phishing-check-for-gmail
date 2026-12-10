import assert from "node:assert/strict";
import test from "node:test";
import { presentLocal } from "../src/session/present.js";

const message = (label, extra = {}) => ({ id: "a", result: { status: "checked", label, ...extra } });

test("trust action offers Trust for Safe and Suspicious but not Likely phishing", () => {
  assert.equal(presentLocal(message("Safe"), "manual").trustAction, "add");
  assert.equal(presentLocal(message("Suspicious"), "manual").trustAction, "add");
  assert.equal(presentLocal(message("Likely phishing"), "manual").trustAction, null);
});

test("a result that matched a trusted sender offers Stop trusting, whatever the label", () => {
  const trust = { entry: "help@shop.example", discount: 5 };
  assert.equal(presentLocal(message("Safe", { trust }), "manual").trustAction, "remove");
  assert.equal(presentLocal(message("Likely phishing", { trust }), "manual").trustAction, "remove");
});

test("feedback carries the verdict that matches the band", () => {
  assert.deepEqual(presentLocal(message("Safe"), "manual").feedback, { verdict: "missed", text: "Missed phishing" });
  assert.deepEqual(presentLocal(message("Suspicious"), "manual").feedback, {
    verdict: "false-alarm",
    text: "False alarm",
  });
  assert.deepEqual(presentLocal(message("Likely phishing"), "manual").feedback, {
    verdict: "false-alarm",
    text: "False alarm",
  });
});

test("trust action and feedback are null before a check", () => {
  for (const unchecked of [undefined, { id: "a" }, { id: "a", result: { status: "unavailable" } }]) {
    const view = presentLocal(unchecked, "manual");
    assert.equal(view.trustAction, null);
    assert.equal(view.feedback, null);
  }
});
