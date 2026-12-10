import {
  ADDRESS_COPY,
  canSendKey,
  checkAddress,
  DEFAULT_LOCAL_ADDRESS,
  isValidModelName,
  isValidServerKey,
  LOCAL_ROUTE,
} from "../ai/address.js";
import { credentialNotAccepted, SERVER_CHECK_COPY } from "../ai/credential-check.js";
import { ROUTE_COPY, routeFacts } from "../ai/route-copy.js";

export const PREFERENCE_COPY = {
  saved: "Settings saved.",
  saveFailed: "Could not save settings. Try again.",
  loadFailed: "Could not load settings. Reload this page to try again.",
};

export const TRUST_RESET = "Your trusted list can’t be read on this device. Saving a new list will replace it.";
export const TRUST_UNAVAILABLE = "Trusted senders could not be read right now. Reload this page to try again.";

// A read whose trusted list could not be loaded (`trustedUnavailable`) keeps the list delivered before it, so a brief
// key-store error does not make trusted senders show warnings. The first result, and any normal one, pass as they are.
export function settleSettings(previous, incoming) {
  if (!incoming?.trustedUnavailable || !previous || previous.trustedUnavailable) return incoming;
  const { trustedUnavailable: _unavailable, ...settings } = incoming;
  return { ...settings, allowlist: previous.allowlist };
}

// Combine an external change to the saved list with the user's unsaved textarea lines.
export function mergeExternal(lines, lastSaved, current, normalize = (line) => line.trim()) {
  const saved = new Set(lastSaved);
  const now = new Set(current);
  const kept = lines.filter((line) => {
    const entry = normalize(line);
    return !(entry && saved.has(entry) && !now.has(entry));
  });
  const present = new Set(kept.map(normalize));
  return [...kept, ...current.filter((entry) => !saved.has(entry) && !present.has(entry))];
}

export function reviewAllowlist(text, normalize) {
  const entries = [];
  for (const [index, line] of text.split(/\r?\n/u).entries()) {
    if (!line.trim()) continue;
    const entry = normalize(line);
    if (!entry)
      return { ok: false, focus: true, message: "Enter a valid address or domain on line " + (index + 1) + "." };
    entries.push(entry);
  }
  const unique = [...new Set(entries)];
  if (new TextEncoder().encode(JSON.stringify(unique)).length > 7500) {
    return { ok: false, focus: false, message: "The list is too large to save. Remove some entries and try again." };
  }
  return { ok: true, entries: unique };
}

// The trusted senders form is one phase. `dirty` is whether the field differs from the last saved list, `reset` whether
// the stored list was unreadable and replaced (its notice stays until a save), `problem` the invalid-entry message.
//
// | Phase       | Fields   | Status (kind)                 | Notice            | Leaves by                                  |
// |-------------|----------|-------------------------------|-------------------|--------------------------------------------|
// | loading     | disabled | none                          | none              | the list arrives: editing or unavailable   |
// | unavailable | disabled | none                          | TRUST_UNAVAILABLE | a readable list arrives: editing           |
// | editing     | enabled  | none                          | reset notice      | Save: invalid or saving                    |
// | invalid     | enabled  | problem (error), field marked | reset notice      | typing: editing; Save                      |
// | saving      | disabled | none                          | reset notice      | saved, failed, or unavailable              |
// | saved       | enabled  | Settings saved. (success)     | reset notice      | typing or a preference save: editing; Save |
// | failed      | enabled  | Could not save… (error)       | reset notice      | Save                                       |
//
// The "Unsaved changes" hint shows whenever the field is dirty; a dirty field never shows "Settings saved.". A list that
// could not be read is never overwritten: its fields stay disabled, and the caller keeps the text and the last saved list.
export const TRUSTED_PHASES = ["loading", "unavailable", "editing", "invalid", "saving", "saved", "failed"];

export function presentTrusted(phase, { dirty = false, reset = false, problem = "" } = {}) {
  if (!TRUSTED_PHASES.includes(phase)) throw new Error("Unknown trusted form phase: " + phase);
  const [status, kind] =
    phase === "invalid"
      ? [problem, "error"]
      : phase === "failed"
        ? [PREFERENCE_COPY.saveFailed, "error"]
        : phase === "saved" && !dirty
          ? [PREFERENCE_COPY.saved, "success"]
          : ["", ""];
  return {
    fieldsDisabled: phase === "loading" || phase === "unavailable" || phase === "saving",
    status,
    kind,
    invalid: phase === "invalid",
    dirtyHint: dirty,
    notice: phase === "loading" ? "" : phase === "unavailable" ? TRUST_UNAVAILABLE : reset ? TRUST_RESET : "",
  };
}

// The preferences autosave phase. Each field saves on its own; `pending` is how many saves are still running.
//
// | Phase       | Fields   | Message                                    | Leaves by                                            |
// |-------------|----------|--------------------------------------------|------------------------------------------------------|
// | loading     | disabled | none                                       | settings read: ready; read failed: load-failed       |
// | load-failed | disabled | Could not load settings. Reload this page… | never (reload the page)                              |
// | ready       | enabled  | none, or the error of a failed save        | a change: saving                                     |
// | saving      | enabled  | none                                       | the last pending save: saved, or ready + error       |
// | saved       | enabled  | Settings saved., only when nothing pending | a change: saving; about 3 s or a trusted save: ready |
export const PREFERENCE_PHASES = ["loading", "load-failed", "ready", "saving", "saved"];

export function presentPreferences({
  name,
  message = "",
  pending = 0,
  mode,
  autoHeaders,
  suspicious,
  likely,
  example,
}) {
  if (!PREFERENCE_PHASES.includes(name)) throw new Error("Unknown preferences phase: " + name);
  return {
    fieldsDisabled: name === "loading" || name === "load-failed",
    message:
      name === "load-failed"
        ? PREFERENCE_COPY.loadFailed
        : name === "saved"
          ? pending > 0
            ? ""
            : PREFERENCE_COPY.saved
          : message,
    autoHeadersDisabled: mode !== "automatic",
    // The targeted choice narrows automatic header checks, so it waits until they are on.
    targetedDisabled: mode !== "automatic" || autoHeaders !== true,
    thresholds: "Suspicious starts at " + suspicious + ". Likely phishing starts at " + likely + ".",
    example: example ?? "",
  };
}

export function aiConnectionLabel({ failed, available, connected, remembered }) {
  if (failed) return "Connection settings unavailable";
  if (!available) return "Checking connection…";
  if (!connected) return "AI is off";
  return remembered ? "Remembered on this device" : "Saved for this session";
}

// Whether Settings can read the AI state from the background (`link`), and what the connection line and the form show.
//
// | Link      | Connection line                                  | Form     | data-state         | Leaves by                  |
// |-----------|--------------------------------------------------|----------|--------------------|----------------------------|
// | checking  | Checking connection…                             | disabled | checking           | a state arrives, or fails  |
// | available | AI is off, Saved for this session or Remembered… | enabled  | off or connected   | a later read fails         |
// | failed    | Connection settings unavailable                  | disabled | failed             | a later state arrives      |
export const AI_LINKS = ["checking", "available", "failed"];

export function presentAiLink(link, { connected = false, remembered = false } = {}) {
  if (!AI_LINKS.includes(link)) throw new Error("Unknown AI link: " + link);
  const available = link === "available";
  return {
    label: aiConnectionLabel({ failed: link === "failed", available, connected, remembered }),
    available,
    state: available ? (connected ? "connected" : "off") : link,
  };
}

export function presentAiUpdate(phase) {
  if (phase.name === "saving")
    return { kind: "loading", message: "Updating AI settings…", busy: true, fieldsDisabled: true };
  if (phase.name === "saved") return { kind: "success", message: phase.message, busy: false, fieldsDisabled: false };
  if (phase.name === "failed") return { kind: "error", message: phase.message, busy: false, fieldsDisabled: false };
  return { kind: "", message: "", busy: false, fieldsDisabled: false };
}

// "Send to the AI in one click" is one step. While a choice saves, the box shows the chosen value, so focus never lands
// on a box that still shows the old one.
//
// | Step        | Checked | Disabled | Confirmation | Reason shown | Leaves by                                       |
// |-------------|---------|----------|--------------|--------------|-------------------------------------------------|
// | unavailable | no      | yes      | hidden       | yes          | a connection arrives                            |
// | off         | no      | no       | hidden       | no           | tick: confirming                                |
// | confirming  | no      | no       | shown        | no           | Cancel: off; Confirm: saving-on                 |
// | saving-on   | yes     | no       | hidden       | no           | the background reports on, or the write fails   |
// | saving-off  | no      | no       | hidden       | no           | the background reports off, or the write fails  |
// | on          | yes     | no       | hidden       | no           | untick: saving-off                              |
//
// Losing the connection moves any step to unavailable.
export const ONE_CLICK_STEPS = ["unavailable", "off", "confirming", "saving-on", "saving-off", "on"];

export function presentOneClick(step) {
  if (!ONE_CLICK_STEPS.includes(step)) throw new Error("Unknown one-click step: " + step);
  return {
    checked: step === "saving-on" || step === "on",
    disabled: step === "unavailable",
    confirmationShown: step === "confirming",
    reasonShown: step === "unavailable",
  };
}

// The step after the background's state arrives (`state` is the AI state, or undefined before the first one). A step
// waiting for its own write keeps the chosen value until the background agrees; a failed write passes "off" to take
// the background's value as it is.
export function settleOneClick(step, state) {
  if (!state?.connectionId) return "unavailable";
  const on = state.oneClick === true;
  if (step === "confirming" && !on) return "confirming";
  if (step === "saving-on" && !on) return "saving-on";
  if (step === "saving-off" && on) return "saving-off";
  return on ? "on" : "off";
}

// The check of the saved credential (src/ai/credential-check.js), shown in the AI status line. `credential` is the
// provider's own wording ("OpenRouter API key"), which starts with the provider's name, so it reads correctly mid-sentence
// as it is.
//
// | Step     | Status line                                                         | Tone    | Leaves by                         |
// |----------|---------------------------------------------------------------------|---------|-----------------------------------|
// | none     | left to the other writers                                           | –       | Settings opens or reloads with a  |
// |          |                                                                     |         | saved connection, or a credential |
// |          |                                                                     |         | is saved there: checking          |
// | checking | Checking the {credential}…                                          | loading | the reply: its result; no usable  |
// |          |                                                                     |         | reply: unknown                    |
// | accepted | {Provider} accepted the {credential}.                               | success | a new save: checking              |
// | rejected | Your {credential} was not accepted. It may have expired… Settings.  | error   | a new save: checking              |
// | unknown  | Couldn’t check the {credential} right now. It may still work.       | neutral | a new save: checking; a reload    |
// |          | Reload this page to check again.                                    |         |                                   |
//
// A result belongs to one connection revision; once the connection changes, the step goes back to none.
export const CHECK_STEPS = ["none", "checking", "accepted", "rejected", "unknown"];

export function presentCredentialCheck(step, { providerName = "", credential = "" } = {}) {
  if (!CHECK_STEPS.includes(step)) throw new Error("Unknown credential check step: " + step);
  const [message, kind] = {
    none: ["", ""],
    checking: [`Checking the ${credential}…`, "loading"],
    accepted: [`${providerName} accepted the ${credential}.`, "success"],
    rejected: [credentialNotAccepted(credential), "error"],
    unknown: [`Couldn’t check the ${credential} right now. It may still work. Reload this page to check again.`, ""],
  }[step];
  return { message, kind, credentialRejected: step === "rejected" };
}

// An address route's saved key belongs to its server, so an empty key keeps the connection only for the same address
// too. Cloud routes pass no address, and two missing addresses are equal.
export function aiSubmitAction({
  token,
  connectionId,
  activeProvider,
  selectedProvider,
  activeAddress,
  selectedAddress,
}) {
  const isSameServer = activeAddress === selectedAddress;
  if (!token.trim() && connectionId && activeProvider === selectedProvider && isSameServer) return "model";
  return "connect";
}

// The success text of "Disconnect and forget": the connected provider, or a leftover's own provider
// (`leftoverProvider` from aiStateFrom), or, when a leftover's provider is unknown, a text that names none.
// `getProvider` comes from src/ai/providers.js; it is passed in so the pages that import this file without the AI
// settings do not bundle the provider catalog.
export function disconnectedText(aiState, getProvider) {
  const id = aiState?.connectionId
    ? aiState.provider
    : aiState?.leftover
      ? aiState.leftoverProvider
      : aiState?.provider;
  const provider = getProvider(id);
  if (!provider) return "Disconnected and token forgotten.";
  return `${provider.name} disconnected and key forgotten.`;
}

// The check of the server an address route names (src/ai/credential-check.js checkServer), shown under the address.
// `none` is before any check; `checking` while one runs; `not-allowed` when Chrome did not grant the site; the rest are
// the results of checkServer.
//
// | Step        | Status line                          | Tone    | Ollama steps |
// |-------------|--------------------------------------|---------|--------------|
// | none        | none                                 | –       | closed       |
// | checking    | Asking the server for its models…    | loading | closed       |
// | not-allowed | Chrome did not give… access          | error   | closed       |
// | connected   | Connected. N models found.           | success | closed       |
// | no-models   | Connected, but the server lists none | neutral | closed       |
// | rejected    | The server did not accept the key.   | error   | closed       |
// | refused     | The server refused the extension.    | error   | open         |
// | unreachable | Nothing answered at <address>…       | error   | closed       |
// | unknown     | The server gave an answer… not use   | neutral | closed       |
export const SERVER_STEPS = [
  "none",
  "checking",
  "not-allowed",
  "connected",
  "no-models",
  "rejected",
  "refused",
  "unreachable",
  "unknown",
];

export function presentServerCheck(step, { address = "", count = 0 } = {}) {
  if (!SERVER_STEPS.includes(step)) throw new Error("Unknown server check step: " + step);
  const [message, kind] = {
    none: ["", ""],
    checking: [SERVER_CHECK_COPY.checking, "loading"],
    "not-allowed": [SERVER_CHECK_COPY.notAllowed, "error"],
    connected: [SERVER_CHECK_COPY.connected(count), "success"],
    "no-models": [SERVER_CHECK_COPY.noModels, ""],
    rejected: [SERVER_CHECK_COPY.rejected, "error"],
    refused: [SERVER_CHECK_COPY.refused, "error"],
    unreachable: [SERVER_CHECK_COPY.unreachable(address), "error"],
    unknown: [SERVER_CHECK_COPY.unknown, ""],
  }[step];
  return {
    message,
    kind,
    isOllamaSetupOpen: step === "refused",
  };
}

// What Settings does for the Ollama steps: the commands carry this extension's own origin, so only this extension is
// allowed, never every extension (`chrome-extension://*`). `extensionOrigin` is `chrome-extension://<id>`.
export const OLLAMA_REPEAT_ON_MAC = "Repeat this after you restart your Mac.";
// On Windows, Ollama reads the variable only when it is started fresh from the Start menu (Ollama's Windows docs). On
// Linux, systemd reads Environment= only under a [Service] heading, so both lines are one step, copied together.
export function ollamaSetupSteps(extensionOrigin) {
  return {
    mac: [
      `launchctl setenv OLLAMA_ORIGINS "${extensionOrigin}"`,
      "Then quit and reopen Ollama.",
      OLLAMA_REPEAT_ON_MAC,
    ].join("\n"),
    windows: [
      `setx OLLAMA_ORIGINS "${extensionOrigin}"`,
      "Then quit Ollama from the taskbar and start it again from the Start menu.",
    ].join("\n"),
    linux: [
      "sudo systemctl edit ollama.service",
      `[Service]\nEnvironment="OLLAMA_ORIGINS=${extensionOrigin}"`,
      "sudo systemctl daemon-reload && sudo systemctl restart ollama",
    ],
  };
}

const ADDRESS_KEY_HINT =
  "Leave this empty if your server needs no key. A saved key is encrypted in Chrome and sent only over https or to this computer.";
const KEY_INVALID = "Enter a valid key: letters, digits and symbols, with no spaces.";

// What the key field says about itself on an address route: nothing, or why the typed key is refused.
function keyProblemOf(token, checked) {
  if (!token) return "";
  if (!isValidServerKey(token)) return KEY_INVALID;
  return checked.ok && !canSendKey(checked.transport) ? ADDRESS_COPY.keyOverHttp : "";
}

// The route line needs a usable model and address; before that the route is just its name.
function addressRouteLine({ provider, checked, facts, modelId }) {
  return checked.ok && isValidModelName(modelId) ? facts.route : provider.name;
}

// The label of the Connect button for an address server: what pressing it changes.
function addressConnectLabel({ isSameServer, isTyped, isModelChanged, providerName }) {
  if (!isSameServer) return "Connect " + providerName;
  if (isTyped) return "Replace key";
  return isModelChanged ? "Save model" : "Save storage preference";
}

const KEY_AGAIN = "Enter the key again for this server.";
const KEY_NOT_ACCEPTED = "Key not accepted";

// The line under the key field. A saved key belongs to one server: on an address route it counts only while the
// typed address has the saved origin; for another origin the key is not sent, so the user is told to enter it again.
// `typedOrigin` is the origin of the typed address, or undefined while the address is not valid.
export function presentKeyStatus({ active, selectedProviderId, isAddressRoute, typedOrigin, isRejected = false }) {
  const hidden = { hidden: true, text: "", isConnected: false, isSaved: false };
  if (!active || active.provider !== selectedProviderId) return hidden;
  if (isAddressRoute && active.hasKey !== true) return hidden;
  if (isAddressRoute && typedOrigin !== new URL(active.address).origin)
    return { hidden: false, text: KEY_AGAIN, isConnected: false, isSaved: false };
  if (isRejected) return { hidden: false, text: KEY_NOT_ACCEPTED, isConnected: false, isSaved: true };
  const where = active.remembered ? "saved on this device" : "saved for this session";
  return { hidden: false, text: `Key ${where}`, isConnected: true, isSaved: true };
}

function presentAddressForm(input) {
  const { provider, connected, active, selectedProviderId, selectedModelId, token, available, saving, remember } =
    input;
  const checked = checkAddress(selectedProviderId, input.address);
  const base = checked.ok ? checked.base : "";
  const facts = routeFacts(
    { provider: selectedProviderId, model: selectedModelId, address: base, transport: checked.transport },
    { isInGmail: false },
  );
  const isSameServer = connected && active?.provider === selectedProviderId && active.address === base;
  const modelChanged = isSameServer && active.model !== selectedModelId;
  const storageChanged = isSameServer && Boolean(active.remembered) !== remember;
  const isTyped = token.trim().length > 0;
  const keyProblem = keyProblemOf(token, checked);
  const check = presentServerCheck(input.serverCheck, { address: base, count: input.models.length });
  const hasNoList = input.models.length === 0;
  return {
    credential: provider.credential,
    route: addressRouteLine({ provider, checked, facts, modelId: selectedModelId }),
    privacy: facts.privacy,
    warnings: facts.warnings,
    qualityNote: ROUTE_COPY.qualityNote,
    activeHidden: !connected,
    activeText: connected ? `${active.label} with ${active.modelLabel} is active.` : "",
    disconnectHidden: !connected && !input.leftover,
    connectDisabled: Boolean(keyProblem) || (isSameServer && !modelChanged && !storageChanged && !isTyped),
    connectLabel: addressConnectLabel({
      isSameServer,
      isTyped,
      isModelChanged: modelChanged,
      providerName: provider.name,
    }),
    fieldsDisabled: !available || saving,
    connected: String(connected),
    showAddress: true,
    addressProblem: input.address.trim() && !checked.ok ? checked.error : "",
    canCheckServer: checked.ok,
    checkLabel: input.serverCheck === "none" || input.serverCheck === "checking" ? "Find models" : "Check again",
    keyLabel: "Key (optional)",
    keyHint: ADDRESS_KEY_HINT,
    keyProblem,
    tokenRequired: false,
    showKeyLink: false,
    models: input.models,
    showModelName: hasNoList,
    serverMessage: check.message,
    serverKind: check.kind,
    showOllamaSetup: selectedProviderId === LOCAL_ROUTE,
    isOllamaSetupOpen: check.isOllamaSetupOpen,
  };
}

// The address a route starts with: Local model has Ollama's, Own server has none.
export function defaultAddress(providerId) {
  return providerId === LOCAL_ROUTE ? DEFAULT_LOCAL_ADDRESS : "";
}

export function presentAiForm({
  provider,
  connected,
  active,
  selectedProviderId,
  selectedModelId,
  token,
  available,
  saving,
  remember = false,
  // A stored entry or provider permission with no usable connection: Disconnect stays offered to remove it.
  leftover = false,
  // The address routes (`local`, `own`) add the address, the server check and the model list the server gave.
  isAddressRoute = false,
  address = "",
  serverCheck = "none",
  models = [],
}) {
  if (isAddressRoute) {
    return presentAddressForm({
      provider,
      connected,
      active,
      selectedProviderId,
      selectedModelId,
      token,
      available,
      saving,
      remember,
      leftover,
      address,
      serverCheck,
      models,
    });
  }
  const sameProvider = connected && active?.provider === selectedProviderId;
  const modelChanged = sameProvider && active.model !== selectedModelId;
  const storageChanged = sameProvider && Boolean(active.remembered) !== remember;
  const typed = token.trim().length > 0;
  const saveLabel = storageChanged
    ? modelChanged
      ? "Save changes"
      : "Save storage preference"
    : modelChanged
      ? "Save model"
      : "Replace credential";
  return {
    credential: provider.credential,
    keyPage: provider.keyPage,
    route: provider.route,
    privacy: provider.privacy + " Usage may be billed to your account.",
    activeHidden: !connected,
    activeText: connected ? `${active.label} with ${active.modelLabel} is active.` : "",
    tokenRequired: !sameProvider,
    disconnectHidden: !connected && !leftover,
    connectDisabled: sameProvider && !modelChanged && !storageChanged && !typed,
    connectLabel: sameProvider ? (typed ? "Replace credential" : saveLabel) : "Connect " + provider.name,
    fieldsDisabled: !available || saving,
    connected: String(connected),
  };
}
