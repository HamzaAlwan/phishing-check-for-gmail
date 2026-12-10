import { readSettings, savePreferences, saveTrustedSenders } from "./browser.js";
import { normalizeTrustedEntry } from "./detection/trust.js";
import { defaultSettings, normalizeSettings, preferenceKeys, sensitivities, TRUSTED_SENDERS } from "./settings.js";
import { displayRiskLabel, sensitivityExample } from "./ui/guidance.js";
import { icon } from "./ui/icons.js";
import { renderReport } from "./ui/report.js";
import {
  checkAiCredential,
  connectAi,
  disconnectAi,
  EMAIL_BY_DEFAULT,
  ONE_CLICK,
  checkSavedServer,
  saveAiConnectionPreferences,
  watchAiState,
} from "./ai/settings.js";
import { canSendKey, checkAddress, isValidServerKey, permissionFor } from "./ai/address.js";
import { checkServer } from "./ai/credential-check.js";
import { routeFacts } from "./ai/route-copy.js";
import {
  DEFAULT_MODEL,
  defaultModel,
  DEFAULT_PROVIDER,
  describeRoute,
  getModel,
  getProvider,
  isAddressRoute,
  modelGroups,
  models,
  providers,
} from "./ai/providers.js";
import {
  aiSubmitAction,
  defaultAddress,
  disconnectedText,
  ollamaSetupSteps,
  presentAiForm,
  presentAiLink,
  presentKeyStatus,
  presentAiUpdate,
  presentCredentialCheck,
  mergeExternal,
  presentOneClick,
  presentPreferences,
  presentTrusted,
  reviewAllowlist,
  SERVER_STEPS,
  presentServerCheck,
  settleOneClick,
} from "./session/settings.js";
import { oneClickConfirmation, oneClickRecord } from "./session/one-click.js";
import { renderConsent } from "./ui/ai-disclosure.js";
import { startFeedbackNotes } from "./options/feedback-notes.js";
import { startSenderHistory } from "./options/sender-history.js";

const form = document.querySelector("#preferences-form");
const trustedForm = document.querySelector("#trusted-form");
const trustedFields = document.querySelector("#trusted-fields");
const dirtyHint = document.querySelector("#trusted-dirty");
const trustedNotice = document.querySelector("#trusted-notice");
const picker = document.querySelector("#sensitivity");
const allowlist = document.querySelector("#allowlist");
const autoHeaders = document.querySelector("#auto-headers");
const autoHeadersTargeted = document.querySelector("#auto-headers-targeted");
const warnLinks = document.querySelector("#warn-links");
const listMarkers = document.querySelector("#list-markers");
const fields = document.querySelector("#preferences");
const status = document.querySelector("#status");
const trustedStatus = document.querySelector("#trusted-status");
const thresholds = document.querySelector("#thresholds");
// presentPreferences in session/settings.js lists the phases. `message` holds only the error of a failed save.
let preferencePhase = { name: "loading", message: "" };
let savedPreferences = defaultSettings;
const pendingPreferences = new Map();
const preferencesLoaded = () => preferencePhase.name !== "loading" && preferencePhase.name !== "load-failed";

for (const key of ["standard", "high"]) {
  picker.add(new Option(sensitivities[key].name, key));
}
// No value until the stored settings arrive, so nothing visibly flips from a default to the saved choice.
picker.selectedIndex = -1;

function paintPreferences() {
  const setting = sensitivities[picker.value] ?? sensitivities.standard;
  const view = presentPreferences({
    ...preferencePhase,
    pending: pendingPreferences.size,
    mode: form.elements.mode.value,
    autoHeaders: autoHeaders.checked,
    suspicious: setting.suspicious,
    likely: setting.likely,
    example: sensitivityExample(picker.value),
  });
  fields.disabled = view.fieldsDisabled;
  status.textContent = view.message;
  autoHeaders.disabled = view.autoHeadersDisabled;
  autoHeadersTargeted.disabled = view.targetedDisabled;
  thresholds.textContent = view.thresholds + " " + view.example;
}

function showPreferences() {
  form.elements.mode.value = pendingPreferences.get("mode")?.value ?? savedPreferences.mode;
  picker.value = pendingPreferences.get("sensitivity")?.value ?? savedPreferences.sensitivity;
  autoHeaders.checked = pendingPreferences.get("autoHeaders")?.value ?? savedPreferences.autoHeaders;
  autoHeadersTargeted.checked =
    pendingPreferences.get("autoHeadersTargeted")?.value ?? savedPreferences.autoHeadersTargeted;
  warnLinks.checked = pendingPreferences.get("warnLinks")?.value ?? savedPreferences.warnLinks;
  listMarkers.checked = pendingPreferences.get("listMarkers")?.value ?? savedPreferences.listMarkers;
  paintPreferences();
  paintPractice();
}

let lastSaved = [];
// The trusted form is one phase; presentTrusted in session/settings.js lists the phases and what each shows. While it
// is "unavailable" the worker cannot read the list: its fields stay disabled so nothing is saved over it, and the text
// and lastSaved keep what they held.
let trustedPhase = "loading";
let trustedProblemText = "";
let trustedReset = false;

function isDirty() {
  const reviewed = reviewAllowlist(allowlist.value, normalizeTrustedEntry);
  return !reviewed.ok || reviewed.entries.join("\n") !== lastSaved.join("\n");
}

function setTrustedPhase(phase, problem = "") {
  trustedPhase = phase;
  trustedProblemText = problem;
  paintTrusted();
}

// The one painter of the trusted form. The notice has its own element, so "Settings saved." from another field doesn't
// replace it before the list is saved. An invalid entry is an error on the field itself: marked invalid, described by
// the message under it.
function paintTrusted() {
  const view = presentTrusted(trustedPhase, { dirty: isDirty(), reset: trustedReset, problem: trustedProblemText });
  trustedFields.disabled = view.fieldsDisabled;
  trustedStatus.textContent = view.status;
  trustedStatus.dataset.kind = view.kind;
  if (view.invalid) {
    allowlist.setAttribute("aria-invalid", "true");
    allowlist.setAttribute("aria-describedby", "trust-hint trusted-status");
  } else {
    allowlist.removeAttribute("aria-invalid");
    allowlist.setAttribute("aria-describedby", "trust-hint");
  }
  dirtyHint.hidden = !view.dirtyHint;
  trustedNotice.textContent = view.notice;
  trustedNotice.hidden = !view.notice;
}

// "Settings saved." is a quiet chip beside the panel heading; it clears itself after about three seconds.
let savedTimer;
function say(name, message = "") {
  preferencePhase = { name, message };
  paintPreferences();
  clearTimeout(savedTimer);
  if (name === "saved") {
    savedTimer = setTimeout(() => {
      if (preferencePhase.name === "saved") say("ready");
    }, 3000);
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
});
form.addEventListener("change", async ({ target }) => {
  if (!preferencesLoaded()) return;
  const key = target === autoHeaders ? "autoHeaders" : target.name;
  if (!preferenceKeys.includes(key)) return;
  const change = { value: target.type === "checkbox" ? target.checked : target.value, saved: savedPreferences[key] };
  pendingPreferences.set(key, change);
  if (trustedPhase === "saved") setTrustedPhase("editing");
  say("saving");
  try {
    await savePreferences({ [key]: change.value });
    if (pendingPreferences.get(key) !== change) return;
    if (savedPreferences[key] === change.saved) savedPreferences = { ...savedPreferences, [key]: change.value };
    pendingPreferences.delete(key);
    // "Settings saved." only once no other field is still saving.
    say(pendingPreferences.size ? "saving" : "saved");
  } catch {
    if (pendingPreferences.get(key) !== change) return;
    pendingPreferences.delete(key);
    const label = {
      mode: "scan mode",
      autoHeaders: "automatic header setting",
      autoHeadersTargeted: "targeted header setting",
      sensitivity: "sensitivity",
      warnLinks: "link warning setting",
      listMarkers: "message list setting",
    }[key];
    say("ready", `Could not save the ${label}. The saved value is shown. Try again.`);
  }
  showPreferences();
});
form.addEventListener("input", () => paintPreferences());

// Typing clears an invalid-entry error and a "Settings saved." that no longer describes the field.
allowlist.addEventListener("input", () => {
  setTrustedPhase(
    trustedPhase === "invalid" || trustedPhase === "saved" ? "editing" : trustedPhase,
    trustedProblemText,
  );
});

trustedForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (presentTrusted(trustedPhase).fieldsDisabled) return;
  const reviewed = reviewAllowlist(allowlist.value, normalizeTrustedEntry);
  if (!reviewed.ok) {
    setTrustedPhase("invalid", reviewed.message);
    if (reviewed.focus) allowlist.focus();
    return;
  }
  setTrustedPhase("saving");
  if (preferencePhase.name === "saved") say("ready");
  let saved = false;
  try {
    await saveTrustedSenders(reviewed.entries, lastSaved);
    lastSaved = reviewed.entries;
    allowlist.value = reviewed.entries.join("\n");
    trustedReset = false;
    saved = true;
  } catch {}
  // A re-read that found the list unreadable while this save ran keeps the form unavailable.
  if (trustedPhase === "saving") setTrustedPhase(saved ? "saved" : "failed");
  else paintTrusted();
});

// Site access that Find models asked for and no connection uses is withdrawn when the page closes too.
window.addEventListener("pagehide", releaseFindAccess);

window.addEventListener("beforeunload", (event) => {
  if (isDirty()) event.preventDefault();
});

// A read of the trusted list, from the first load or a later re-read. An unavailable result keeps the text and
// lastSaved; a readable one shows the list (kept beside unsaved edits) and leaves loading or unavailable for editing.
function showTrusted(settings) {
  if (settings.trustedUnavailable === true) {
    setTrustedPhase("unavailable");
    return;
  }
  const current = settings.allowlist;
  if (isDirty()) {
    allowlist.value = mergeExternal(
      allowlist.value.split(/\r?\n/u),
      lastSaved,
      current,
      (line) => normalizeTrustedEntry(line) ?? line.trim(),
    ).join("\n");
  } else {
    allowlist.value = current.join("\n");
  }
  lastSaved = current;
  trustedReset = settings.trustedReset === true;
  const waiting = trustedPhase === "loading" || trustedPhase === "unavailable";
  setTrustedPhase(waiting ? "editing" : trustedPhase, trustedProblemText);
}

readSettings()
  .then((settings) => {
    savedPreferences = settings;
    showPreferences();
    showTrusted(settings);
    say("ready");
  })
  .catch(() => {
    say("load-failed");
  });

let externalRevision = 0;
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync") {
    const entries = preferenceKeys.filter((key) => changes[key]).map((key) => [key, changes[key].newValue]);
    if (entries.length) {
      savedPreferences = normalizeSettings({ ...savedPreferences, ...Object.fromEntries(entries) });
      showPreferences();
    }
  }
  if (area !== "local" || !changes[TRUSTED_SENDERS] || !preferencesLoaded()) return;
  const expected = ++externalRevision;
  readSettings()
    .then((settings) => {
      if (expected !== externalRevision) return;
      showTrusted(settings);
    })
    .catch(() => {});
});

const aiForm = document.querySelector("#ai-form");
const aiFields = document.querySelector("#ai-fields");
const tokenInput = document.querySelector("#ai-token");
const credentialStatus = document.querySelector("#ai-credential-state");
const rememberToken = document.querySelector("#ai-remember");
const providerPicker = document.querySelector("#ai-provider");
const modelPicker = document.querySelector("#ai-model");
const connection = document.querySelector("#ai-connection-state");
const disconnect = document.querySelector("#ai-disconnect");
const connect = aiForm.querySelector("button[type=submit]");
const aiStatus = document.querySelector("#ai-settings-status");
const emailByDefault = document.querySelector("#ai-email-default");
const activeNote = document.querySelector("#ai-active-provider");
const addressField = document.querySelector("#ai-address-field");
const addressInput = document.querySelector("#ai-address");
const addressProblem = document.querySelector("#ai-address-problem");
const checkServerButton = document.querySelector("#ai-check-server");
const serverStatus = document.querySelector("#ai-server-status");
const modelPickerField = document.querySelector("#ai-model-picker-field");
const modelNameField = document.querySelector("#ai-model-name-field");
const modelNameInput = document.querySelector("#ai-model-name");
const keyProblem = document.querySelector("#ai-key-problem");
const tokenHint = document.querySelector("#ai-token-hint-text");
const warningList = document.querySelector("#ai-warnings");
const qualityNote = document.querySelector("#ai-quality-note");
const ollamaSetup = document.querySelector("#ai-ollama-setup");
const ollamaPlatform = document.querySelector("#ai-ollama-platform");
const ollamaCommand = document.querySelector("#ai-ollama-command");
const copyCommand = document.querySelector("#ai-copy-command");
const copyStatus = document.querySelector("#ai-copy-status");
const CLOUD_TOKEN_HINT = tokenHint.textContent;
const CLOUD_KEY_MAX = 256;
const ADDRESS_KEY_MAX = 512;
// Disconnecting forgets the credential, so it asks first, like Clear notes.
const disconnectConfirmation = document.querySelector("#disconnect-confirmation");
const confirmDisconnect = document.querySelector("#confirm-disconnect");
const cancelDisconnect = document.querySelector("#cancel-disconnect");
let aiState;
// presentAiLink in session/settings.js lists the link values; presentAiUpdate the update phases.
let aiLink = "checking";
let aiPhase = { name: "idle" };
let confirmingDisconnect = false;
// The check of the saved credential; presentCredentialCheck in session/settings.js lists the steps. A new object for
// every step, so the status line is written (and announced) once per change. `connectionId` is the revision the
// result belongs to (null while checking).
let credentialCheck = { step: "none", connectionId: null };
// Only the reply to the latest request counts.
let checkRequests = 0;
// The check of the server an address route names: its step (SERVER_STEPS in session/settings.js), the models it listed and
// the checked address it belongs to, so typing another address drops the result from view.
let serverCheck = { step: "none", models: [], base: "" };
// Only the reply to the latest request counts.
let serverRequests = 0;
// The site access Find models asked for before any connection held it; withdrawn again if no connection uses it.
let findAccess = null;
// Whether this page load has made its check on opening: one request per load, for the first state that arrives.
let openingCheckDone = false;
// What the status line last showed: the update phase or the credential check, whichever changed last.
let statusOwner = "update";
let paintedStatus;

// The one writer of the AI status line, so its text and kind never disagree. The update phase or the credential check
// writes it once when it changes; the email and one-click choices write their errors here too, and a later repaint
// keeps them.
function setAiStatus(kind, text) {
  aiStatus.dataset.kind = kind;
  aiStatus.textContent = text;
}

for (const [key, provider] of Object.entries(providers)) providerPicker.add(new Option(provider.label, key));
function refreshModels(preferred) {
  const providerId = providerPicker.value;
  const groups = modelGroups
    .map(({ label, ids }) => {
      const group = document.createElement("optgroup");
      group.label = label;
      for (const key of ids.filter((id) => getModel(providerId, id))) {
        group.append(new Option(models[key], key));
      }
      return group;
    })
    .filter((group) => group.childElementCount);
  modelPicker.replaceChildren(...groups);
  modelPicker.value = getModel(providerId, preferred) ? preferred : defaultModel(providerId);
}

const isAddressSelected = () => isAddressRoute(providerPicker.value);
const currentBase = () => {
  const checked = checkAddress(providerPicker.value, addressInput.value);
  return checked.ok ? checked.base : "";
};
// A check result counts only for the address it was made for.
const shownServerCheck = () =>
  serverCheck.base && serverCheck.base === currentBase() ? serverCheck : { step: "none", models: [], base: "" };

// The listed models, plus the saved model while this very server is the connected one (so it stays visible).
function listedModels() {
  const { models: listed } = shownServerCheck();
  const connectedModel = aiState?.connectionId && aiState.address === currentBase() ? aiState.model : "";
  return listed.length > 0 && connectedModel && !listed.includes(connectedModel) ? [connectedModel, ...listed] : listed;
}

function selectedModelId() {
  if (!isAddressSelected()) return modelPicker.value;
  return listedModels().length > 0 ? modelPicker.value : modelNameInput.value.trim();
}

// Keeps the picker equal to the server's list, and its selection while the list stays the same. Ids go in as option
// text, never as markup.
function syncAddressModels() {
  const ids = listedModels();
  const shown = [...modelPicker.options].map((option) => option.value);
  if (ids.length === shown.length && ids.every((id, index) => id === shown[index])) return;
  const previous = modelPicker.value;
  modelPicker.replaceChildren(...ids.map((id) => new Option(id, id)));
  modelPicker.value = ids.includes(previous) ? previous : (ids[0] ?? "");
}

function paintServerStatus(view) {
  const message = view.serverMessage ?? "";
  if (serverStatus.textContent !== message) serverStatus.textContent = message;
  serverStatus.dataset.kind = view.serverKind ?? "";
}

function markInvalid(field, isInvalid) {
  if (isInvalid) field.setAttribute("aria-invalid", "true");
  else field.removeAttribute("aria-invalid");
}

function paintAddressRoute(view) {
  const isAddress = view.showAddress === true;
  addressField.hidden = !isAddress;
  modelPickerField.hidden = isAddress && view.showModelName;
  modelNameField.hidden = !(isAddress && view.showModelName);
  checkServerButton.textContent = view.checkLabel ?? "Find models";
  checkServerButton.disabled = !view.canCheckServer || serverCheck.step === "checking";
  addressProblem.textContent = view.addressProblem ?? "";
  markInvalid(addressInput, Boolean(view.addressProblem));
  keyProblem.textContent = view.keyProblem ?? "";
  markInvalid(tokenInput, Boolean(view.keyProblem));
  tokenInput.maxLength = isAddress ? ADDRESS_KEY_MAX : CLOUD_KEY_MAX;
  tokenHint.textContent = view.keyHint ?? CLOUD_TOKEN_HINT;
  document.querySelector("#ai-key-link").hidden = isAddress;
  paintServerStatus(view);
  ollamaSetup.hidden = !view.showOllamaSetup;
  warningList.replaceChildren(
    ...(view.warnings ?? []).map((text) => Object.assign(document.createElement("li"), { textContent: text })),
  );
  warningList.hidden = warningList.childElementCount === 0;
  qualityNote.textContent = view.qualityNote ?? "";
  qualityNote.hidden = !view.qualityNote;
}

function paintAi() {
  const provider = getProvider(providerPicker.value);
  if (isAddressSelected()) syncAddressModels();
  const active = aiState?.connectionId ? getProvider(aiState.provider) : null;
  const link = presentAiLink(aiLink, { connected: Boolean(aiState?.connectionId), remembered: aiState?.remembered });
  connection.textContent = link.label;
  connection.dataset.connected = String(Boolean(aiState?.connectionId));
  aiForm.dataset.state = link.state;
  const view = presentAiForm({
    provider: { ...provider, route: isAddressSelected() ? "" : describeRoute(providerPicker.value, modelPicker.value) },
    connected: Boolean(aiState?.connectionId),
    active: active && {
      provider: aiState.provider,
      model: aiState.model,
      address: aiState.address,
      label: active.label,
      modelLabel: isAddressRoute(aiState.provider) ? aiState.model : models[aiState.model],
      remembered: aiState.remembered,
    },
    selectedProviderId: providerPicker.value,
    selectedModelId: selectedModelId(),
    isAddressRoute: isAddressSelected(),
    address: addressInput.value,
    serverCheck: shownServerCheck().step,
    models: listedModels(),
    token: tokenInput.value,
    remember: rememberToken.checked,
    available: link.available,
    saving: aiPhase.name === "saving",
    leftover: aiState?.leftover === true,
  });
  const update = presentAiUpdate(aiPhase);
  const shownCheck = link.available && active ? shownCredentialCheck() : null;
  const check = presentCredentialCheck(shownCheck?.step ?? "none", {
    providerName: active?.name,
    credential: active?.credential,
  });
  document.querySelector("#ai-token-label").textContent = view.keyLabel ?? view.credential;
  const keyStatus = presentKeyStatus({
    active: active && {
      provider: aiState.provider,
      address: aiState.address,
      hasKey: aiState.hasKey,
      remembered: aiState.remembered,
    },
    selectedProviderId: providerPicker.value,
    isAddressRoute: isAddressSelected(),
    typedOrigin: isAddressSelected() ? checkAddress(providerPicker.value, addressInput.value).origin : undefined,
    isRejected: check.credentialRejected,
  });
  credentialStatus.hidden = keyStatus.hidden;
  credentialStatus.textContent = keyStatus.text;
  credentialStatus.dataset.connected = String(keyStatus.isConnected);
  if (view.keyPage) document.querySelector("#ai-key-link").href = view.keyPage;
  paintAddressRoute(view);
  document.querySelector("#ai-route").textContent = view.route;
  const privacy = document.querySelector("#ai-privacy");
  privacy.textContent = view.privacy;
  privacy.hidden = !view.privacy;
  activeNote.hidden = view.activeHidden;
  // Whether the provider accepts the credential is the status line's to say (the credential check).
  activeNote.textContent = view.activeHidden ? "" : view.activeText;
  tokenInput.placeholder = keyStatus.isSaved ? "Enter a new key to replace it" : "";
  tokenInput.required = view.tokenRequired;
  if (view.disconnectHidden) confirmingDisconnect = false;
  disconnect.hidden = view.disconnectHidden || confirmingDisconnect;
  disconnectConfirmation.hidden = !confirmingDisconnect;
  connect.disabled = view.connectDisabled;
  connect.textContent = view.connectLabel;
  aiFields.disabled = view.fieldsDisabled;
  if (update.busy) aiForm.setAttribute("aria-busy", "true");
  else aiForm.removeAttribute("aria-busy");
  // An idle update phase (typing, a new provider) does not clear a check result; any other phase newer than the check
  // takes the line.
  const status = shownCheck && (statusOwner === "check" || aiPhase.name === "idle") ? shownCheck : aiPhase;
  if (status !== paintedStatus) {
    paintedStatus = status;
    if (status === aiPhase) setAiStatus(update.kind, update.message);
    else setAiStatus(check.kind, check.message);
  }
}

// The check shown for the current connection: one still running, or a result for this very revision.
function shownCredentialCheck() {
  const { step, connectionId } = credentialCheck;
  if (step === "none") return null;
  return step === "checking" || connectionId === aiState.connectionId ? credentialCheck : null;
}

function setCredentialCheck(step, connectionId = null) {
  credentialCheck = { step, connectionId };
  statusOwner = "check";
  paintAi();
}

// Asks the worker to check the saved credential. The form stays usable while it runs. A reply that is not the latest
// request's is dropped; a reply for another revision is kept but shown only while that revision is the current one.
async function runCredentialCheck() {
  if (!chrome.runtime?.id) return;
  const request = ++checkRequests;
  setCredentialCheck("checking");
  const reply = await checkAiCredential();
  if (request !== checkRequests) return;
  if (reply && ["accepted", "rejected", "unknown"].includes(reply.result) && typeof reply.connectionId === "string")
    setCredentialCheck(reply.result, reply.connectionId);
  // No usable connection, or it changed while the check ran: nothing is known about the credential shown now.
  else setCredentialCheck(aiState?.connectionId ? "unknown" : "none", aiState?.connectionId ?? null);
}

function setServerCheck(step, base, listed = []) {
  if (!SERVER_STEPS.includes(step)) throw new Error("Unknown server check step: " + step);
  serverCheck = { step, models: listed, base };
  if (presentServerCheck(step).isOllamaSetupOpen) ollamaSetup.open = true;
  paintAi();
}

// Whether a connection already holds the site access `permission` names, so withdrawing it would break that connection.
const isHeldByConnection = (permission) =>
  Boolean(aiState?.connectionId && aiState.address) &&
  permissionFor(aiState.address).origins[0] === permission.origins[0];

// Whether the site access Find models asked for is the one `base` needs.
const isFindAccessFor = (base) =>
  Boolean(findAccess && base) && permissionFor(base).origins[0] === findAccess.origins[0];

// Withdraws site access that Find models asked for and no connection uses.
function releaseFindAccess() {
  if (!findAccess) return;
  const permission = findAccess;
  findAccess = null;
  if (!isHeldByConnection(permission)) void chrome.permissions.remove(permission).catch(() => {});
}

// Typing an address on another site makes the access Find models asked for unused.
function releaseFindAccessForOtherSite() {
  if (!findAccess) return;
  // An address that is not valid yet names no site, so the access is unused until a valid one is typed.
  const base = currentBase();
  if (!base || permissionFor(base).origins[0] !== findAccess.origins[0]) releaseFindAccess();
}

// Asks the worker to check the saved server connection. Only the latest request's reply counts.
async function runServerCheck() {
  if (!chrome.runtime?.id || !aiState?.address) return;
  const request = ++serverRequests;
  const { connectionId, address } = aiState;
  setServerCheck("checking", address);
  const reply = await checkSavedServer();
  if (request !== serverRequests) return;
  const isUsable = reply && SERVER_STEPS.includes(reply.result) && reply.connectionId === connectionId;
  const listed = isUsable && Array.isArray(reply.models) ? reply.models.filter((id) => typeof id === "string") : [];
  setServerCheck(isUsable ? reply.result : "unknown", address, listed);
}

// The typed key Find models may send: well formed, and allowed to travel to this address. Otherwise empty, and the form
// already says why.
function sendableTypedKey(checked) {
  const token = tokenInput.value.trim();
  return isValidServerKey(token) && canSendKey(checked.transport) ? token : "";
}

// Asks for the site access of `permission`. A refused or failed request counts as not granted.
async function requestSiteAccess(permission) {
  try {
    const [wasHeld, isGranted] = await Promise.all([
      chrome.permissions.contains(permission),
      chrome.permissions.request(permission),
    ]);
    return { wasHeld, isGranted };
  } catch {
    return { wasHeld: false, isGranted: false };
  }
}

// The "Find models" button. The site access request runs first, in the click itself, because Chrome only shows its
// prompt for a user gesture. The saved connection is checked by the worker, which holds the saved key; a key typed
// for the saved address is checked as typed instead, because the user is about to replace the saved one.
async function findModels() {
  const providerId = providerPicker.value;
  const checked = checkAddress(providerId, addressInput.value);
  if (!checked.ok) return;
  const typedKey = sendableTypedKey(checked);
  const isSaved = aiState?.connectionId && aiState.provider === providerId && aiState.address === checked.base;
  if (isSaved && !typedKey) {
    await runServerCheck();
    return;
  }
  const permission = permissionFor(checked.base);
  const request = ++serverRequests;
  const { wasHeld, isGranted } = await requestSiteAccess(permission);
  if (request !== serverRequests) return;
  if (!isGranted) {
    setServerCheck("not-allowed", checked.base);
    return;
  }
  if (!wasHeld) findAccess = permission;
  setServerCheck("checking", checked.base);
  const { result, models: listed } = await checkServer({
    providerId,
    address: checked.base,
    token: typedKey,
    transport: checked.transport,
  });
  if (request !== serverRequests) return;
  setServerCheck(result, checked.base, listed);
}
checkServerButton.addEventListener("click", () => void findModels());

// Puts the saved connection's address and model into the fields, so a new connection and a reload show what is stored.
function showSavedAddress(state) {
  addressInput.value = state.address ?? "";
  modelNameInput.value = state.model ?? "";
}

// A new route starts from its own address, with no key and no model list from the previous one.
function startRoute(providerId) {
  tokenInput.value = "";
  releaseFindAccess();
  serverRequests++;
  serverCheck = { step: "none", models: [], base: "" };
  addressInput.value = defaultAddress(providerId);
  modelNameInput.value = "";
}

providerPicker.value = DEFAULT_PROVIDER;
refreshModels(DEFAULT_MODEL);
paintAi();

watchAiState(
  (state) => {
    if (!aiState || aiState.connectionId !== state.connectionId) {
      if (!aiState || state.connectionId) {
        providerPicker.value = state.provider;
        if (isAddressRoute(state.provider)) showSavedAddress(state);
        else refreshModels(state.model);
      }
      rememberToken.checked = state.remembered === true;
    }
    aiState = state;
    aiLink = "available";
    emailByDefault.checked = state.includeEmailByDefault !== false;
    setOneClickStep(
      settleOneClick(oneClickWritten && oneClickStep.startsWith("saving-") ? "off" : oneClickStep, state),
    );
    paintAi();
    // Opening or reloading Settings with a saved connection checks it once. The state arrives again on every storage
    // or permission change, so only the first one counts. A leftover has no connectionId, so it is not checked.
    if (!openingCheckDone) {
      openingCheckDone = true;
      if (state.connectionId) void (isAddressRoute(state.provider) ? runServerCheck() : runCredentialCheck());
    }
  },
  () => {
    // The form shows the last known connection, so it stays disabled until the state can be read again.
    aiLink = "failed";
    paintAi();
  },
);

// Resolves to whether the action succeeded.
async function updateConnection(action, success) {
  aiPhase = { name: "saving" };
  statusOwner = "update";
  paintAi();
  let done = false;
  try {
    await action();
    tokenInput.value = "";
    aiPhase = { name: "saved", message: success };
    done = true;
  } catch (error) {
    aiPhase = { name: "failed", message: error.message };
  }
  statusOwner = "update";
  paintAi();
  return done;
}

aiForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (aiFields.disabled || connect.disabled) return;
  const providerId = providerPicker.value;
  const modelId = selectedModelId();
  const token = tokenInput.value.trim();
  const remember = rememberToken.checked;
  const address = addressInput.value;
  if (
    aiSubmitAction({
      token,
      connectionId: aiState?.connectionId,
      activeProvider: aiState?.provider,
      selectedProvider: providerId,
      activeAddress: aiState?.address,
      selectedAddress: isAddressSelected() ? currentBase() : undefined,
    }) === "model"
  ) {
    const connectionId = aiState.connectionId;
    let message = "Model updated.";
    if (remember !== aiState.remembered) {
      message = modelId === aiState.model ? "Storage preference updated." : "Model and storage preference updated.";
    }
    void updateConnection(() => saveAiConnectionPreferences(connectionId, modelId, remember), message);
  } else {
    const duration = remember ? "on this device" : "for this session";
    // The connection will own the site access Find models asked for. Handing it over before anything is awaited keeps
    // a page that closes while Connect runs from withdrawing the access in pagehide.
    if (isAddressRoute(providerId) && isFindAccessFor(currentBase())) findAccess = null;
    // A credential just saved is checked with its provider at once.
    void updateConnection(
      () => connectAi({ providerId, modelId, token, remember, address }),
      `${getProvider(providerId).name} access saved ${duration}.`,
    ).then((saved) => {
      if (!saved) return;
      // The connection now owns the site access Find models asked for.
      findAccess = null;
      if (isAddressRoute(providerId)) void runServerCheck();
      else void runCredentialCheck();
    });
  }
});
disconnect.addEventListener("click", () => {
  confirmingDisconnect = true;
  paintAi();
  confirmDisconnect.focus();
});
cancelDisconnect.addEventListener("click", () => {
  confirmingDisconnect = false;
  paintAi();
  disconnect.focus();
});
confirmDisconnect.addEventListener("click", () => {
  confirmingDisconnect = false;
  void updateConnection(disconnectAi, disconnectedText(aiState, getProvider));
});
aiForm.addEventListener("input", (event) => {
  if (event.target === providerPicker) {
    startRoute(providerPicker.value);
    const activeProvider = Boolean(aiState?.connectionId) && providerPicker.value === aiState.provider;
    rememberToken.checked = activeProvider && aiState.remembered;
    if (activeProvider && isAddressSelected()) showSavedAddress(aiState);
    if (!isAddressSelected()) refreshModels(activeProvider ? aiState.model : modelPicker.value);
  }
  if (event.target === addressInput) releaseFindAccessForOtherSite();
  // A new idle phase, so the repaint clears the status line, text and kind together.
  aiPhase = { name: "idle" };
  paintAi();
});
const practiceButton = document.querySelector("#run-practice");
const practiceStatus = document.querySelector("#practice-status");
const practiceResults = document.querySelector("#practice-results");
let runPractice;
let practiceSensitivity;
function paintPractice() {
  const level = picker.value || "standard";
  if (!runPractice || practiceSensitivity === level) return;
  practiceSensitivity = level;
  const host = practiceResults;
  host.replaceChildren();
  const samples = runPractice(level);
  for (const item of samples) {
    // Each case is a closed disclosure, so a page of results never runs far past the other column.
    const card = document.createElement("details");
    card.className = "practice-case";
    const head = document.createElement("summary");
    const title = document.createElement("h3");
    title.textContent = item.name;
    const verdict = document.createElement("span");
    verdict.className = "practice-verdict hint";
    verdict.textContent = displayRiskLabel(item.result.label);
    head.append(title, verdict, icon(document, "chevron", "gpc-icon gpc-chevron"));
    const sample = document.createElement("p");
    sample.className = "practice-message";
    sample.textContent = `${item.snapshot.text}${item.snapshot.links.length ? ` Link text ${item.snapshot.links[0].text}.` : ""}`;
    const report = document.createElement("div");
    report.className = "gpc-report";
    renderReport(report, item.result, {
      headingLevel: 4,
      sensitivity: level,
      sender: item.snapshot.sender,
      practice: true,
    });
    card.append(head, sample, report);
    host.append(card);
  }
  practiceStatus.textContent = `${samples.length} samples checked using ${sensitivities[level].name} sensitivity.`;
}
practiceButton.addEventListener("click", async () => {
  practiceButton.disabled = true;
  practiceStatus.textContent = "Checking samples…";
  try {
    if (!runPractice) ({ runPractice } = await import(chrome.runtime.getURL("dist/practice.js")));
    practiceSensitivity = null;
    paintPractice();
  } catch {
    practiceStatus.textContent = "Could not load the sample checks. Try again.";
  }
  practiceButton.disabled = false;
  practiceButton.focus();
});
emailByDefault.addEventListener("change", async () => {
  try {
    await chrome.storage.local.set({ [EMAIL_BY_DEFAULT]: emailByDefault.checked });
  } catch {
    emailByDefault.checked = !emailByDefault.checked;
    setAiStatus("error", "Couldn’t save your email preference. Try again, or reload this page.");
  }
});

// "Send to the AI in one click": ticking the box only opens a confirmation stating, from the live connection, what
// each click will send and to whom; the choice is stored for that provider once confirmed. Unticking is one step.
const oneClick = document.querySelector("#ai-one-click");
const oneClickReason = document.querySelector("#ai-one-click-reason");
const oneClickConfirm = document.querySelector("#one-click-confirmation");
const confirmOneClick = document.querySelector("#confirm-one-click");
const cancelOneClick = document.querySelector("#cancel-one-click");
// One step for the whole control; presentOneClick in session/settings.js lists the steps and what each shows.
let oneClickStep = "unavailable";
// True once the write for the current saving step has landed. From then on the background's state is final, so a
// choice that another change withdrew (a new provider, for example) cannot stay shown as saving.
let oneClickWritten = false;
function setOneClickStep(step) {
  oneClickStep = step;
  paintOneClick();
}
function paintOneClick() {
  const view = presentOneClick(oneClickStep);
  oneClick.checked = view.checked;
  oneClick.disabled = view.disabled;
  oneClick.closest("label").dataset.state = oneClickStep;
  oneClickReason.hidden = !view.reasonShown;
  document.querySelector("#ai-email-default-note").hidden = !view.checked;
  oneClickConfirm.hidden = !view.confirmationShown;
  if (!view.confirmationShown) return;
  const facts = routeFacts(
    { provider: aiState.provider, model: aiState.model, address: aiState.address, transport: aiState.transport },
    { isInGmail: false },
  );
  const confirmation = oneClickConfirmation({
    providerName: getProvider(aiState.provider).name,
    route: facts.route,
    isAddressRoute: isAddressRoute(aiState.provider),
    warnings: facts.warnings,
  });
  document.querySelector("#one-click-prompt").textContent = confirmation.prompt;
  renderConsent(document.querySelector("#one-click-rows"), confirmation.rows);
  document
    .querySelector("#one-click-warnings")
    .replaceChildren(
      ...confirmation.warnings.map((text) =>
        Object.assign(document.createElement("p"), { className: "hint", textContent: text }),
      ),
    );
  document.querySelector("#one-click-scope").textContent = confirmation.scope;
  confirmOneClick.textContent = confirmation.confirm;
}
// Shows the chosen value at once and stores it. Success waits for the background's state (watchAiState) to settle the
// step; a failure returns to what the background last reported, unless the user has chosen again meanwhile.
async function saveOneClick(step, record) {
  setOneClickStep(step);
  oneClickWritten = false;
  try {
    if (record) await chrome.storage.local.set({ [ONE_CLICK]: record });
    else await chrome.storage.local.remove(ONE_CLICK);
    if (oneClickStep === step) oneClickWritten = true;
  } catch {
    setAiStatus("error", "Couldn’t save your one-click preference. Try again, or reload this page.");
    if (oneClickStep === step) setOneClickStep(settleOneClick("off", aiState));
  }
}
oneClick.addEventListener("change", () => {
  if (oneClick.checked) {
    setOneClickStep("confirming");
    confirmOneClick.focus();
    return;
  }
  void saveOneClick("saving-off", null);
});
cancelOneClick.addEventListener("click", () => {
  setOneClickStep("off");
  oneClick.focus();
});
confirmOneClick.addEventListener("click", () => {
  if (oneClickStep !== "confirming") return;
  void saveOneClick("saving-on", oneClickRecord(aiState));
  oneClick.focus();
});
paintOneClick();

// The Ollama steps carry this extension's own origin; Copy takes the line that holds it.
const EXTENSION_ORIGIN = chrome.runtime.getURL("").replace(/\/$/u, "");
const ollamaSteps = ollamaSetupSteps(EXTENSION_ORIGIN);
const ollamaLines = (platform) => (platform === "linux" ? ollamaSteps.linux : ollamaSteps[platform].split("\n"));
function showOllamaSteps() {
  ollamaCommand.textContent = ollamaLines(ollamaPlatform.value).join("\n");
  copyStatus.textContent = "";
}
ollamaPlatform.value = /Windows/u.test(navigator.userAgent)
  ? "windows"
  : /Linux/u.test(navigator.userAgent)
    ? "linux"
    : "mac";
ollamaPlatform.addEventListener("change", showOllamaSteps);
showOllamaSteps();
copyCommand.addEventListener("click", async () => {
  const line = ollamaLines(ollamaPlatform.value).find((text) => text.includes(EXTENSION_ORIGIN));
  try {
    await navigator.clipboard.writeText(line);
    copyStatus.textContent = "Copied.";
  } catch {
    copyStatus.textContent = "Could not copy. Select the text and copy it yourself.";
  }
});

startFeedbackNotes();

startSenderHistory();

// Name the keyboard shortcut the user actually has (chrome.commands.getAll needs no permission).
chrome.commands
  ?.getAll?.()
  .then((commands) => {
    const shortcut = commands.find(({ name }) => name === "check-message")?.shortcut;
    if (shortcut) {
      document.querySelector("#shortcut-hint").textContent =
        `The keyboard shortcut ${shortcut} checks the focused expanded message or the message in view.`;
    }
  })
  .catch(() => {});
