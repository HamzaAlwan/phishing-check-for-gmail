// The banner's feedback row: from the open details, report a false alarm or a miss with the same note the popup
// saves, and Undo it. The note's lifecycle and the row's look live in `../session/note-row.js`.
import { presentResult } from "./guidance.js";
import { element } from "./report.js";
import { moveNote, noteRowView } from "../session/note-row.js";
import { NOTE_MISS, NOTE_UNDO } from "../session/notes.js";
import { LABELS, isChecked, isWarning } from "../settings.js";

function busy(control, value) {
  if (value) control.setAttribute("aria-disabled", "true");
  else control.removeAttribute("aria-disabled");
}

// Said on the row's controls while the extension context is lost (src/session/extension-context.js).
const BLOCKED = "Reload this tab first.";

function blockedTitle(control, blocked) {
  if (blocked) control.title = BLOCKED;
  else control.removeAttribute("title");
}

// Copies the view to the row's three children without rebuilding them, so focus stays where it is. `blocked`: the
// extension context is lost, so both controls are aria-disabled and say why.
function show(row, view, blocked = false) {
  const [action, status, undo] = row.children;
  action.textContent = view.actionLabel;
  action.hidden = view.actionHidden;
  busy(action, view.actionBusy || blocked);
  blockedTitle(action, blocked);
  if (status.textContent !== view.text) status.textContent = view.text;
  undo.hidden = view.undoHidden;
  busy(undo, view.undoBusy || blocked);
  blockedTitle(undo, blocked);
}

// The kind of note the result offers.
const offered = (result) => (result.label === LABELS.safe ? "missed" : "false-alarm");

// `presentation()` returns the current { sensitivity, healthBroken }; it is read on every paint, including the
// repaint after a click. `extension` reaches the worker: `send(message)` returns a promise and never throws,
// `blocked()` says the extension context is lost, and `onBlocked()` points the user at the reload notice.
export function createNoteRows(document, presentation, extension) {
  // Moves the note, shows the in-flight phase at once, and sends the request. The reply is dropped when the note or
  // the result's label has moved on since the request was sent.
  function begin(state, to, request, settle, focus) {
    const pending = moveNote(state.note, to);
    if (!pending) return;
    const label = state.result?.label;
    state.note = pending;
    show(state.noteRow, noteRowView(pending, offered(state.result)));
    extension
      .send(request(pending))
      .then(
        (reply) => settle(pending, reply),
        () => settle(pending, undefined),
      )
      .then((next) => {
        if (state.note !== pending || state.result?.label !== label) return;
        state.note = next;
        paintNoteRow(state);
        focus(next);
      });
  }

  function paintNoteRow(state) {
    state.noteRow?.remove();
    const result = state.result;
    if (!isChecked(result) || state.rendered.concise) return;
    const view = presentResult(result, presentation());
    const risky = isWarning(result.label);
    if (view.partial || (!risky && result.label !== LABELS.safe)) return;
    const extra = state.report.querySelector(".gpc-extra");
    if (!extra) return;
    const verdict = risky ? "false-alarm" : "missed";
    const row = (state.noteRow ??= (() => {
      const node = element(document, "div", { className: "gpc-note-row" });
      const action = element(document, "button", { className: "gpc-text-button gpc-note-action" });
      action.type = "button";
      const status = element(document, "span", { className: "gpc-note-status" });
      status.setAttribute("role", "status");
      const undo = element(document, "button", { className: "gpc-text-button gpc-note-undo", text: "Undo" });
      undo.type = "button";
      node.append(action, status, undo);
      action.addEventListener("click", (event) => {
        if (!event.isTrusted) return;
        event.stopPropagation();
        if (extension.blocked()) return extension.onBlocked();
        const current = state.result;
        const kind = offered(current);
        begin(
          state,
          "saving",
          () => ({
            type: NOTE_MISS,
            codes: current.findings.map(({ code }) => code),
            band: current.label,
            verdict: kind,
            score: current.score,
            scoreParts: current.scoreParts,
          }),
          (pending, reply) =>
            reply?.saved
              ? moveNote(pending, "saved", { at: reply.at, verdict: kind })
              : moveNote(pending, "save-failed"),
          (next) => {
            if (next.phase === "saved") undo.focus();
          },
        );
      });
      undo.addEventListener("click", (event) => {
        if (!event.isTrusted) return;
        event.stopPropagation();
        if (extension.blocked()) return extension.onBlocked();
        begin(
          state,
          "undoing",
          ({ at, verdict: kind }) => ({ type: NOTE_UNDO, at, verdict: kind }),
          (pending, removed) => moveNote(pending, removed ? "removed" : "undo-failed"),
          (next) => {
            if (next.phase === "removed") action.focus();
          },
        );
      });
      return node;
    })());
    show(row, noteRowView(state.note, verdict), extension.blocked());
    extra.append(row);
  }
  return paintNoteRow;
}
