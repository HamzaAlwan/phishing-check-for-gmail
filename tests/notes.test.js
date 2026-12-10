import assert from "node:assert/strict";
import test from "node:test";
import {
  NOTES_CLEAR,
  NOTES_KEY,
  NOTE_MISS,
  NOTE_UNDO,
  appendNote,
  exportNotes,
  presentNotes,
  removeNote,
} from "../src/session/notes.js";

const day = (iso) => Date.parse(iso);

test("notes are listed newest first with plain verdict text and skip invalid entries", () => {
  const view = presentNotes([
    { codes: ["a", "b"], band: "Safe", verdict: "missed", at: day("2026-01-02T10:00:00Z") },
    null,
    { codes: "x", band: "Safe", at: 1 },
    { codes: [], band: "Suspicious", verdict: "false-alarm", at: day("2026-03-04T10:00:00Z") },
    { codes: ["z"], band: "Likely phishing", at: day("2026-02-03T10:00:00Z") },
  ]);
  assert.equal(NOTES_KEY, "falsePositiveNotes");
  assert.equal(view.countText, "3 notes on this device.");
  assert.equal(view.empty, false);
  const date = (value) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(day(value));
  assert.deepEqual(view.rows, [
    { date: date("2026-03-04T10:00:00Z"), verdict: "False alarm", band: "Suspicious", rules: "none" },
    { date: date("2026-02-03T10:00:00Z"), verdict: "Not specified", band: "Likely phishing", rules: "z" },
    {
      date: date("2026-01-02T10:00:00Z"),
      verdict: "Missed phishing",
      band: "Low risk in available checks",
      rules: "a, b",
    },
  ]);
});

test("note count copy covers none and one", () => {
  assert.deepEqual(presentNotes(undefined), { countText: "No notes yet.", empty: true, rows: [] });
  assert.equal(presentNotes([{ codes: [], band: "Safe", at: 5 }]).countText, "1 note on this device.");
});

test("export has a fixed shape and only valid notes", () => {
  const note = { codes: ["a"], band: "Safe", verdict: "missed", at: 1000 };
  const text = exportNotes([note, "junk"], { extensionVersion: "0.5.0", now: Date.parse("2026-05-06T07:08:09Z") });
  assert.equal(
    text,
    JSON.stringify(
      {
        format: "gmail-phishing-check-notes",
        version: 2,
        exportedAt: "2026-05-06T07:08:09.000Z",
        extensionVersion: "0.5.0",
        notes: [note],
      },
      null,
      2,
    ),
  );
});

const note = (at, verdict = "missed") => ({ codes: [], band: "Safe", verdict, at });

test("appendNote treats a non-array as empty and keeps the newest 40", () => {
  assert.deepEqual(appendNote(undefined, note(1)), [note(1)]);
  assert.deepEqual(appendNote({ broken: true }, note(1)), [note(1)]);
  const full = Array.from({ length: 40 }, (_, index) => note(index + 1));
  const next = appendNote(full, note(41));
  assert.equal(next.length, 40);
  assert.equal(next[0].at, 2);
  assert.equal(next.at(-1).at, 41);
  assert.equal(full.length, 40);
});

test("removeNote removes the last match, keeps order, and reports no match as null", () => {
  assert.equal(removeNote([note(1)], 2, "missed"), null);
  assert.equal(removeNote([note(1)], 1, "false-alarm"), null);
  assert.equal(removeNote("nope", 1, "missed"), null);
  assert.equal(removeNote(undefined, 1, "missed"), null);
  const first = { ...note(5), codes: ["first"] };
  const second = { ...note(5), codes: ["second"] };
  const list = [note(1), first, note(3), second, note(9)];
  assert.deepEqual(removeNote(list, 5, "missed"), [note(1), first, note(3), note(9)]);
  assert.equal(list.length, 5);
  assert.deepEqual(removeNote([null, note(2)], 2, "missed"), [null]);
});

test("the note message types are distinct; Clear notes has its own", () => {
  assert.equal(NOTES_CLEAR, "notes-clear");
  assert.equal(new Set([NOTE_MISS, NOTE_UNDO, NOTES_CLEAR]).size, 3);
});
