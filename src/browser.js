import {
  unreadSettings,
  preferenceKeys,
  ADD_TRUSTED,
  deliver,
  READ_SETTINGS,
  READ_RETRY_DELAYS,
  REMOVE_TRUSTED,
  SAVE_PREFERENCES,
  SAVE_TRUSTED,
  TRUSTED_SENDERS,
} from "./settings.js";
import { settleSettings } from "./session/settings.js";
import { extensionContext } from "./session/extension-context.js";

const RESULTS_PORT = "gmail-phishing-check:results";
const HEADER_PORT = "gmail-phishing-check:headers:";
export const OPEN_HEADER_IMPORT = "gmail-phishing-check:open-header-import";
export const OPEN_AI_SETTINGS = "gmail-phishing-check:open-ai-settings";
// Popup to worker: is a live Gmail tab open (reply true or false), and bring it to the front (reply true or false).
// Both carry `except`, the popup's own tab id when it has one, which is left out.
export const GMAIL_AVAILABLE = "gmail-available";
export const FOCUS_GMAIL = "focus-gmail";
// Worker to the Gmail tab, after the keyboard command: check the open message.
export const CHECK_MESSAGE = "check-message";
// Header import page to the Gmail tab: show the message the import belongs to (reply true when found).
export const SHOW_HEADER_IMPORT_MESSAGE = "show-header-import-message";

// A message to the worker through the content script's extension context (src/session/extension-context.js): it
// rejects, and never throws, once that context is lost. The extension pages use it too; their context never is.
function send(message) {
  return extensionContext.request((api) => api.runtime.sendMessage(message));
}

export async function readSettings() {
  const response = await send({ type: READ_SETTINGS });
  if (!response?.settings) throw new Error("Private settings are unavailable.");
  return response.settings;
}

const NOT_SAVED = "Private settings could not be saved.";

export async function savePreferences(preferences) {
  if (!(await chrome.runtime.sendMessage({ type: SAVE_PREFERENCES, preferences }))) throw new Error(NOT_SAVED);
}

// `shown` is the list the form showed, so the worker counts as removed only entries the user saw and deleted.
export async function saveTrustedSenders(list, shown) {
  if (!(await chrome.runtime.sendMessage({ type: SAVE_TRUSTED, list, shown }))) throw new Error(NOT_SAVED);
}

export async function addTrustedSender(value) {
  const result = await chrome.runtime.sendMessage({ type: ADD_TRUSTED, value });
  if (!result) throw new Error(NOT_SAVED);
  return result;
}

export async function removeTrustedSender(value) {
  const result = await chrome.runtime.sendMessage({ type: REMOVE_TRUSTED, value });
  if (!result) throw new Error(NOT_SAVED);
  return result;
}

// Load states:
// - not loaded: nothing delivered yet;
// - loaded: the latest settings delivered; a result with `trustedUnavailable` counts as loaded, keeps the trusted list
//   delivered before it (settleSettings) and is retried;
// - failed before load: unreadSettings delivered (the defaults without automatic header checks), retried;
// - failed after load: the old settings kept, retried;
// - stale reply: a reply to an older refresh is dropped, and so are its pending retries.
// A retry waits each of READ_RETRY_DELAYS in turn (250 ms, 1 s, 4 s); after the last, the next storage change reads.
// - context lost (a tab whose extension was reloaded): the settings delivered last are kept, and nothing is retried.
export function watchSettings(listener) {
  let revision = 0;
  let delivered = null;
  // `attempt` counts the retries so far; READ_RETRY_DELAYS gives the wait before the next one.
  function refresh(attempt = 0) {
    const expected = ++revision;
    const retryLater = () => {
      if (extensionContext.lost) return;
      if (attempt < READ_RETRY_DELAYS.length)
        setTimeout(() => {
          if (expected === revision) refresh(attempt + 1);
        }, READ_RETRY_DELAYS[attempt]);
    };
    readSettings().then(
      (settings) => {
        if (expected !== revision) return;
        delivered = settleSettings(delivered, settings);
        deliver(listener, delivered);
        if (settings.trustedUnavailable) retryLater();
      },
      () => {
        if (expected !== revision) return;
        if (!delivered) {
          delivered = unreadSettings;
          deliver(listener, unreadSettings);
        }
        retryLater();
      },
    );
  }
  extensionContext.call((api) =>
    api.storage.onChanged.addListener((changes, area) => {
      if (
        (area === "sync" && [...preferenceKeys, "allowlist"].some((key) => changes[key])) ||
        (area === "local" && changes[TRUSTED_SENDERS])
      )
        refresh();
    }),
  );
  refresh();
}

export function openOptions() {
  return chrome.runtime.openOptionsPage();
}

export function openAiSettings() {
  return send({ type: OPEN_AI_SETTINGS });
}

export async function connectToActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return null;
  return connectToResultTab(tab.id);
}

function connectToResultTab(tabId) {
  return { tabId, port: chrome.tabs.connect(tabId, { name: RESULTS_PORT, frameId: 0 }) };
}

export function onResultsConnection(listener) {
  extensionContext.call((api) => {
    const popup = api.runtime.getURL("popup.html");
    api.runtime.onConnect.addListener((port) => {
      if (
        port.name === RESULTS_PORT &&
        port.sender?.id === api.runtime.id &&
        port.sender.url?.split("#", 1)[0] === popup
      )
        listener(port);
    });
  });
}

export function openHeaderImport(tabId, messageId) {
  return chrome.tabs.create({ url: chrome.runtime.getURL("headers.html") + "#" + tabId + "/" + messageId });
}

export function openHeaderImportFromGmail(messageId) {
  return send({ type: OPEN_HEADER_IMPORT, messageId });
}

function headerImportTarget(fragment) {
  const target = /^#(\d+)\/([a-f0-9-]{36})$/u.exec(fragment);
  if (!target || !Number.isSafeInteger(Number(target[1]))) return null;
  return { tabId: Number(target[1]), messageId: target[2] };
}

export function connectHeaderImport(fragment) {
  const target = headerImportTarget(fragment);
  return target ? chrome.tabs.connect(target.tabId, { name: HEADER_PORT + target.messageId, frameId: 0 }) : null;
}

export async function returnToHeaderSource(fragment) {
  const target = headerImportTarget(fragment);
  if (!target) return false;
  const found = await chrome.tabs.sendMessage(
    target.tabId,
    { type: SHOW_HEADER_IMPORT_MESSAGE, messageId: target.messageId },
    { frameId: 0 },
  );
  if (!found) return false;
  const tab = await chrome.tabs.update(target.tabId, { active: true });
  if (tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
  return true;
}

export function onHeaderConnection(listener) {
  extensionContext.call((api) => {
    const headerPage = api.runtime.getURL("headers.html");
    api.runtime.onConnect.addListener((port) => {
      if (
        !port.name.startsWith(HEADER_PORT) ||
        port.sender?.id !== api.runtime.id ||
        port.sender?.url?.split("#", 1)[0] !== headerPage
      )
        return;
      listener(port, port.name.slice(HEADER_PORT.length));
    });
  });
}
