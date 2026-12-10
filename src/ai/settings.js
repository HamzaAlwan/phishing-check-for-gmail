import { getModel, getProvider, isAddressRoute, providerPermission, validCredential } from "./providers.js";
import { ADDRESS_COPY, canSendKey, checkAddress, isValidServerKey, permissionFor } from "./address.js";
import { AI_CHECK_CREDENTIAL, AI_CHECK_SERVER, AI_CONNECT, AI_DISCONNECT, AI_SET_MODEL, AI_STATE } from "./messages.js";
import { deliver, READ_RETRY_DELAYS } from "../settings.js";

export const AI_CONNECTION = "aiConnection";
export const AI_REMEMBERED_CONNECTION = "rememberedAiConnection";
// Whether "Include full visible email context" starts checked. Missing means on.
export const EMAIL_BY_DEFAULT = "aiIncludeEmailByDefault";
export const VERIFIED_AI_CONNECTION = "verifiedAiConnection";
// "Send to the AI in one click": { provider } for a cloud route, { provider, origin } for an address route, when the user
// confirmed it for that connection. Local, never synced.
export const ONE_CLICK = "aiOneClick";
// Left by earlier versions: the removed "Offer a local excerpt preview" choice and its older sending flag.
export const RETIRED_AI_KEYS = ["aiExcerptPreview", "aiExcerptSend"];

export function forgetRetiredAiChoices(storage = chrome.storage.local) {
  return storage.remove(RETIRED_AI_KEYS);
}

// What a connection request will ask Chrome for and send to the worker, after the checks that need no network. An
// address route is checked before anything is asked or sent; its key may be empty.
function connectTarget({ providerId, token, address }) {
  const provider = getProvider(providerId);
  if (!isAddressRoute(providerId)) {
    if (!validCredential(token)) throw new Error("Enter a valid " + provider.credential + ".");
    return { permission: providerPermission(provider), address: undefined };
  }
  const checked = checkAddress(providerId, address);
  if (!checked.ok) throw new Error(checked.error);
  if (token && !isValidServerKey(token)) throw new Error("Enter a valid " + provider.credential + ".");
  if (token && !canSendKey(checked.transport)) throw new Error(ADDRESS_COPY.keyOverHttp);
  return { permission: permissionFor(checked.base), address: checked.base };
}

export async function connectAi({ providerId, modelId, token = "", remember = false, address }) {
  const provider = getProvider(providerId);
  if (!provider || !getModel(providerId, modelId)) throw new Error("Choose an AI provider and model.");
  const target = connectTarget({ providerId, token, address });
  const { permission } = target;
  const alreadyGranted = await chrome.permissions.contains(permission);
  if (!(await chrome.permissions.request(permission)))
    throw new Error("Allow access to " + provider.name + " to connect.");
  const saved = await chrome.runtime
    .sendMessage({ type: AI_CONNECT, providerId, modelId, token, remember, address: target.address })
    .catch(() => false);
  if (!saved) {
    // Only withdraw access this attempt added. Another connection may still depend on it.
    if (!alreadyGranted) await chrome.permissions.remove(permission).catch(() => {});
    throw new Error("The credential could not be saved securely.");
  }
}

export async function saveAiConnectionPreferences(connectionId, modelId, remember) {
  if (!(await chrome.runtime.sendMessage({ type: AI_SET_MODEL, connectionId, modelId, remember }))) {
    throw new Error("The AI connection changed. Check the current provider and try again.");
  }
}

// Asks the worker to check the saved credential with its provider. Resolves to { result, connectionId } or null; never
// rejects.
export function checkAiCredential() {
  return chrome.runtime
    .sendMessage({ type: AI_CHECK_CREDENTIAL })
    .then((reply) => reply ?? null)
    .catch(() => null);
}

// Asks the worker to check the saved server connection. Resolves to { result, models } or null; never rejects.
export function checkSavedServer() {
  return chrome.runtime
    .sendMessage({ type: AI_CHECK_SERVER })
    .then((reply) => reply ?? null)
    .catch(() => null);
}

export async function disconnectAi() {
  if (!(await chrome.runtime.sendMessage({ type: AI_DISCONNECT })))
    throw new Error("Could not disconnect the AI provider.");
}

export function watchAiState(listener, onError) {
  let updateNumber = 0;
  // A failed read is reported and tried again after each of READ_RETRY_DELAYS in turn, so a passing error does not
  // leave the page on "unavailable" until the next storage or permission change. A newer read drops older retries.
  function update(attempt = 0) {
    const expected = ++updateNumber;
    // The listener runs outside the read's error path: a listener that throws is not a failed read (deliver).
    chrome.runtime
      .sendMessage({ type: AI_STATE })
      .then((state) => {
        if (!state) throw new Error("AI settings unavailable");
        return state;
      })
      .then(
        (state) => {
          if (expected === updateNumber) deliver(listener, state);
        },
        () => {
          if (expected !== updateNumber) return;
          onError?.();
          if (attempt < READ_RETRY_DELAYS.length)
            setTimeout(() => {
              if (expected === updateNumber) update(attempt + 1);
            }, READ_RETRY_DELAYS[attempt]);
        },
      );
  }
  chrome.storage.onChanged.addListener((changes) => {
    if (
      changes[AI_CONNECTION] ||
      changes[AI_REMEMBERED_CONNECTION] ||
      changes[EMAIL_BY_DEFAULT] ||
      changes[ONE_CLICK] ||
      changes[VERIFIED_AI_CONNECTION]
    )
      update();
  });
  chrome.permissions.onAdded.addListener(() => update());
  chrome.permissions.onRemoved.addListener(() => update());
  update();
}
