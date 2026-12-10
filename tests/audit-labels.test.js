import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { badgeFor, itSummary, presentResult, threadRollup } from "../src/ui/guidance.js";
import { verdictView } from "../src/ui/ai-verdict.js";
import { presentNotes } from "../src/session/notes.js";
import { NO_BADGE, badgeAppearance } from "../src/session/badge.js";

const rawSafe = /\bSafe\b/u;

test("no user-visible surface prints the internal label Safe", () => {
  const result = analyzeMessage({
    sender: { name: "Ann", address: "ann@example.org" },
    links: [],
    text: "See you tomorrow.",
    attachments: [],
  });
  assert.equal(result.label, "Safe");
  const view = presentResult(result);
  const surfaces = [
    view.displayLabel,
    view.authPrompt,
    view.coverageNote,
    itSummary(result),
    threadRollup(["Safe", "Suspicious"]),
    verdictView({ verdict: "suspicious", reason: "x", localLabel: "Safe" }).agreement?.text ?? "",
    presentNotes([{ codes: [], band: "Safe", at: Date.UTC(2026, 0, 1), verdict: "missed" }]).rows[0].band,
    NO_BADGE.title,
    badgeAppearance(badgeFor(["Safe"]).level).title,
    badgeAppearance("suspicious").title,
  ];
  for (const text of surfaces) assert.doesNotMatch(text, rawSafe, text);
  assert.match(itSummary(result), /Low risk in available checks/u);
  assert.match(view.authPrompt, /Authentication was not checked/u);
});

test("image-only and hidden-text notes sit beside the low-risk label", () => {
  for (const [snapshot, note] of [
    [{ images: { count: 1, mostlyImages: true } }, "This message is mostly images; text inside images isn’t checked."],
    [{ hiddenText: true }, "Some of this message’s text is hidden by its styling."],
  ]) {
    const result = analyzeMessage({
      sender: { name: "Ann", address: "ann@example.org" },
      links: [],
      text: "Hi",
      attachments: [],
      ...snapshot,
    });
    const view = presentResult(result);
    assert.equal(view.displayLabel, "Low risk in available checks");
    assert.equal(view.coverageNote, note);
  }
});
