import {
  CHECK_MESSAGE,
  FOCUS_GMAIL,
  GMAIL_AVAILABLE,
  OPEN_AI_SETTINGS,
  OPEN_HEADER_IMPORT,
  openHeaderImport,
} from "./browser.js";
import { requestOpinion } from "./ai/opinion.js";
import {
  CLOUD_PROVIDER_IDS,
  getModel,
  getProvider,
  isAddressRoute,
  providerPermission,
  providers,
} from "./ai/providers.js";
import { checkAddress } from "./ai/address.js";
import {
  aiStateFrom,
  checkConnectRequest,
  connectionFrom,
  connectionPermission,
  forgetPermissions,
  hasUsableShape,
  heldAddressOrigins,
  gmailAiState,
  keepsKey,
  keyPurpose,
  leftoverProviderOf,
  readKey,
  stalePermissions,
} from "./ai/connection.js";
import { checkCredential, checkServer } from "./ai/credential-check.js";
import {
  AI_AVAILABILITY,
  AI_CANCEL,
  AI_CHECK_CREDENTIAL,
  AI_CHECK_SERVER,
  AI_CONNECT,
  AI_DISCONNECT,
  AI_REVIEW,
  AI_SET_MODEL,
  AI_STATE,
} from "./ai/messages.js";
import {
  AI_CONNECTION,
  AI_REMEMBERED_CONNECTION,
  EMAIL_BY_DEFAULT,
  ONE_CLICK,
  VERIFIED_AI_CONNECTION,
  forgetRetiredAiChoices,
} from "./ai/settings.js";
import { ONE_CLICK_COPY, keepOneClick, oneClickActive } from "./session/one-click.js";
import { validatePayload } from "./ai/payload.js";
import { seal, unseal } from "./privacy/vault.js";
import {
  addTrustedSender,
  readPrivateSettings,
  removeTrustedSender,
  savePreferences,
  saveTrustedSenders,
} from "./privacy/preferences.js";
import { ADD_TRUSTED, READ_SETTINGS, REMOVE_TRUSTED, SAVE_PREFERENCES, SAVE_TRUSTED } from "./settings.js";
import { NO_BADGE, SET_BADGE, badgeAppearance } from "./session/badge.js";
import { GMAIL_PING, GMAIL_PRESENCE, createTabRegistry, pruneDecision } from "./session/tabs.js";
import { REVIEW_COPY, reviewGate } from "./session/review.js";
import { createReviewSlots } from "./session/review-slots.js";
import { NOTES_CLEAR, NOTES_KEY, NOTE_MISS, NOTE_UNDO, appendNote, noteRecord, removeNote } from "./session/notes.js";
import { RECORD_CONTACT, createContactWriter } from "./privacy/history.js";

chrome.runtime.onMessage.addListener((request, sender, respond) => {
  if (
    request?.type !== OPEN_HEADER_IMPORT ||
    sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    !sender.url?.startsWith("https://mail.google.com/mail/") ||
    !Number.isInteger(sender.tab?.id) ||
    !/^[a-f0-9-]{36}$/u.test(request.messageId)
  )
    return;
  openHeaderImport(sender.tab.id, request.messageId).then(
    () => respond(true),
    () => respond(false),
  );
  return true;
});

const reviews = createReviewSlots();
const gmailTabs = createTabRegistry(chrome.storage.session);
const PING_TIMEOUT = 750;
const extensionPages = new Set(["popup.html", "options.html"].map((path) => chrome.runtime.getURL(path)));
const disconnected = REVIEW_COPY.disconnected;
let previousCredentialChange = Promise.resolve();
let previousNotesChange = Promise.resolve();

function migrateLegacyPreferences() {
  void readPrivateSettings().catch(() => {});
}

chrome.runtime.onConnect.addListener((port) => {
  if (
    port.name !== GMAIL_PRESENCE ||
    port.sender?.id !== chrome.runtime.id ||
    !Number.isInteger(port.sender.tab?.id) ||
    port.sender.frameId !== 0 ||
    !port.sender.url?.startsWith("https://mail.google.com/mail/")
  )
    return;
  const tabId = port.sender.tab.id;
  void gmailTabs.add(tabId).catch(() => {});
  port.onDisconnect.addListener(() => {
    chrome.action.setBadgeText({ text: "", tabId }).catch(() => {});
    chrome.action.setTitle({ title: NO_BADGE.title, tabId }).catch(() => {});
  });
});
chrome.tabs.onRemoved.addListener((tabId) => {
  void gmailTabs.remove(tabId).catch(() => {});
});

async function pingGmail(tabId) {
  let timer;
  try {
    return await Promise.race([
      chrome.tabs.sendMessage(tabId, { type: GMAIL_PING }),
      new Promise((resolve) => {
        timer = setTimeout(resolve, PING_TIMEOUT, "timeout");
      }),
    ]);
  } catch {
    return "rejected";
  } finally {
    clearTimeout(timer);
  }
}

async function liveGmailTabs() {
  const ids = (await gmailTabs.list()).reverse();
  const keep = (await Promise.all(ids.map(pingGmail))).map((outcome) => pruneDecision(outcome) === "keep");
  await Promise.all(ids.filter((_, index) => !keep[index]).map((id) => gmailTabs.remove(id)));
  return ids.filter((_, index) => keep[index]);
}

chrome.commands.onCommand.addListener((command) => {
  if (command !== "check-message") return;
  chrome.tabs
    .query({ active: true, currentWindow: true })
    .then(([tab]) => {
      if (tab?.id !== undefined) chrome.tabs.sendMessage(tab.id, { type: CHECK_MESSAGE }).catch(() => {});
    })
    .catch(() => {});
});

chrome.runtime.onInstalled.addListener(migrateLegacyPreferences);
// The local excerpt preview was removed; drop its stored choice if an earlier version left one.
void forgetRetiredAiChoices().catch(() => {});
chrome.storage.sync.onChanged.addListener((changes) => {
  if (changes.allowlist?.newValue !== undefined) migrateLegacyPreferences();
});

function changeCredential(task) {
  const operation = previousCredentialChange.then(task);
  previousCredentialChange = operation.catch(() => {});
  return operation;
}

// Feedback note saves and undos each read, change and write the whole list, so they run one at a time. A rejected
// task does not block the next one.
function changeNotes(task) {
  const operation = previousNotesChange.then(task);
  previousNotesChange = operation.catch(() => {});
  return operation;
}

const sessionReady = (async () => {
  await chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  const { [AI_CONNECTION]: entry } = await chrome.storage.session.get(AI_CONNECTION);
  if (entry && !hasUsableShape(entry)) {
    await chrome.storage.session.remove(AI_CONNECTION);
  }
  await forgetRetiredRoute();
})().catch(() => false);

const isOfRetiredRoute = (record) => typeof record?.provider === "string" && !getProvider(record.provider);
const hasInvalidAddress = (record) =>
  isAddressRoute(record?.provider) && !checkAddress(record.provider, record.address).ok;

const hasInvalidConsentOrigin = (record) =>
  isAddressRoute(record?.provider) && !checkAddress(record.provider, record.origin).ok;

// A credential or one-click consent saved for a route this version no longer offers, or an entry whose address the
// current rules refuse (a rule change can turn a saved address invalid), can never be used, so it does not stay on the
// device.
async function forgetRetiredRoute() {
  const { [AI_CONNECTION]: session } = await chrome.storage.session.get(AI_CONNECTION);
  const stored = await chrome.storage.local.get([AI_REMEMBERED_CONNECTION, ONE_CLICK]);
  if (isOfRetiredRoute(session) || hasInvalidAddress(session)) await chrome.storage.session.remove(AI_CONNECTION);
  // The consent record names a route and an origin, not an address, so only a connection entry is checked for one.
  const retiredKeys = [AI_REMEMBERED_CONNECTION, ONE_CLICK].filter(
    (key) =>
      isOfRetiredRoute(stored[key]) ||
      (key === AI_REMEMBERED_CONNECTION && hasInvalidAddress(stored[key])) ||
      (key === ONE_CLICK && hasInvalidConsentOrigin(stored[key])),
  );
  if (retiredKeys.length) await chrome.storage.local.remove(retiredKeys);
}

// The decisions live in ./ai/connection.js (state table there); this reads storage and permissions and passes them in.
async function readConnection() {
  if ((await sessionReady) === false) return null;
  const { [AI_CONNECTION]: session } = await chrome.storage.session.get(AI_CONNECTION);
  const remembered = session
    ? undefined
    : (await chrome.storage.local.get(AI_REMEMBERED_CONNECTION))[AI_REMEMBERED_CONNECTION];
  return connectionFrom(session, remembered);
}

async function writeConnection(entry, remember, previous) {
  const target = remember ? chrome.storage.local : chrome.storage.session;
  const key = remember ? AI_REMEMBERED_CONNECTION : AI_CONNECTION;
  const other = remember ? chrome.storage.session : chrome.storage.local;
  const otherKey = remember ? AI_CONNECTION : AI_REMEMBERED_CONNECTION;
  await target.set({ [key]: entry });
  try {
    await other.remove(otherKey);
  } catch (error) {
    if (previous?.remembered === remember) await target.set({ [key]: previous.entry });
    else await target.remove(key);
    throw error;
  }
}

function removeConnection() {
  return Promise.all([
    chrome.storage.session.remove(AI_CONNECTION),
    chrome.storage.local.remove(AI_REMEMBERED_CONNECTION),
  ]);
}

async function getAiConnection() {
  const entry = await readConnection();
  return entry && (await chrome.permissions.contains(connectionPermission(entry))) ? entry : null;
}

const cloudPermissions = () => CLOUD_PROVIDER_IDS.map((id) => providerPermission(providers[id]));

// Granted origins the user allowed for an address route: every granted origin except the cloud hosts and the ones the
// manifest always grants (the Gmail content script).
async function heldAddressOriginList() {
  const manifest = chrome.runtime.getManifest();
  const { origins } = await chrome.permissions.getAll();
  return heldAddressOrigins(origins, {
    cloud: cloudPermissions().map(({ origins: [origin] }) => origin),
    required: [...(manifest.host_permissions ?? []), ...(manifest.content_scripts ?? []).flatMap((s) => s.matches)],
  });
}

async function getAiState() {
  const [connection, preferences, verification] = await Promise.all([
    readConnection(),
    chrome.storage.local.get({ [EMAIL_BY_DEFAULT]: true, [ONE_CLICK]: null }),
    chrome.storage.session.get(VERIFIED_AI_CONNECTION),
  ]);
  const hasPermission = Boolean(connection) && (await chrome.permissions.contains(connectionPermission(connection)));
  // What "Disconnect and forget" would remove when no connection is usable: an entry (one that could not be read
  // counts) or any provider's host permission.
  const leftovers =
    connection && hasPermission
      ? {}
      : await Promise.all([
          readEntry(chrome.storage.session, AI_CONNECTION),
          readEntry(chrome.storage.local, AI_REMEMBERED_CONNECTION),
          heldAddressOriginList().catch(() => []),
          ...CLOUD_PROVIDER_IDS.map((id) =>
            chrome.permissions.contains(providerPermission(providers[id])).catch(() => false),
          ),
        ]).then(([session, remembered, otherOrigins, ...held]) => ({
          storedEntry: session !== undefined || remembered !== undefined,
          providerPermission: held.includes(true) || otherOrigins.length > 0,
          leftoverProvider: leftoverProviderOf({
            entries: [session, remembered],
            unreadable: session === READ_FAILED || remembered === READ_FAILED,
            held: CLOUD_PROVIDER_IDS.filter((id, index) => held[index] === true),
            hasOtherPermission: otherOrigins.length > 0,
          }),
        }));
  return aiStateFrom({
    connection,
    hasPermission,
    verifiedRevision: verification[VERIFIED_AI_CONNECTION],
    oneClick: preferences[ONE_CLICK],
    emailByDefault: preferences[EMAIL_BY_DEFAULT],
    ...leftovers,
  });
}

// The sealed key the new entry carries: a typed key sealed for the new entry, the saved key when the field is empty
// and keepsKey allows it, or none.
async function keySealFor({ token, keeps, previous }, { providerId, origin, id }) {
  if (token) return seal(token, keyPurpose({ provider: providerId, origin, id }));
  return keeps ? previous.entry.sealed : undefined;
}

async function storeConnection(request) {
  const { providerId, modelId, remember } = request;
  const token = request.token ?? "";
  const target = checkConnectRequest({ providerId, modelId, token, address: request.address });
  if (!target || (await sessionReady) === false) return false;
  const { permission, origin, address } = target;
  if (!(await chrome.permissions.contains(permission))) return false;
  const previous = await readConnection();
  // The saved key stays only for the same provider and origin, so it is sealed under the same entry id.
  const keeps = keepsKey(previous, { provider: providerId, origin, token });
  const id = keeps ? previous.entry.id : crypto.randomUUID();
  const sealed = await keySealFor({ token, keeps, previous }, { providerId, origin, id });
  if (!(await chrome.permissions.contains(permission))) return false;
  abortReviews();
  // One-click consent was given for one provider and origin: another connection needs it confirmed again. It goes
  // before the new connection is written, so one-click is never on for a connection it does not cover.
  await dropOneClickUnlessKept({ provider: providerId, origin, model: modelId, previousModel: previous?.model });
  await writeConnection(
    {
      id,
      revision: keeps ? crypto.randomUUID() : id,
      provider: providerId,
      model: modelId,
      ...(address && { address }),
      ...(sealed && { sealed }),
    },
    remember === true,
    previous,
  );
  await releaseStalePermissions(previous, permission);
  return true;
}

// Access the new connection does not use goes: the previous connection's, and any granted address origin an earlier
// connection left behind (an entry that could not be read names none). An origin the new connection uses is never
// removed. Two origins share a permission when they differ only by port, so the permission pattern is compared.
async function releaseStalePermissions(previous, kept) {
  const held = await heldAddressOriginList().catch(() => []);
  await Promise.allSettled(
    stalePermissions({ previous, held, kept }).map((permission) => chrome.permissions.remove(permission)),
  );
}

// A change of model that keepOneClick does not allow (an address route moving to a cloud model) turns one-click off.
async function dropOneClickUnlessKept(connection) {
  const { [ONE_CLICK]: consent } = await chrome.storage.local.get(ONE_CLICK);
  if (consent && !keepOneClick(consent, connection)) await chrome.storage.local.remove(ONE_CLICK);
}

async function updateConnectionPreferences({ connectionId, modelId, remember }) {
  const active = await getAiConnection();
  if (!active || connectionId !== active.revision || !getModel(active.provider, modelId)) return false;
  const remembered = typeof remember === "boolean" ? remember : active.remembered;
  if (modelId === active.model && remembered === active.remembered) return true;
  abortReviews();
  // One-click goes before the new model is written, so it is never on for a cloud model.
  await dropOneClickUnlessKept({
    provider: active.provider,
    origin: active.origin,
    model: modelId,
    previousModel: active.model,
  });
  await writeConnection({ ...active.entry, model: modelId, revision: crypto.randomUUID() }, remembered, active);
  return true;
}

// Whether the provider still accepts the saved credential, asked by Settings (./ai/credential-check.js has the
// requests and the result table). It runs beside the credential queue, not in it, so a save never waits for it; the
// revision guard drops a check whose connection changed while it ran. It never changes the stored credential.
//
// | Step                     | Leaves by                                                                          |
// | ------------------------ | ---------------------------------------------------------------------------------- |
// | reading the connection   | none usable (no entry, or no host permission): null                                |
// | unsealing                | unreadable record or key-store error: "unknown", nothing sent                      |
// | asking the provider      | its status gives accepted, rejected or unknown (8 s limit, body never read)        |
// | re-checking the revision | changed: null, the result is dropped; same: the result                             |
//
// "accepted" sets the verified mark, as a completed review does; "rejected" clears it, as a rejected review does.
// Nothing else is stored. The reply is { result, connectionId } or null.
async function checkSavedCredential() {
  const connection = await getAiConnection();
  if (!connection) return null;
  const { revision } = connection;
  let token = "";
  try {
    token = await readKey(connection, unseal);
  } catch {
    return { result: "unknown", connectionId: revision, ...(isAddressRoute(connection.provider) && { models: [] }) };
  }
  const outcome = await checkConnectionWith(connection, token);
  token = undefined;
  if ((await getAiConnection())?.revision !== revision) return null;
  if (outcome.isVerified) await chrome.storage.session.set({ [VERIFIED_AI_CONNECTION]: revision }).catch(() => {});
  else if (outcome.result === "rejected") await chrome.storage.session.remove(VERIFIED_AI_CONNECTION).catch(() => {});
  return { ...outcome.reply, connectionId: revision };
}

// An address route is asked for its model list (a reply that carries it); a cloud route is asked about its key.
async function checkConnectionWith(connection, token) {
  if (!isAddressRoute(connection.provider)) {
    const result = await checkCredential(connection.provider, token);
    return { result, isVerified: result === "accepted", reply: { result } };
  }
  const { result, models } = await checkServer({
    providerId: connection.provider,
    address: connection.address,
    token,
    transport: connection.transport,
  });
  return { result, isVerified: result === "connected" || result === "no-models", reply: { result, models } };
}

// The saved address-route connection checked on its own, for Settings' model list.
async function checkSavedServer() {
  const connection = await getAiConnection();
  return connection && isAddressRoute(connection.provider) ? checkSavedCredential() : null;
}

// A failed read of one area counts as no entry there and does not stop the other.
const READ_FAILED = Symbol("read failed");

function readEntry(area, key) {
  return attempt(() => area.get(key)).then(
    (values) => values[key],
    () => READ_FAILED,
  );
}

function attempt(task) {
  return Promise.resolve().then(task);
}

// "Disconnect and forget" does not wait for sessionReady and always removes the host permission of each entry. When an
// entry could not be read, or none gives a permission, it removes every cloud host and every granted address origin.
// Every removal is attempted even if another fails; the reply is true only when all of them succeeded, so the page
// shows "Could not disconnect" otherwise.
async function forgetToken() {
  const [session, remembered] = await Promise.all([
    readEntry(chrome.storage.session, AI_CONNECTION),
    readEntry(chrome.storage.local, AI_REMEMBERED_CONNECTION),
  ]);
  const unreadable = session === READ_FAILED || remembered === READ_FAILED;
  const held = await heldAddressOriginList().catch(() => []);
  const targets = forgetPermissions({
    session: unreadable ? undefined : session,
    remembered: unreadable ? undefined : remembered,
    unreadable,
    cloud: cloudPermissions(),
    held,
  });
  const outcomes = [];
  try {
    abortReviews();
    outcomes.push(
      ...(await Promise.allSettled([
        attempt(() => chrome.storage.session.remove(AI_CONNECTION)),
        attempt(() => chrome.storage.local.remove(AI_REMEMBERED_CONNECTION)),
        attempt(() => chrome.storage.local.remove(ONE_CLICK)),
      ])),
    );
  } finally {
    outcomes.push(
      ...(await Promise.allSettled(targets.map((permission) => attempt(() => chrome.permissions.remove(permission))))),
    );
  }
  const failed = outcomes.find(({ status }) => status === "rejected");
  if (failed) throw failed.reason;
  return true;
}

function abortReviews() {
  reviews.abortAll();
}

chrome.storage.onChanged.addListener((changes, area) => {
  if ((area === "session" && changes[AI_CONNECTION]) || (area === "local" && changes[AI_REMEMBERED_CONNECTION])) {
    abortReviews();
    notifyGmailAi();
  } else if (area === "local" && (changes[EMAIL_BY_DEFAULT] || changes[ONE_CLICK])) notifyGmailAi();
});
function notifyGmailAi() {
  void gmailTabs
    .list()
    .then((ids) =>
      Promise.allSettled(ids.map((id) => chrome.tabs.sendMessage(id, { type: AI_AVAILABILITY }, { frameId: 0 }))),
    )
    .catch(() => {});
}
chrome.permissions.onAdded.addListener(notifyGmailAi);
chrome.permissions.onRemoved.addListener(() => {
  notifyGmailAi();
  void changeCredential(async () => {
    const entry = await readConnection();
    if (!entry || (await getAiConnection())) return;
    abortReviews();
    await removeConnection();
    await chrome.storage.local.remove(ONE_CLICK);
  }).catch(() => {});
});

// Phases of one review request (slots in ./session/review-slots.js):
// | Phase                          | Leaves by                                                                  |
// | ------------------------------ | -------------------------------------------------------------------------- |
// | idle                           | a review request takes the message's slot                                  |
// | refused as busy                | the slot is held: REVIEW_COPY.busy, nothing else runs                      |
// | checking the connection        | revision differs from the page's: disconnected                             |
// | checking one-click consent     | consent no longer covers the provider: ONE_CLICK_COPY.off                  |
// | unsealing                      | unreadable record: REVIEW_COPY.unreadable; key-store error: .unavailable    |
// | re-checking                    | the connection changed while unsealing: disconnected                       |
// | fetching                       | the provider answers, fails or the request is aborted                      |
// | final check                    | aborted or changed: canceled or disconnected; otherwise the result          |
// An abort carries its reason: "canceled" (the page's cancel, which also frees the slot at once) replies
// REVIEW_COPY.canceled; "connection-changed" replies REVIEW_COPY.disconnected. A worker restart loses every
// slot; the page then shows its generic failure.
function stopped(controller) {
  return { error: controller.signal.reason === "canceled" ? REVIEW_COPY.canceled : disconnected };
}

async function review(request, key) {
  const controller = reviews.begin(key, request.requestId);
  if (reviewGate({ busy: !controller }) === "busy") return { error: REVIEW_COPY.busy };
  try {
    const connection = await getAiConnection();
    if (controller.signal.aborted) return stopped(controller);
    if (
      reviewGate({
        revision: connection?.revision,
        expectedRevision: request.connectionId,
      }) === "disconnected"
    ) {
      return { error: disconnected };
    }
    // A review sent without a preview goes out only while the user's one-click choice covers this provider.
    if (request.oneClick === true) {
      const { [ONE_CLICK]: consent } = await chrome.storage.local.get(ONE_CLICK);
      if (!oneClickActive(consent, connection) || request.includeEmail !== true) return { error: ONE_CLICK_COPY.off };
    }
    let token;
    try {
      token = await readKey(connection, unseal);
    } catch (error) {
      // Only a record that cannot be decrypted asks the user to reconnect; a key-store error is passing.
      return error?.name === "UnreadableRecordError"
        ? { error: REVIEW_COPY.unreadable, recovery: "settings" }
        : { error: REVIEW_COPY.unavailable };
    }
    const authorized = await getAiConnection();
    if (controller.signal.aborted) return stopped(controller);
    if (
      reviewGate({
        revision: authorized?.revision,
        expectedRevision: connection.revision,
      }) === "disconnected"
    ) {
      return { error: disconnected };
    }
    let result;
    try {
      const opinion = await requestOpinion(request.payload, token, {
        providerId: connection.provider,
        modelId: connection.model,
        address: connection.address,
        transport: connection.transport,
        signal: controller.signal,
        includeEmail: request.includeEmail === true,
        // Gmail's page can read the panel, so a failure shown there names no address or host.
        isInGmail: true,
      });
      result = { opinion };
    } catch (error) {
      result = { error: error.message, recovery: error.recovery, kind: error.kind };
    }
    const current = await getAiConnection();
    if (controller.signal.aborted) return stopped(controller);
    if (
      reviewGate({
        revision: current?.revision,
        expectedRevision: connection.revision,
      }) !== "open"
    ) {
      return { error: disconnected };
    }
    if (result.opinion)
      void chrome.storage.session.set({ [VERIFIED_AI_CONNECTION]: connection.revision }).catch(() => {});
    // A credential the provider no longer accepts is not "verified": Settings then stops showing the connection as ready.
    else if (result.kind === "authentication")
      void chrome.storage.session.remove(VERIFIED_AI_CONNECTION).catch(() => {});
    return result;
  } finally {
    reviews.finish(key, controller);
  }
}

// Sender history entries from every Gmail tab, written one at a time.
const recordContact = createContactWriter(chrome.storage.local);

// The message protocol. Every branch below tests its sender first; a message that fails the test or its checks gets
// no reply, which every caller reads as failure (undefined).
// | Type                  | Sent by                   | Direction        | Reply                                   | Order rule                                              |
// | --------------------- | ------------------------- | ---------------- | --------------------------------------- | ------------------------------------------------------- |
// | AI_CONNECT            | Settings                  | page to worker   | true or false                           | queued with the other credential changes                |
// | AI_SET_MODEL          | Settings                  | page to worker   | true or false                           | queued with the other credential changes                |
// | AI_DISCONNECT         | Settings                  | page to worker   | true or false                           | queued with the other credential changes                |
// | AI_CHECK_SERVER       | Settings                  | page to worker   | { result, models, connectionId } or null| address routes only; same rules as AI_CHECK_CREDENTIAL |
// | AI_CHECK_CREDENTIAL   | Settings                  | page to worker   | { result, connectionId } or null        | not queued; dropped (null) when the revision changed    |
// |                       |                           |                  |                                         | while it ran                                            |
// | GMAIL_AVAILABLE       | popup                     | page to worker   | true when a Gmail tab answers its ping  | `except` (integer or absent): the popup's tab, left out |
// | OPEN_AI_SETTINGS      | Gmail tab, popup          | page to worker   | true or false                           | none                                                    |
// | FOCUS_GMAIL           | popup                     | page to worker   | true or false                           | `except` (integer or absent): the popup's tab, left out |
// | SET_BADGE             | Gmail tab                 | page to worker   | true or false                           | re-sent until true, so it re-registers the tab after a  |
// |                       |                           |                  |                                         | worker restart (createBadgePublisher)                   |
// | NOTE_MISS             | Gmail tab, popup          | page to worker   | { saved: true, at } or false            | queued with the other note changes; appends every time  |
// | NOTE_UNDO             | Gmail tab, popup          | page to worker   | true or false                           | queued with the other note changes; names `at`, verdict |
// | NOTES_CLEAR           | Settings                  | page to worker   | true or false                           | queued with the other note changes; deletes every note  |
// | READ_SETTINGS         | Settings, Gmail tab, popup| page to worker   | { settings } or null                    | none                                                    |
// | RECORD_CONTACT        | Gmail tab                 | page to worker   | true when stored, else false            | one queue for every tab (createContactWriter)           |
// | SAVE_PREFERENCES      | Settings                  | page to worker   | true or false                           | none                                                    |
// | SAVE_TRUSTED          | Settings                  | page to worker   | true or false                           | `shown` (strings or absent): the list the form showed;  |
// |                       |                           |                  |                                         | only its entries count as removed                       |
// | ADD_TRUSTED           | Settings, popup           | page to worker   | "added", "exists", "invalid",           | none                                                    |
// |                       |                           |                  | "unreadable" or null                    |                                                         |
// | REMOVE_TRUSTED        | Settings, popup           | page to worker   | "removed", "missing", "invalid",        | none                                                    |
// |                       |                           |                  | "unreadable" or null                    |                                                         |
// | AI_STATE              | Settings, popup           | page to worker   | the AI state or null                    | none                                                    |
// | AI_AVAILABILITY       | Gmail tab                 | page to worker   | the AI state's public fields or null    | asked again whenever the worker sends AI_AVAILABILITY   |
// | AI_AVAILABILITY       | worker                    | worker to tabs   | none                                    | sent after a connection, permission or preference change|
// | AI_REVIEW             | Gmail tab                 | page to worker   | { opinion } or { error, ... }           | one per message at a time; a second gets REVIEW_COPY.busy|
// // | AI_CANCEL             | Gmail tab                 | page to worker   | true                                    | stops only the review with the same requestId           |
// | OPEN_HEADER_IMPORT    | Gmail tab                 | page to worker   | true or false                           | handled by the listener above; this one ignores it      |
// | GMAIL_PING            | worker                    | worker to tab    | true                                    | no reply within 750 ms keeps the tab; a rejection drops |
// |                       |                           |                  |                                         | it (pruneDecision)                                      |
// | CHECK_MESSAGE         | worker, on the keyboard   | worker to tab    | none                                    | none                                                    |
// |                       | command of the same name  |                  |                                         |                                                         |
// | SHOW_HEADER_IMPORT_MESSAGE | header import page   | page to tab      | true when the message was found         | none                                                    |
// | GMAIL_PRESENCE (port) | Gmail tab                 | page to worker   | none                                    | registers the tab; its disconnect clears the badge      |
chrome.runtime.onMessage.addListener((request, sender, respond) => {
  if (sender.id !== chrome.runtime.id) return;
  const sourcePage = sender.url?.split("#", 1)[0];
  const fromSettings = sourcePage === chrome.runtime.getURL("options.html");
  const fromPopup = sourcePage === chrome.runtime.getURL("popup.html");
  const fromGmail =
    sender.frameId === 0 && sender.url?.startsWith("https://mail.google.com/mail/") && Number.isInteger(sender.tab?.id);
  if (request?.type === AI_CONNECT && fromSettings) {
    changeCredential(() => storeConnection(request)).then(respond, () => respond(false));
    return true;
  }
  if (request?.type === AI_SET_MODEL && fromSettings) {
    changeCredential(() => updateConnectionPreferences(request)).then(respond, () => respond(false));
    return true;
  }
  if (request?.type === AI_DISCONNECT && fromSettings) {
    changeCredential(forgetToken).then(respond, () => respond(false));
    return true;
  }
  if (request?.type === AI_CHECK_CREDENTIAL && fromSettings) {
    checkSavedCredential().then(respond, () => respond(null));
    return true;
  }
  if (request?.type === AI_CHECK_SERVER && fromSettings) {
    checkSavedServer().then(respond, () => respond(null));
    return true;
  }
  // `except` is the popup's own tab (absent when it has none): offering or showing that tab would do nothing.
  if (
    request?.type === GMAIL_AVAILABLE &&
    fromPopup &&
    (request.except === undefined || Number.isInteger(request.except))
  ) {
    liveGmailTabs().then(
      (ids) => respond(ids.some((id) => id !== request.except)),
      () => respond(false),
    );
    return true;
  }
  if (request?.type === OPEN_AI_SETTINGS && (fromGmail || fromPopup)) {
    chrome.tabs.create({ url: chrome.runtime.getURL("options.html#ai-settings") }).then(
      () => respond(true),
      () => respond(false),
    );
    return true;
  }
  if (
    request?.type === FOCUS_GMAIL &&
    fromPopup &&
    (request.except === undefined || Number.isInteger(request.except))
  ) {
    liveGmailTabs()
      .then(async (ids) => {
        const tabId = ids.find((id) => id !== request.except);
        if (tabId === undefined) return respond(false);
        const tab = await chrome.tabs.get(tabId);
        await chrome.tabs.update(tabId, { active: true });
        if (tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
        respond(true);
      })
      .catch(() => respond(false));
    return true;
  }
  if (request?.type === SET_BADGE && fromGmail) {
    const badge = badgeAppearance(request.level);
    const tabId = sender.tab.id;
    void gmailTabs.add(tabId).catch(() => {});
    chrome.action
      .setBadgeText({ text: badge.text, tabId })
      .then(() => {
        if (badge.text) return chrome.action.setBadgeBackgroundColor({ color: badge.color, tabId });
      })
      .then(() => chrome.action.setTitle({ title: badge.title, tabId }))
      .then(
        () => respond(true),
        () => respond(false),
      );
    return true;
  }
  // A feedback note is saved from the popup or from the banner; the reply names it so Undo can remove exactly it.
  if (request?.type === NOTE_MISS && (fromPopup || fromGmail) && Array.isArray(request.codes)) {
    const note = noteRecord(request, Date.now());
    changeNotes(async () => {
      const { [NOTES_KEY]: notes } = await chrome.storage.local.get(NOTES_KEY);
      await chrome.storage.local.set({ [NOTES_KEY]: appendNote(notes, note) });
    }).then(
      () => respond({ saved: true, at: note.at }),
      () => respond(false),
    );
    return true;
  }
  if (request?.type === NOTE_UNDO && (fromPopup || fromGmail) && Number.isFinite(request.at)) {
    changeNotes(async () => {
      const { [NOTES_KEY]: notes } = await chrome.storage.local.get(NOTES_KEY);
      const next = removeNote(notes, request.at, request.verdict);
      if (!next) return false;
      await chrome.storage.local.set({ [NOTES_KEY]: next });
      return true;
    }).then(
      (removed) => respond(removed),
      () => respond(false),
    );
    return true;
  }
  if (request?.type === NOTES_CLEAR && fromSettings) {
    changeNotes(() => chrome.storage.local.remove(NOTES_KEY)).then(
      () => respond(true),
      () => respond(false),
    );
    return true;
  }
  if (request?.type === READ_SETTINGS && (fromSettings || fromGmail || fromPopup)) {
    readPrivateSettings().then(
      (settings) => respond({ settings }),
      () => respond(null),
    );
    return true;
  }
  if (request?.type === RECORD_CONTACT && fromGmail) {
    recordContact(request.entry).then(respond, () => respond(false));
    return true;
  }
  if (
    request?.type === SAVE_PREFERENCES &&
    fromSettings &&
    request.preferences &&
    typeof request.preferences === "object"
  ) {
    savePreferences(request.preferences).then(
      () => respond(true),
      () => respond(false),
    );
    return true;
  }
  if (request?.type === SAVE_TRUSTED && fromSettings && Array.isArray(request.list)) {
    saveTrustedSenders(request.list, request.shown).then(
      () => respond(true),
      () => respond(false),
    );
    return true;
  }
  if (
    (request?.type === ADD_TRUSTED || request?.type === REMOVE_TRUSTED) &&
    (fromSettings || fromPopup) &&
    typeof request.value === "string"
  ) {
    (request.type === ADD_TRUSTED ? addTrustedSender : removeTrustedSender)(request.value).then(respond, () =>
      respond(null),
    );
    return true;
  }
  if (request?.type === AI_STATE && extensionPages.has(sender.url?.split("#", 1)[0])) {
    getAiState().then(respond, () => respond(null));
    return true;
  }
  if (request?.type === AI_AVAILABILITY && fromGmail) {
    getAiState().then(
      (state) => respond(gmailAiState(state)),
      () => respond(null),
    );
    return true;
  }
  if (!fromGmail || !/^[a-f0-9-]{36}$/u.test(request?.messageId)) return;
  const key = sender.tab.id + "/" + request.messageId;
  if (request.type === AI_CANCEL) {
    reviews.cancel(key, request.requestId);
    respond(true);
  } else if (
    request.type === AI_REVIEW &&
    typeof request.connectionId === "string" &&
    typeof request.requestId === "string" &&
    request.requestId.length > 0 &&
    request.requestId.length <= 100 &&
    validatePayload(request.payload, { includeEmail: request.includeEmail === true })
  ) {
    review(request, key).then(respond, (error) => respond({ error: error.message }));
    return true;
  }
});
