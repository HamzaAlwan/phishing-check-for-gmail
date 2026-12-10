// The popup's decision row for the selected message, as pure data: trust or stop trusting the sender, save a
// feedback note, copy the IT summary, and Undo the first two. `src/popup.js` paints the row from `decisionView` and
// asks `moveTrust` or `moveNote` before every request, so a second click while a request is in flight does nothing.
//
// `decision` is { id, status, summary, trust, note }. It belongs to one message: `decisionOn` starts an empty one
// when the selection changes, and a reply whose request is no longer the current one is dropped.
//
// Trust (`decision.trust`; null is idle):
// | From          | Event                                     | To      |
// | ------------- | ----------------------------------------- | ------- |
// | idle          | click Trust this sender or Stop trusting  | saving  |
// | saving        | reply added, or removed                   | undo    |
// | saving        | any other reply, or an error              | idle    |
// | undo          | click Undo                                | undoing |
// | undoing       | reply other than unreadable               | idle    |
// | undoing       | reply unreadable, or an error             | undo    |
//
// The note (`decision.note`) follows `./note-row.js`: idle, saving, saved, save-failed, undoing, removed, undo-failed.
// `status` is the text of the last settled action, whichever control it came from.
import { NOTE_COPY } from "./note-copy.js";
import { moveNote, noteRowView } from "./note-row.js";

export const TRUST_UNREADABLE = "Your trusted list can’t be read on this device. Open Settings to replace it.";
export const TRUST_FAILED = "Could not update trusted senders.";
export const NOTE_SAVE_FAILED = "Could not save that note. Try again.";

export const TRUST_PHASES = ["idle", "saving", "undo", "undoing"];

const TRUST_MOVES = {
  idle: ["saving"],
  saving: ["undo", "idle"],
  undo: ["undoing"],
  undoing: ["idle", "undo"],
};

// Phases that hold a trust change, which Undo reverses: `entry`, and `restore` (true when Undo adds it back).
const HOLDS_TRUST = new Set(["undo", "undoing"]);

export function emptyDecision(id = "") {
  return { id, status: "", summary: "", trust: null, note: null };
}

// The decision for the selected message: the same one, or an empty one when the selection changed.
export function decisionOn(decision, id) {
  return decision?.id === id ? decision : emptyDecision(id);
}

export function trustPhase(trust) {
  return trust?.phase ?? "idle";
}

// The next trust state, or null when the move is not allowed from the current phase.
export function moveTrust(trust, to, fields = {}) {
  const from = trustPhase(trust);
  if (!TRUST_MOVES[from]?.includes(to)) return null;
  const next = { phase: to };
  if (from === "saving" && to === "undo") Object.assign(next, { entry: trust.entry, restore: trust.removing });
  if (HOLDS_TRUST.has(from) && HOLDS_TRUST.has(to)) Object.assign(next, { entry: trust.entry, restore: trust.restore });
  return Object.assign(next, fields);
}

const ADDED_TEXT = {
  exists: "This sender is already trusted.",
  invalid: "This sender address cannot be trusted.",
  unreadable: TRUST_UNREADABLE,
};

// The reply to a trust request: `result` is the background's answer, or undefined after an error.
export function settleTrust(pending, result) {
  if (pending.phase === "saving") {
    const done = pending.removing ? "removed" : "added";
    const text =
      result === undefined
        ? TRUST_FAILED
        : pending.removing
          ? result === "unreadable"
            ? TRUST_UNREADABLE
            : "Removed from trusted senders."
          : (ADDED_TEXT[result] ?? "Trusted on this device. Weak signals can drop. Warnings stay.");
    return { trust: moveTrust(pending, result === done ? "undo" : "idle"), status: text };
  }
  const kept = result === undefined || result === "unreadable";
  const text =
    result === undefined
      ? TRUST_FAILED
      : result === "unreadable"
        ? TRUST_UNREADABLE
        : pending.restore
          ? "Restored to trusted senders."
          : "Removed from trusted senders.";
  return { trust: moveTrust(pending, kept ? "undo" : "idle"), status: text };
}

// The reply to a note request. `reply` is the background's answer to note-miss or note-undo, or undefined.
export function settleNote(pending, reply, verdict) {
  if (pending.phase === "saving")
    return reply?.saved
      ? { note: moveNote(pending, "saved", { at: reply.at, verdict }), status: NOTE_COPY.saved }
      : { note: moveNote(pending, "save-failed"), status: NOTE_SAVE_FAILED };
  return reply
    ? { note: moveNote(pending, "removed"), status: NOTE_COPY.removed }
    : { note: moveNote(pending, "undo-failed"), status: NOTE_COPY.undoFailed };
}

// `trustAction` is "add", "remove" or null: what the result offers (see presentLocal).
export function decisionView(decision, trustAction) {
  const trust = trustPhase(decision.trust);
  const held = HOLDS_TRUST.has(trust);
  const note = noteRowView(decision.note);
  return {
    trustHidden: !trustAction || held,
    trustBusy: trust === "saving",
    undoTrustHidden: !held,
    undoTrustBusy: trust === "undoing",
    noteHidden: note.actionHidden,
    noteBusy: note.actionBusy,
    undoNoteHidden: note.undoHidden,
    undoNoteBusy: note.undoBusy,
    status: decision.status,
    summaryHidden: !decision.summary,
    summary: decision.summary,
  };
}
