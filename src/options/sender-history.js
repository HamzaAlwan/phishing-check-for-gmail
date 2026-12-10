// Settings → Sender history: a confirmed clear of the first-contact history kept on this device.
import { HISTORY_KEY } from "../privacy/history.js";

export function startSenderHistory() {
  const clearHistory = document.querySelector("#clear-history");
  const historyStatus = document.querySelector("#history-status");
  const historyConfirmation = document.querySelector("#history-confirmation");
  const confirmHistory = document.querySelector("#confirm-history");
  const cancelHistory = document.querySelector("#cancel-history");
  clearHistory.addEventListener("click", () => {
    historyConfirmation.hidden = false;
    clearHistory.hidden = true;
    historyStatus.textContent = "";
    confirmHistory.focus();
  });
  cancelHistory.addEventListener("click", () => {
    historyConfirmation.hidden = true;
    clearHistory.hidden = false;
    clearHistory.focus();
  });
  confirmHistory.addEventListener("click", async () => {
    confirmHistory.disabled = cancelHistory.disabled = true;
    try {
      await chrome.storage.local.remove(HISTORY_KEY);
      historyStatus.textContent = "Sender history cleared.";
    } catch {
      historyStatus.textContent = "Couldn’t clear sender history. Try again, or reload this page.";
    } finally {
      confirmHistory.disabled = cancelHistory.disabled = false;
      historyConfirmation.hidden = true;
      clearHistory.hidden = false;
      clearHistory.focus();
    }
  });
}
