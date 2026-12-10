import assert from "node:assert/strict";
import test from "node:test";
import { normalizeSensitivity, normalizeSettings, riskLabel, sensitivities } from "../src/settings.js";
import { presentPopup } from "../src/session/present.js";
import { sensitivityExample } from "../src/ui/guidance.js";
import { measure } from "../scripts/measure.mjs";

const ai = { panelHidden: true };

test("two sensitivity levels remain, Standard and High, with unchanged thresholds", () => {
  assert.deepEqual(sensitivities, {
    high: { name: "High", suspicious: 15, likely: 55 },
    standard: { name: "Standard", suspicious: 25, likely: 65 },
  });
});

test("a stored Low preference reads as Standard", () => {
  assert.equal(normalizeSensitivity("low"), "standard");
  assert.equal(normalizeSettings({ sensitivity: "low" }).sensitivity, "standard");
  for (const score of [0, 24, 25, 34, 35, 64, 65, 74, 75, 100])
    assert.equal(riskLabel(score, "low"), riskLabel(score, "standard"), String(score));
});

test("the popup treats a Low sensitivity as Standard", () => {
  assert.equal(
    presentPopup({ connection: "live", messages: [], mode: "manual", sensitivity: "low", selectedId: "", ai })
      .sensitivity,
    "standard",
  );
  assert.equal(
    presentPopup({ connection: "live", messages: [], mode: "manual", sensitivity: "high", selectedId: "", ai })
      .sensitivity,
    "high",
  );
});

test("the Settings help text explains Low as Standard and says what High does", () => {
  assert.equal(sensitivityExample("low"), sensitivityExample("standard"));
  for (const level of Object.keys(sensitivities)) {
    assert.match(
      sensitivityExample(level),
      /High warns on weaker single signs and will produce more false alarms\./u,
      level,
    );
  }
});

test("measure reports exactly the levels in the sensitivities table", () => {
  assert.deepEqual(Object.keys(measure([]).levels), Object.keys(sensitivities));
});

test("the background reads a stored Low as Standard and saves a Low preference as Standard", async () => {
  const written = [];
  globalThis.chrome = {
    storage: {
      sync: {
        get: async () => ({ mode: "automatic", sensitivity: "low" }),
        set: async (values) => {
          written.push(values);
        },
        remove: async () => {},
      },
      local: { get: async () => ({}), set: async () => {} },
    },
  };
  try {
    const { readPrivateSettings, savePreferences } = await import("../src/privacy/preferences.js");
    assert.equal((await readPrivateSettings()).sensitivity, "standard");
    await savePreferences({ sensitivity: "low" });
    assert.deepEqual(written, [{ sensitivity: "standard" }]);
  } finally {
    delete globalThis.chrome;
  }
});
