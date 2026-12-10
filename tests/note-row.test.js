import assert from "node:assert/strict";
import test from "node:test";
import { NOTE_FAILED, NOTE_PHASES, moveNote, notePhase, noteRowView } from "../src/session/note-row.js";
import { NOTE_COPY } from "../src/session/note-copy.js";

const FALSE_ALARM = "Not phishing? Mark as false alarm";
const MISS = "Missed something? Report a miss";

test("no note is the idle phase", () => {
  assert.equal(notePhase(null), "idle");
  assert.equal(notePhase(undefined), "idle");
  assert.deepEqual(NOTE_PHASES, ["idle", "saving", "saved", "save-failed", "undoing", "removed", "undo-failed"]);
});

test("the row shows one consistent view per phase", () => {
  const saved = { phase: "saved", at: 5, verdict: "false-alarm" };
  const rows = [
    [null, { actionHidden: false, actionBusy: false, undoHidden: true, undoBusy: false, text: "" }],
    [
      { phase: "saving", from: "idle" },
      { actionHidden: false, actionBusy: true, undoHidden: true, undoBusy: false, text: "" },
    ],
    [
      { phase: "saving", from: "removed" },
      { actionHidden: false, actionBusy: true, undoHidden: true, undoBusy: false, text: NOTE_COPY.removed },
    ],
    [saved, { actionHidden: true, actionBusy: false, undoHidden: false, undoBusy: false, text: NOTE_COPY.saved }],
    [
      { phase: "save-failed" },
      { actionHidden: false, actionBusy: false, undoHidden: true, undoBusy: false, text: NOTE_FAILED },
    ],
    [
      { ...saved, phase: "undoing", from: "saved" },
      { actionHidden: true, actionBusy: false, undoHidden: false, undoBusy: true, text: NOTE_COPY.saved },
    ],
    [
      { ...saved, phase: "undoing", from: "undo-failed" },
      { actionHidden: true, actionBusy: false, undoHidden: false, undoBusy: true, text: NOTE_COPY.undoFailed },
    ],
    [
      { phase: "removed" },
      { actionHidden: false, actionBusy: false, undoHidden: true, undoBusy: false, text: NOTE_COPY.removed },
    ],
    [
      { ...saved, phase: "undo-failed" },
      { actionHidden: true, actionBusy: false, undoHidden: false, undoBusy: false, text: NOTE_COPY.undoFailed },
    ],
  ];
  for (const [note, expected] of rows) {
    const view = noteRowView(note, "false-alarm");
    assert.deepEqual(view, { phase: notePhase(note), actionLabel: FALSE_ALARM, ...expected }, notePhase(note));
    assert.ok(!(view.actionHidden && view.undoHidden), "one control is always shown");
    assert.ok(view.actionHidden !== view.undoHidden, "never both controls");
    assert.ok(!(view.actionBusy && view.undoBusy), "at most one request in flight");
  }
  assert.equal(noteRowView(null, "missed").actionLabel, MISS);
});

test("legal moves follow the note's lifecycle and carry the stored note's key", () => {
  const saving = moveNote(null, "saving");
  assert.deepEqual(saving, { phase: "saving", from: "idle" });
  const saved = moveNote(saving, "saved", { at: 7, verdict: "missed" });
  assert.deepEqual(saved, { phase: "saved", from: "saving", at: 7, verdict: "missed" });
  const undoing = moveNote(saved, "undoing");
  assert.deepEqual(undoing, { phase: "undoing", from: "saved", at: 7, verdict: "missed" });
  const failed = moveNote(undoing, "undo-failed");
  assert.deepEqual(failed, { phase: "undo-failed", from: "undoing", at: 7, verdict: "missed" });
  assert.equal(moveNote(failed, "undoing").at, 7);
  const removed = moveNote(undoing, "removed");
  assert.deepEqual(removed, { phase: "removed", from: "undoing" });
  assert.equal(moveNote(removed, "saving").phase, "saving");
  assert.equal(moveNote(moveNote(null, "saving"), "save-failed").phase, "save-failed");
  assert.equal(moveNote({ phase: "save-failed" }, "saving").phase, "saving");
});

test("illegal moves are refused", () => {
  const legal = {
    idle: ["saving"],
    saving: ["saved", "save-failed"],
    saved: ["undoing"],
    "save-failed": ["saving"],
    undoing: ["removed", "undo-failed"],
    removed: ["saving"],
    "undo-failed": ["undoing"],
  };
  for (const from of NOTE_PHASES) {
    const note = from === "idle" ? null : { phase: from, at: 1, verdict: "missed" };
    for (const to of NOTE_PHASES) {
      const moved = moveNote(note, to);
      if (legal[from].includes(to)) assert.equal(moved?.phase, to, from + " -> " + to);
      else assert.equal(moved, null, from + " -> " + to);
    }
  }
  // A second click while a request is in flight is the case that matters.
  assert.equal(moveNote({ phase: "saving", from: "idle" }, "saving"), null);
  assert.equal(moveNote({ phase: "undoing", from: "saved", at: 1 }, "undoing"), null);
});
