import assert from "node:assert/strict";
import test from "node:test";
import { exportNotes, noteRecord, presentNotes, readExportedNotes } from "../src/session/notes.js";
import { notesReport, formatNotesReport } from "../scripts/measure.mjs";

test("E4: a note keeps the score and per-part scores as bounded numbers, nothing else", () => {
  const note = noteRecord(
    {
      codes: ["link-lookalike", "Bad Code!"],
      band: "Suspicious",
      verdict: "false-alarm",
      score: 41.7,
      scoreParts: {
        identity: 0,
        links: 28,
        wording: 13,
        files: 0,
        authentication: 0,
        combination: 0,
        sender: "x@y.example",
        extra: 5,
      },
    },
    1000,
  );
  assert.deepEqual(note, {
    codes: ["link-lookalike"],
    band: "Suspicious",
    verdict: "false-alarm",
    at: 1000,
    score: 42,
    scoreParts: { identity: 0, links: 28, wording: 13, files: 0, authentication: 0, combination: 0 },
  });
  assert.deepEqual(noteRecord({ codes: [], band: "Nope", verdict: "x", score: "9" }, 5), {
    codes: [],
    band: "",
    verdict: "",
    at: 5,
  });
});

test("E4: exports are version 2 and both versions read back", () => {
  const notes = [
    noteRecord(
      { codes: ["a"], band: "Safe", verdict: "missed", score: 3, scoreParts: { wording: 3 } },
      Date.UTC(2026, 0, 1),
    ),
  ];
  const exported = JSON.parse(exportNotes(notes, { extensionVersion: "1.0.0", now: Date.UTC(2026, 0, 2) }));
  assert.equal(exported.version, 2);
  assert.deepEqual(readExportedNotes(JSON.stringify(exported)), notes);
  const v1 = {
    format: "gmail-phishing-check-notes",
    version: 1,
    notes: [{ codes: ["b"], band: "Suspicious", verdict: "false-alarm", at: 7 }],
  };
  assert.deepEqual(readExportedNotes(JSON.stringify(v1)), v1.notes);
  assert.throws(() => readExportedNotes(JSON.stringify({ format: "other", version: 1, notes: [] })), /notes export/u);
  assert.equal(presentNotes(notes).rows.length, 1);
});

test("E4: the measurement report counts each rule in false-alarm and missed-phishing notes", () => {
  const notes = [
    { codes: ["link-lookalike", "content-urgency"], band: "Suspicious", verdict: "false-alarm", at: 1, score: 36 },
    { codes: ["link-lookalike"], band: "Suspicious", verdict: "false-alarm", at: 2 },
    { codes: ["content-urgency"], band: "Safe", verdict: "missed", at: 3, score: 8 },
  ];
  const report = notesReport(notes);
  assert.deepEqual(report.rules.get("link-lookalike"), { falseAlarm: 2, missed: 0 });
  assert.deepEqual(report.rules.get("content-urgency"), { falseAlarm: 1, missed: 1 });
  assert.deepEqual([report.falseAlarms, report.missed], [2, 1]);
  assert.match(formatNotesReport(report), /link-lookalike\s+2\s+0/u);
});
