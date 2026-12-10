// The lifecycle of the banner's feedback note, as pure data. `src/ui/note-row.js` paints the row from
// `noteRowView` and asks `moveNote` before every change, so a second click while a request is in flight does nothing.
//
// | From                       | Event                     | To          |
// | -------------------------- | ------------------------- | ----------- |
// | idle, save-failed, removed | click the note action     | saving      |
// | saving                     | reply saved               | saved       |
// | saving                     | reply not saved, or error | save-failed |
// | saved, undo-failed         | click Undo                | undoing     |
// | undoing                    | reply removed             | removed     |
// | undoing                    | reply not removed, error  | undo-failed |
// | any                        | the verdict label changes | idle        |
//
// `null` is idle: `src/content.js` resets `state.note = null` when the label changes. A note in flight keeps the
// phase it came from in `from`, so the row keeps the text it showed before the click.
import { NOTE_COPY } from "./note-copy.js";

export const NOTE_FAILED = "Could not save that note. Try again from the toolbar popup.";

export const NOTE_PHASES = ["idle", "saving", "saved", "save-failed", "undoing", "removed", "undo-failed"];

const MOVES = {
  idle: ["saving"],
  saving: ["saved", "save-failed"],
  saved: ["undoing"],
  "save-failed": ["saving"],
  undoing: ["removed", "undo-failed"],
  removed: ["saving"],
  "undo-failed": ["undoing"],
};

// Phases that hold a stored note, which Undo names by its time and verdict.
const HOLDS_NOTE = new Set(["saved", "undoing", "undo-failed"]);

const TEXT = {
  idle: "",
  saved: NOTE_COPY.saved,
  "save-failed": NOTE_FAILED,
  removed: NOTE_COPY.removed,
  "undo-failed": NOTE_COPY.undoFailed,
};

export function notePhase(note) {
  return note?.phase ?? "idle";
}

// The next note, or null when the move is not allowed from the note's phase.
export function moveNote(note, to, fields = {}) {
  const from = notePhase(note);
  if (!MOVES[from]?.includes(to)) return null;
  const next = { phase: to, from };
  if (HOLDS_NOTE.has(to)) Object.assign(next, { at: note?.at, verdict: note?.verdict });
  return Object.assign(next, fields);
}

// `verdict` is the kind of note the current result offers: "false-alarm" or "missed".
export function noteRowView(note, verdict) {
  const phase = notePhase(note);
  const held = HOLDS_NOTE.has(phase);
  return {
    phase,
    actionLabel: verdict === "false-alarm" ? "Not phishing? Mark as false alarm" : "Missed something? Report a miss",
    actionHidden: held,
    actionBusy: phase === "saving",
    undoHidden: !held,
    undoBusy: phase === "undoing",
    text: TEXT[phase] ?? TEXT[note?.from] ?? "",
  };
}
