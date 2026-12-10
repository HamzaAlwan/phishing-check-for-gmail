import { LABELS, displayRiskLabel } from "../settings.js";

export const NOTES_KEY = "falsePositiveNotes";

const VERDICTS = { missed: "Missed phishing", "false-alarm": "False alarm" };
const displayedDay = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function validNotes(notes) {
  if (!Array.isArray(notes)) return [];
  return notes.filter(
    (note) =>
      note &&
      typeof note === "object" &&
      Array.isArray(note.codes) &&
      note.codes.every((code) => typeof code === "string") &&
      typeof note.band === "string" &&
      Number.isFinite(note.at) &&
      !Number.isNaN(new Date(note.at).getTime()),
  );
}

export function presentNotes(notes) {
  const valid = validNotes(notes);
  const rows = [...valid]
    .sort((a, b) => b.at - a.at)
    .map((note) => ({
      date: displayedDay.format(note.at),
      verdict: VERDICTS[note.verdict] ?? "Not specified",
      band: displayRiskLabel(note.band),
      rules: note.codes.length ? note.codes.join(", ") : "none",
    }));
  const countText =
    rows.length === 0
      ? "No notes yet."
      : rows.length === 1
        ? "1 note on this device."
        : rows.length + " notes on this device.";
  return { countText, empty: rows.length === 0, rows };
}

// Popup or Gmail tab to worker: save a feedback note (reply { saved: true, at } or false), and remove the note
// named by its `at` and `verdict` (reply true or false).
export const NOTE_MISS = "note-miss";
export const NOTE_UNDO = "note-undo";
// Settings to worker: delete every saved note, in turn with the saves and undos (reply true or false).
export const NOTES_CLEAR = "notes-clear";

const BANDS = [LABELS.safe, LABELS.suspicious, LABELS.likely, LABELS.unable];
const PARTS = ["identity", "links", "wording", "files", "authentication", "combination"];
const bounded = (value) => (Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : undefined);

// What a feedback note may hold: rule codes, the band, the verdict, the date and the scores. No message content.
export function noteRecord({ codes, band, verdict, score, scoreParts }, now) {
  const parts =
    scoreParts && typeof scoreParts === "object"
      ? Object.fromEntries(
          PARTS.filter((key) => bounded(scoreParts[key]) !== undefined).map((key) => [key, bounded(scoreParts[key])]),
        )
      : null;
  return {
    codes: (Array.isArray(codes) ? codes : [])
      .filter((code) => typeof code === "string" && /^[a-z0-9-]{1,40}$/u.test(code))
      .slice(0, 20),
    band: BANDS.includes(band) ? band : "",
    verdict: ["missed", "false-alarm"].includes(verdict) ? verdict : "",
    at: now,
    ...(typeof score === "number" && bounded(score) !== undefined && { score: bounded(score) }),
    ...(parts && Object.keys(parts).length > 0 && { scoreParts: parts }),
  };
}

const NOTE_LIMIT = 40;

// The stored list after a save: the newest 40 notes. A stored value that is not a list counts as empty.
export function appendNote(notes, note) {
  return [...(Array.isArray(notes) ? notes : []), note].slice(-NOTE_LIMIT);
}

// The stored list after an undo, without the last note that matches; null when no note matches.
export function removeNote(notes, at, verdict) {
  if (!Array.isArray(notes)) return null;
  const index = notes.findLastIndex((note) => note?.at === at && note?.verdict === verdict);
  if (index < 0) return null;
  return notes.filter((_, position) => position !== index);
}

export function readExportedNotes(text) {
  const data = JSON.parse(text);
  if (data?.format !== "gmail-phishing-check-notes" || ![1, 2].includes(data.version))
    throw new Error("Not a notes export from this extension.");
  return validNotes(data.notes);
}

export function exportNotes(notes, { extensionVersion, now }) {
  return JSON.stringify(
    {
      format: "gmail-phishing-check-notes",
      version: 2,
      exportedAt: new Date(now).toISOString(),
      extensionVersion,
      notes: validNotes(notes),
    },
    null,
    2,
  );
}
