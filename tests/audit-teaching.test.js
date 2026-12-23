import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { riskLabel, sensitivities } from "../src/settings.js";
import { displayRiskLabel, sensitivityExample } from "../src/ui/guidance.js";
import { PRACTICE_CASES, runPractice } from "../src/ui/practice.js";

test("E5: the sensitivity example states the score and labels the rules actually give", () => {
  const score = analyzeMessage({
    sender: { name: "Sam", address: "sam@neutral.example" },
    links: [{ text: "Read the notes", href: "http://192.0.2.10/guide" }],
    text: "",
    attachments: [],
  }).score;
  for (const level of Object.keys(sensitivities)) {
    const text = sensitivityExample(level);
    assert.match(text, new RegExp(`scores ${score}\\b`, "u"), level);
    const label = riskLabel(score, level);
    assert.ok(text.includes(label === "Safe" ? "below a warning" : label), `${level}: ${text}`);
  }
});

test("E5: the practice cases show one example of each band, including a combination escalation", () => {
  const labels = runPractice("standard").map(({ result }) => result.label);
  for (const band of ["Safe", "Suspicious", "Likely phishing"]) assert.ok(labels.includes(band), band);
  const escalated = runPractice("standard").find(({ result }) => result.label === "Likely phishing");
  assert.ok(escalated.result.findings.some(({ code }) => code.startsWith("combo-")));
  assert.ok(PRACTICE_CASES.length <= 5);
  assert.equal(displayRiskLabel("Safe"), "No strong warning signs");
});
