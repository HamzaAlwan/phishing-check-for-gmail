// Settings → Feedback notes: the saved notes as a table, with export and a confirmed clear.
import { NOTES_CLEAR, NOTES_KEY, exportNotes, presentNotes } from "../session/notes.js";

export function startFeedbackNotes() {
  const notesCount = document.querySelector("#notes-count");
  const notesTable = document.querySelector("#notes-table");
  const notesRows = document.querySelector("#notes-rows");
  const exportButton = document.querySelector("#export-notes");
  const clearButton = document.querySelector("#clear-notes");
  const clearConfirmation = document.querySelector("#clear-confirmation");
  const clearPrompt = document.querySelector("#clear-prompt");
  const confirmClear = document.querySelector("#confirm-clear");
  const cancelClear = document.querySelector("#cancel-clear");
  const retryNotes = document.querySelector("#retry-notes");
  let storedNotes = [];
  let notesUnavailable = false;

  function resetClear() {
    clearConfirmation.hidden = true;
    clearButton.hidden = false;
  }

  function paintNotes() {
    const view = presentNotes(storedNotes);
    notesCount.textContent = notesUnavailable ? "Could not load feedback notes." : view.countText;
    retryNotes.hidden = !notesUnavailable;
    notesTable.hidden = notesUnavailable || view.empty;
    exportButton.disabled = clearButton.disabled = notesTable.hidden;
    if (notesTable.hidden) resetClear();
    clearPrompt.textContent = `Delete ${view.rows.length} ${view.rows.length === 1 ? "note" : "notes"} from this device?`;
    notesRows.replaceChildren(
      ...view.rows.map((row) => {
        const tr = document.createElement("tr");
        for (const value of [row.date, row.verdict, row.band, row.rules]) {
          const td = document.createElement("td");
          td.textContent = value;
          tr.append(td);
        }
        return tr;
      }),
    );
  }

  async function loadNotes() {
    try {
      storedNotes = (await chrome.storage.local.get(NOTES_KEY))[NOTES_KEY];
      notesUnavailable = false;
    } catch {
      notesUnavailable = true;
    }
    paintNotes();
  }

  exportButton.addEventListener("click", () => {
    const now = Date.now();
    const text = exportNotes(storedNotes, { extensionVersion: chrome.runtime.getManifest().version, now });
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "phishing-check-notes-" + new Date(now).toISOString().slice(0, 10) + ".json";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  });

  clearButton.addEventListener("click", () => {
    clearConfirmation.hidden = false;
    clearButton.hidden = true;
    confirmClear.focus();
  });
  cancelClear.addEventListener("click", () => {
    resetClear();
    clearButton.focus();
  });
  confirmClear.addEventListener("click", async () => {
    confirmClear.disabled = cancelClear.disabled = true;
    try {
      // The worker clears in turn with note saves, so a save already in flight cannot write the old list back.
      if ((await chrome.runtime.sendMessage({ type: NOTES_CLEAR })) !== true) throw new Error("not cleared");
      storedNotes = [];
      paintNotes();
      notesCount.focus();
    } catch {
      notesCount.textContent = "Couldn’t clear your notes. Try again, or reload this page.";
      confirmClear.focus();
    } finally {
      confirmClear.disabled = cancelClear.disabled = false;
    }
  });
  retryNotes.addEventListener("click", () => {
    void loadNotes().then(() => notesCount.focus());
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && NOTES_KEY in changes) {
      storedNotes = changes[NOTES_KEY].newValue;
      notesUnavailable = false;
      paintNotes();
    }
  });
  void loadNotes();
}
