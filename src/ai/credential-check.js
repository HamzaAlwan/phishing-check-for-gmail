import { canSendKey, checkAddress, isValidModelName } from "./address.js";
import { readBoundedJson } from "./bounded-read.js";

// A free check of a saved AI credential: one authenticated, read-only request to the provider that starts nothing and
// costs nothing. Only the HTTP status counts; the reply body is never read.
//
// | Provider   | Request                                     | Documentation                                            |
// | ---------- | ------------------------------------------- | -------------------------------------------------------- |
// | openrouter | GET https://openrouter.ai/api/v1/key        | https://openrouter.ai/docs/api/reference/limits          |
// | openai     | GET https://api.openai.com/v1/models        | https://developers.openai.com/api/reference/resources/models/methods/list |
// | anthropic  | GET https://api.anthropic.com/v1/models     | https://platform.claude.com/docs/en/api/models/list      |
//
// Every provider is called on the host permission the connection already holds. Settings asks for the check each time it is opened or
// reloaded with a saved connection, and after a credential is saved there; nothing else asks, and nothing is stored.
//
// | Outcome                                 | Result   | Why                                                       |
// | --------------------------------------- | -------- | --------------------------------------------------------- |
// | 2xx                                     | accepted | the provider identified the credential                    |
// | 401                                     | rejected | each provider documents 401 as a missing or invalid key   |
// | 403                                     | unknown  | documented as missing permissions (a restricted OpenAI    |
// |                                         |          | key), not as a bad credential                             |
// | 429, 5xx, any other status              | unknown  | the provider did not say whether the credential is good   |
// | network error, redirect, 8 s timeout    | unknown  | no answer                                                 |
//
// `unknown` is never a failure of the credential.
export const CHECK_RESULTS = ["accepted", "rejected", "unknown"];
export const CHECK_TIMEOUT_MS = 8000;

export const credentialChecks = {
  openrouter: { url: "https://openrouter.ai/api/v1/key", rejected: [401] },
  openai: { url: "https://api.openai.com/v1/models", rejected: [401] },
  anthropic: {
    url: "https://api.anthropic.com/v1/models",
    rejected: [401],
    headers: (token) => ({
      "x-api-key": token,
      "anthropic-version": "2026-10-21",
      "anthropic-dangerous-direct-browser-access": "true",
    }),
  },
};
const bearer = (token) => ({ Authorization: "Bearer " + token });

// The sentence for a credential the provider does not accept, shared by a failed review and a failed check.
export function credentialNotAccepted(credential) {
  return `Your ${credential} was not accepted. It may have expired or been revoked. Create a new one and save it in Settings.`;
}

// The result of an HTTP status (`status` is not a number after a network error, a redirect or a timeout).
export function checkResultOf(providerId, status) {
  const check = Object.hasOwn(credentialChecks, providerId) ? credentialChecks[providerId] : null;
  if (!check || !Number.isInteger(status)) return "unknown";
  if (status >= 200 && status <= 299) return "accepted";
  return check.rejected.includes(status) ? "rejected" : "unknown";
}

// Asks the provider whether it accepts `token`. Sends only the credential: no cookies, no referrer, no body. The reply's
// body is cancelled unread. Never throws.
export async function checkCredential(providerId, token, { fetcher = fetch, timeoutMs = CHECK_TIMEOUT_MS } = {}) {
  const check = Object.hasOwn(credentialChecks, providerId) ? credentialChecks[providerId] : null;
  if (!check) return "unknown";
  let response;
  try {
    response = await fetcher(check.url, {
      method: "GET",
      headers: (check.headers ?? bearer)(token),
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      referrer: "",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return "unknown";
  }
  discardBody(response);
  return checkResultOf(providerId, response?.status);
}

function discardBody(response) {
  try {
    const cancelled = response?.body?.cancel();
    if (typeof cancelled?.catch === "function") cancelled.catch(() => {});
  } catch {
    // A body that cannot be cancelled is left to the garbage collector, still unread.
  }
}

// The Settings "Check" for a server the user named: one read-only GET of `<address>/models`.
//
// | Outcome                                          | Result      |
// | ------------------------------------------------ | ----------- |
// | 2xx with at least one usable model id            | connected   |
// | 2xx with none, no list, or a body over the limit | no-models   |
// | 401                                              | rejected    |
// | 403                                              | refused     |
// | TypeError (nothing answered, redirect), or the 8 s | unreachable |
// | limit passing before the headers or the body end |             |
// | any other status, address not valid              | unknown     |
export const SERVER_CHECK_RESULTS = ["connected", "no-models", "rejected", "refused", "unreachable", "unknown"];
export const MAX_LISTED_MODELS = 500;
export const MAX_MODEL_LIST_BYTES = 256 * 1024;
export const SERVER_CHECK_COPY = {
  connected: (count) => "Connected. " + count + (count === 1 ? " model found." : " models found."),
  noModels: "Connected, but the server lists no models. Type a model name.",
  rejected: "The server did not accept the key.",
  refused: "The server refused the extension.",
  unreachable: (address) => "Nothing answered at " + address + ". Start your model app, then select Check again.",
  // The spec's table has no row for this result: the server answered with a status or body the extension cannot use.
  unknown: "The server gave an answer the extension could not use. Check the address, then select Check again.",
  // Settings states, not results of the request itself.
  checking: "Asking the server for its models…",
  notAllowed: "Chrome did not give the extension access to this server. Select Find models again and allow it.",
};

const MODELS_PATH = "/models";
const STATUS_REJECTED = 401;
const STATUS_REFUSED = 403;
const NO_MODELS = { result: "no-models", models: [] };

// Never throws. The address is re-derived here, so a caller cannot make the key travel somewhere the transport rule
// forbids; an invalid address or a transport that does not match is not fetched.
export async function checkServer(
  { providerId, address, token, transport },
  { fetcher = fetch, timeoutMs = CHECK_TIMEOUT_MS } = {},
) {
  const checked = checkAddress(providerId, address);
  if (!checked.ok || checked.transport !== transport) return { result: "unknown", models: [] };
  const headers = {};
  // No key-format check here: the key was validated with isValidServerKey before it was saved (connectAi).
  if (token && canSendKey(transport)) headers.Authorization = "Bearer " + token;
  const signal = AbortSignal.timeout(timeoutMs);
  let response;
  try {
    response = await fetcher(checked.base + MODELS_PATH, {
      method: "GET",
      headers,
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      referrer: "",
      referrerPolicy: "no-referrer",
      signal,
    });
  } catch (error) {
    const isNoAnswer = signal.aborted || error instanceof TypeError;
    return { result: isNoAnswer ? "unreachable" : "unknown", models: [] };
  }
  return serverOutcome(response, signal);
}

async function serverOutcome(response, signal) {
  if (response.status === STATUS_REJECTED) return discarded(response, { result: "rejected", models: [] });
  if (response.status === STATUS_REFUSED) return discarded(response, { result: "refused", models: [] });
  if (response.status < 200 || response.status > 299) return discarded(response, { result: "unknown", models: [] });
  const models = await listedModels(response);
  if (signal.aborted) return { result: "unreachable", models: [] };
  return models.length > 0 ? { result: "connected", models } : NO_MODELS;
}

function discarded(response, outcome) {
  discardBody(response);
  return outcome;
}

async function listedModels(response) {
  let data;
  try {
    data = await readBoundedJson(response, MAX_MODEL_LIST_BYTES);
  } catch {
    return [];
  }
  if (!Array.isArray(data?.data)) return [];
  const names = new Set();
  for (const entry of data.data) {
    if (names.size >= MAX_LISTED_MODELS) break;
    if (isValidModelName(entry?.id)) names.add(entry.id);
  }
  return [...names];
}
