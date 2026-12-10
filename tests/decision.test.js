import assert from "node:assert/strict";
import test from "node:test";
import {
  NOTE_SAVE_FAILED,
  TRUST_FAILED,
  TRUST_PHASES,
  TRUST_UNREADABLE,
  decisionOn,
  decisionView,
  emptyDecision,
  moveTrust,
  settleNote,
  settleTrust,
  trustPhase,
} from "../src/session/decision.js";
import { moveNote } from "../src/session/note-row.js";
import { NOTE_COPY } from "../src/session/note-copy.js";

const TRUSTED = "Trusted on this device. Weak signals can drop. Warnings stay.";

test("a decision belongs to one message", () => {
  const decision = { ...emptyDecision("a"), status: "Copied.", trust: { phase: "undo", entry: "x@y.example" } };
  assert.equal(decisionOn(decision, "a"), decision);
  assert.deepEqual(decisionOn(decision, "b"), { id: "b", status: "", summary: "", trust: null, note: null });
  assert.equal(trustPhase(null), "idle");
});

test("illegal trust moves are refused", () => {
  const legal = { idle: ["saving"], saving: ["undo", "idle"], undo: ["undoing"], undoing: ["idle", "undo"] };
  for (const from of TRUST_PHASES) {
    const trust = from === "idle" ? null : { phase: from, entry: "x@y.example", restore: false, removing: false };
    for (const to of TRUST_PHASES) {
      const moved = moveTrust(trust, to);
      if (legal[from].includes(to)) assert.equal(moved?.phase, to, from + " -> " + to);
      else assert.equal(moved, null, from + " -> " + to);
    }
  }
  // A second click while a request is in flight is the case that matters.
  assert.equal(moveTrust({ phase: "saving" }, "saving"), null);
  assert.equal(moveTrust({ phase: "undoing" }, "undoing"), null);
});

test("trust replies settle to the row the popup showed before", () => {
  const adding = moveTrust(null, "saving", { entry: "x@y.example", removing: false });
  const removing = moveTrust(null, "saving", { entry: "y.example", removing: true });
  const rows = [
    [adding, "added", "undo", TRUSTED],
    [adding, "exists", "idle", "This sender is already trusted."],
    [adding, "invalid", "idle", "This sender address cannot be trusted."],
    [adding, "unreadable", "idle", TRUST_UNREADABLE],
    [adding, undefined, "idle", TRUST_FAILED],
    [removing, "removed", "undo", "Removed from trusted senders."],
    [removing, "unreadable", "idle", TRUST_UNREADABLE],
    [removing, undefined, "idle", TRUST_FAILED],
  ];
  for (const [pending, result, phase, status] of rows) {
    const settled = settleTrust(pending, result);
    assert.deepEqual([settled.trust.phase, settled.status], [phase, status], String(result));
  }
  assert.deepEqual(settleTrust(adding, "added").trust, { phase: "undo", entry: "x@y.example", restore: false });
  assert.deepEqual(settleTrust(removing, "removed").trust, { phase: "undo", entry: "y.example", restore: true });

  const undoAdd = moveTrust(settleTrust(adding, "added").trust, "undoing");
  const undoRemove = moveTrust(settleTrust(removing, "removed").trust, "undoing");
  assert.deepEqual(undoAdd, { phase: "undoing", entry: "x@y.example", restore: false });
  assert.deepEqual(
    [settleTrust(undoAdd, "removed").trust.phase, settleTrust(undoAdd, "removed").status],
    ["idle", "Removed from trusted senders."],
  );
  assert.deepEqual(
    [settleTrust(undoRemove, "added").trust.phase, settleTrust(undoRemove, "added").status],
    ["idle", "Restored to trusted senders."],
  );
  assert.deepEqual(settleTrust(undoAdd, "unreadable"), {
    trust: { phase: "undo", entry: "x@y.example", restore: false },
    status: TRUST_UNREADABLE,
  });
  assert.deepEqual(settleTrust(undoAdd, undefined).trust.phase, "undo");
  assert.equal(settleTrust(undoAdd, undefined).status, TRUST_FAILED);
});

test("note replies settle like the banner's note, with the popup's text", () => {
  const saving = moveNote(null, "saving");
  assert.deepEqual(settleNote(saving, { saved: true, at: 9 }, "missed"), {
    note: { phase: "saved", from: "saving", at: 9, verdict: "missed" },
    status: NOTE_COPY.saved,
  });
  assert.deepEqual(settleNote(saving, false, "missed"), {
    note: { phase: "save-failed", from: "saving" },
    status: NOTE_SAVE_FAILED,
  });
  const undoing = moveNote(settleNote(saving, { saved: true, at: 9 }, "missed").note, "undoing");
  assert.equal(settleNote(undoing, true).note.phase, "removed");
  assert.equal(settleNote(undoing, true).status, NOTE_COPY.removed);
  assert.deepEqual(settleNote(undoing, undefined), {
    note: { phase: "undo-failed", from: "undoing", at: 9, verdict: "missed" },
    status: NOTE_COPY.undoFailed,
  });
});

test("the row never shows a contradiction and marks the busy control", () => {
  const trusts = [
    null,
    { phase: "saving", entry: "x", removing: false },
    { phase: "undo", entry: "x", restore: false },
    { phase: "undoing", entry: "x", restore: false },
    { phase: "idle" },
  ];
  const notes = [
    null,
    { phase: "saving", from: "idle" },
    { phase: "saved", at: 1, verdict: "missed" },
    { phase: "save-failed" },
    { phase: "undoing", from: "saved", at: 1, verdict: "missed" },
    { phase: "removed" },
    { phase: "undo-failed", at: 1, verdict: "missed" },
  ];
  for (const trust of trusts)
    for (const note of notes) {
      const view = decisionView({ ...emptyDecision("a"), trust, note }, "add");
      const name = trustPhase(trust) + " / " + (note?.phase ?? "idle");
      assert.ok(view.trustHidden !== view.undoTrustHidden, "one trust control: " + name);
      assert.ok(view.noteHidden !== view.undoNoteHidden, "one note control: " + name);
      assert.ok(!(view.trustBusy && view.trustHidden), "a busy control stays visible: " + name);
      assert.ok(!(view.undoTrustBusy && view.undoTrustHidden), name);
      assert.ok(!(view.noteBusy && view.noteHidden), name);
      assert.ok(!(view.undoNoteBusy && view.undoNoteHidden), name);
      assert.equal(view.trustBusy, trustPhase(trust) === "saving", name);
      assert.equal(view.undoTrustBusy, trustPhase(trust) === "undoing", name);
      assert.equal(view.noteBusy, note?.phase === "saving", name);
      assert.equal(view.undoNoteBusy, note?.phase === "undoing", name);
    }
  assert.equal(decisionView(emptyDecision("a"), null).trustHidden, true, "no trust offer, no button");
  assert.deepEqual(
    [
      decisionView({ ...emptyDecision("a"), summary: "S" }, null).summaryHidden,
      decisionView(emptyDecision(), null).summaryHidden,
    ],
    [false, true],
  );
});
