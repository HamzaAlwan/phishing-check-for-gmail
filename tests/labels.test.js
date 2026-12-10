import assert from "node:assert/strict";
import test from "node:test";
import { badgeFor, presentResult } from "../src/ui/guidance.js";
import { chooseSelection } from "../src/session/present.js";
import { LABELS, STATUS, isChecked, isWarning } from "../src/settings.js";

const checked = (label) => ({ status: "checked", label, score: 0, findings: [], coverage: [] });
// The four labels on a checked result, and two results that were not checked.
const CASES = [
  ["Safe", checked("Safe"), false],
  ["Suspicious", checked("Suspicious"), true],
  ["Likely phishing", checked("Likely phishing"), true],
  ["Unable to check", checked("Unable to check"), false],
  ["unavailable", { status: "unavailable", label: "Unable to check", score: 0, findings: [] }, false],
  ["no result", null, false],
];

// Each way the code asks "is this a warning", as it was written before LABELS and isWarning existed.
const SPELLINGS = {
  // src/ui/guidance.js presentResult and src/ui/note-row.js
  "label pair": (result) => result?.label === "Suspicious" || result?.label === "Likely phishing",
  // src/session/present.js presentAi and src/session/ai-panel.js
  "array includes": (result) => ["Suspicious", "Likely phishing"].includes(result?.label),
  // src/content.js ROLLUP_SHAPES
  "rollup shape": (result) =>
    Boolean({ "Likely phishing": "likely-phishing", Suspicious: "suspicious" }[result?.label]),
  // src/ui/report.js: the risk slug of the presented result
  "risk slug": (result) => ["suspicious", "likely-phishing"].includes(presentResult(result).risk),
  // src/ui/guidance.js presentResult: the reassurance only a warning gives
  reassurance: (result) => presentResult(result).reassurance !== "",
  // src/ui/guidance.js badgeFor
  badge: (result) => badgeFor([result?.label]).level !== "",
  // src/session/present.js worstMessage, through chooseSelection: a thread opens on its worst warning
  "worst message": (result) =>
    chooseSelection([{ id: "r", result }, { id: "other" }], undefined, { id: "", locked: false }).id === "r",
};

test("every spelling of 'is this a warning' gives the same answer", () => {
  for (const [name, spelling] of Object.entries(SPELLINGS))
    for (const [label, result, warning] of CASES) assert.equal(spelling(result), warning, name + ": " + label);
});

test("the four verdict labels and the two result statuses keep their stored values", () => {
  // Stored feedback notes carry the label as `band`: a renamed value would orphan every saved note.
  assert.deepEqual(LABELS, {
    safe: "Safe",
    suspicious: "Suspicious",
    likely: "Likely phishing",
    unable: "Unable to check",
  });
  assert.deepEqual(STATUS, { checked: "checked", unavailable: "unavailable" });
});

test("isWarning and isChecked agree with every spelling", () => {
  for (const [label, result, warning] of CASES) {
    assert.equal(isWarning(result?.label), warning, label);
    assert.equal(isChecked(result), result?.status === "checked", label);
  }
  assert.equal(isWarning(undefined), false);
  assert.equal(isWarning("Not checked"), false);
  assert.equal(isWarning("Not fully checked"), false);
  assert.equal(isChecked(undefined), false);
});
