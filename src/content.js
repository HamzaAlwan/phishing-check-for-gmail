import {
  CHECK_MESSAGE,
  SHOW_HEADER_IMPORT_MESSAGE,
  onHeaderConnection,
  onResultsConnection,
  openAiSettings,
  openHeaderImportFromGmail,
  watchSettings,
} from "./browser.js";
import { analyzeMessage } from "./detection/analyze.js";
import { inspectHeaders } from "./detection/headers.js";
import {
  getConversation,
  openMessages,
  parseOwnAddress,
  readHeaderIdentity,
  readMessage,
  readSender,
  readSubject,
} from "./providers/gmail.js";
import { detectTheme } from "./providers/gmail-theme.js";
import { loadGmailHeaders } from "./providers/gmail-original.js";
import { element, renderReport } from "./ui/report.js";
import { badgeFor, presentResult, presentedLabel, threadCounts } from "./ui/guidance.js";
import { linkChips } from "./ui/link-evidence.js";
import { LABELS, isChecked, isWarning, shownLabel, unreadSettings } from "./settings.js";
import { AI_AVAILABILITY, AI_CANCEL, AI_REVIEW } from "./ai/messages.js";
import { buildEmailContext, buildPayload } from "./ai/payload.js";
import { createInlineAi } from "./ui/inline-ai.js";
import { getProvider, isAddressRoute } from "./ai/providers.js";
import { reviewFailureText } from "./session/review.js";
import { routeFacts } from "./ai/route-copy.js";
import { ONE_CLICK_COPY, aiToggleView } from "./session/one-click.js";
import { inlineAiView, noticeAfter, reviewKindOf, staleReply } from "./session/ai-panel.js";
import { icon } from "./ui/ai-verdict.js";
import { GMAIL_ANSWER_LIMIT_MS, IMPORT_COPY } from "./session/present.js";
import {
  AI_FAILED,
  AI_HEADERS_PENDING,
  AI_INTERRUPTED,
  HEADER_CHECKED,
  analyzeSafely,
  autoHeadersEnabled,
  checkEffects,
  createCheck,
  decideImport,
  evidenceOf,
  headerErrorText,
  headerFetchResult,
  headerPhase,
  messageRemains,
  readCheck,
  reduceCheck,
  releaseEffects,
  rescorePlan,
  shouldLatchAutoHeader,
  stageImport,
} from "./session/check.js";
import { createBadgePublisher } from "./session/badge.js";
import { GMAIL_PING, GMAIL_PRESENCE, presenceStep } from "./session/tabs.js";
import { linkWarning } from "./detection/click-risk.js";
import { createLinkGuard } from "./ui/link-guard.js";
import {
  createHealth,
  dismissHeaderNotice,
  forgetChecks,
  isThreadView,
  noticeKind,
  observeHealth,
  recordCheckOutcome,
  recordHeaderCheck,
} from "./session/health.js";
import { extensionContext } from "./session/extension-context.js";
import { gmailDiagnostics } from "./providers/gmail-diagnostics.js";
import { createHealthNotice } from "./ui/health-notice.js";
import { senderDomain } from "./detection/domains.js";
import { defaultCatalog } from "./detection/catalog.js";
import { isFreeMail } from "./detection/unvouched.js";
import { AUTO_HEADER_LIMIT, autoHeaderWanted, createLimiter } from "./session/header-triggers.js";
import { detailsCollapsed } from "./session/details.js";
import { isBannerSilent } from "./session/silence.js";
import {
  HISTORY_KEY,
  RECORD_CONTACT,
  contactKey,
  isFirstAddress,
  isFirstContact,
  validHistory,
} from "./privacy/history.js";
import { createListMarkers } from "./ui/list-markers.js";
import { createNoteRows } from "./ui/note-row.js";

// Start decoding the interface font now, while settings load, so the first banner already paints in it and nothing
// in the banner changes width when the font swaps in.
document.fonts?.load("500 13px Outfit").catch(() => {});
document.fonts?.load("600 13px Outfit").catch(() => {});

const states = new Map();
const fetches = new Map();
const autoFetches = createLimiter(AUTO_HEADER_LIMIT);
const owned = new WeakSet();
const listeners = new Set();
let conversation = null;
let scheduled;
let pendingScopes = new Set();
let pendingFullScan = false;
let route;
let activeStates = [];
let latest;
let lastPublished;
let settings = unreadSettings;
let settingsLoaded = false;
let rollup;
let aiConnection = null;
let aiAvailabilityRevision = 0;

// Whether this state still belongs to its message. reconcile and a route change release a state, and a new state can
// take the same message root; this is the liveness check after every `await` and before work for a state starts.
function isAttached(state) {
  return states.get(state.message.root) === state;
}

// Click-time warning: only for a checked message, only when the setting is on.
function linkWarningFor(anchor) {
  if (!settings.warnLinks || anchor.closest('[contenteditable="true"]')) return null;
  const state = [...states.values()].find(({ message }) => message.body?.contains(anchor));
  if (!state?.snapshot) return null;
  const link = {
    text: (anchor.innerText || anchor.getAttribute("aria-label") || "").trim().slice(0, 512),
    href: anchor.getAttribute("href"),
  };
  return linkWarning(link, state.result, { senderAddress: state.snapshot.sender?.address });
}
// Sender addresses of the messages above each expanded message, for the thread look-alike check.
let earlierSenders = new Map();
let threadKey = "";
function collectThreadSenders(messages) {
  const seen = [];
  earlierSenders = new Map();
  for (const message of messages) {
    earlierSenders.set(message.root, [...seen]);
    const address = readSender(message)?.address;
    if (address) seen.push(address);
  }
  const key = JSON.stringify(seen);
  const changed = key !== threadKey;
  threadKey = key;
  return changed;
}

// Every extension call goes through the content script's extension context (src/session/extension-context.js): after
// the extension is reloaded or updated, this tab keeps running this copy, whose calls would otherwise throw.
// `toWorker` rejects, and never throws, once the context is lost.
const toWorker = (message) => extensionContext.request((api) => api.runtime.sendMessage(message));
// The controls that need the extension say this while the context is lost; a click on them shows the reload notice.
const BLOCKED = "Reload this tab first.";
const blocked = () => !extensionContext.alive();

// Page health: a broken Gmail selector must show as "checks are not running", never as an empty result.
let health = createHealth(Date.now());
let healthTimer;
const diagnosticsText = () =>
  gmailDiagnostics(document, {
    version: extensionContext.call((api) => api.runtime.getManifest().version, ""),
    chrome: /Chrome\/(\d+)/u.exec(navigator.userAgent)?.[1],
    threadView: isThreadView(location.hash),
    unreadableThreads: health.failures.length,
    headerChecks: { failed: health.headerFailures?.length ?? 0, last: health.lastHeaderFailure },
    failedChecks: health.failedChecks,
    failedChecksSinceLoad: health.failedChecksSinceLoad,
  });
const healthNotice = createHealthNotice(document, {
  diagnostics: diagnosticsText,
  dismiss: () => {
    health = dismissHeaderNotice(health);
    paintHealthNotice();
  },
  own: (node) => owned.add(node),
});
// `route` is the conversation the header check was started in.
function noteHeaderCheck(route, outcome) {
  const wasBroken = health.headersBroken;
  health = recordHeaderCheck(health, { route, outcome });
  if (wasBroken !== health.headersBroken) paintHealthNotice();
}
function checkHealth(messages) {
  const observed = observeHealth(health, {
    now: Date.now(),
    route: location.hash,
    readable: messages.some((message) => message.body && readSender(message)?.address),
  });
  const wasBroken = health.broken;
  health = observed.health;
  // A low result is presented as not fully checked while the page can't be read, so repaint when that flips.
  if (wasBroken !== health.broken) {
    for (const state of activeStates) if (state.result) renderState(state);
    paintRollup();
  }
  clearTimeout(healthTimer);
  if (observed.recheckIn !== undefined) healthTimer = setTimeout(() => reconcile(), observed.recheckIn + 50);
  paintHealthNotice();
}

// Shows the notice the page needs now (noticeKind), or none.
function paintHealthNotice() {
  healthNotice.paint({
    kind: noticeKind(health, { threadView: isThreadView(location.hash), contextLost: extensionContext.lost }),
    container: conversation ?? document.body,
    after: rollup,
    theme: detectTheme(conversation ?? document.body),
  });
}

// A click on a control that needs the extension, while the context is lost: it does nothing but lead to the notice and
// its Reload tab button.
function pointAtNotice() {
  paintHealthNotice();
  if (!healthNotice.node.isConnected) return;
  healthNotice.node.scrollIntoView({ block: "nearest" });
  healthNotice.focus();
}

// The loss is noticed once (extensionContext.onLost): the notice appears and every banner's controls that need the
// extension are disabled. The local checks, the link warning and the list markers go on with the last settings.
function enterLost() {
  clearInterval(livenessTimer);
  livenessTimer = undefined;
  paintHealthNotice();
  for (const state of states.values()) {
    paintHeader(state);
    paintInlineAi(state);
    if (state.noteRow?.isConnected) paintNoteRow(state);
  }
}
extensionContext.onLost(() => queueMicrotask(enterLost));

// Noticed without waiting for a click: when the tab is shown again, and at most every LIVENESS_MS while it is visible.
// alive() only reads chrome.runtime.id, which never throws.
const LIVENESS_MS = 30_000;
let livenessTimer;
function followLiveness() {
  clearInterval(livenessTimer);
  livenessTimer = undefined;
  if (document.visibilityState !== "visible" || !extensionContext.alive()) return;
  livenessTimer = setInterval(() => extensionContext.alive(), LIVENESS_MS);
}
document.addEventListener("visibilitychange", followLiveness);

const linkGuard = createLinkGuard(document, {
  lookup: linkWarningFor,
  own: (node) => owned.add(node),
  theme: () => detectTheme(conversation ?? document.body),
});

async function refreshAiAvailability() {
  const revision = ++aiAvailabilityRevision;
  const next = await toWorker({ type: AI_AVAILABILITY }).catch(() => null);
  // A lost context keeps the connection this page knew; its controls are disabled instead (enterLost).
  if (revision !== aiAvailabilityRevision || extensionContext.lost) return;
  const changed = aiConnection?.connectionId !== next?.connectionId;
  aiConnection = next?.connectionId ? next : null;
  for (const state of states.values()) {
    if (changed) resetAiPanel(state, "connection");
    paintInlineAi(state);
  }
}

function resultView() {
  return {
    latest,
    ...((health.broken || health.headersBroken) && {
      health: {
        broken: health.broken,
        kind: health.broken ? "unreadable" : "headers",
        diagnostics: diagnosticsText(),
      },
    }),
    mode: settings.mode,
    sensitivity: settings.sensitivity,
    messages: activeStates.map((state) => {
      const { id, result, snapshot, headerStatus, message, revision, ai, aiInterrupted, displayLinks } = state;
      const sender = snapshot?.sender ?? readSender(message);
      return {
        id,
        result,
        senderName: (sender?.name ?? "").replace(/\p{Cf}/gu, ""),
        senderAddress: (sender?.address ?? "").replace(/\p{Cf}/gu, ""),
        linkChips: displayLinks,
        canImport: isChecked(result) && Boolean(snapshot?.sender?.address),
        canCheck: Boolean(message.body),
        headerStatus,
        revision,
        ai,
        aiInterrupted,
        aiSent: sentReview(state),
        aiPayload: isChecked(result) && snapshot ? (state.popupPayload ??= buildPayload({ result, snapshot })) : null,
      };
    }),
  };
}

function commit(state, event) {
  const before = readCheck(state);
  const after = reduceCheck(before, event);
  if (after === before) return null;
  const effects = checkEffects(before, after, event);
  const labelBefore = state.result?.label;
  Object.assign(state, after);
  if (state.result?.label !== labelBefore) {
    state.details = "auto";
    state.note = null;
  }
  if (effects.abortHeaderId) {
    fetches.get(effects.abortHeaderId)?.abort();
    fetches.delete(effects.abortHeaderId);
  }
  if (effects.dropHeaderId) fetches.delete(effects.dropHeaderId);
  if (effects.cancelAi) {
    state.aiInterrupted = { requestId: before.ai.requestId, includeEmail: before.ai.includeEmail };
    void toWorker({ type: AI_CANCEL, messageId: state.id, requestId: before.ai.requestId }).catch(() => {});
  }
  if (!after.ai) state.aiPayloadText = null;
  if (effects.reportChanged) {
    state.popupPayload = null;
    state.displayLinks = state.result?.findings.some(({ code }) => code === "link-domain-mismatch")
      ? linkChips(state.snapshot.links, { senderAddress: state.snapshot.sender?.address })
      : [];
    // Marks first, so the summary can say how many links ask before opening without a second render.
    state.flaggedLinks = linkGuard.refresh(state.message.body);
    renderState(state);
  }
  if (effects.headerChanged) paintHeader(state);
  if (before.revision && before.revision !== after.revision) {
    const lostDraft = state.aiDraft;
    const hadFocus = state.inlineAi?.previewContainsFocus();
    if (
      lostDraft &&
      after.revision &&
      JSON.stringify(reviewPayload(state, lostDraft.includeEmail)) === JSON.stringify(lostDraft.payload)
    ) {
      state.aiDraft = { ...lostDraft, revision: after.revision };
    } else if (lostDraft || effects.cancelAi) {
      resetAiPanel(
        state,
        "commit",
        effects.cancelAi
          ? AI_INTERRUPTED
          : event.headerUpdate
            ? "Header results changed. Review the updated data before sending."
            : "The message details changed. Review the updated data before sending.",
      );
      if (effects.cancelAi) state.aiIncludeEmail = before.ai.includeEmail;
      paintInlineAi(state);
      if (hadFocus) state.inlineAi.focusRecovery();
    }
  }
  if (event.type === "ai-begin") {
    state.aiDraft = null;
    state.aiNotice = "";
    state.aiInterrupted = null;
  }
  state.aiNotice = noticeAfter(state.aiNotice, before, after, event);
  if (before.ai !== after.ai || before.revision !== after.revision || effects.headerChanged) paintInlineAi(state);
  return effects;
}

function paintHeader(state) {
  const status = state.headerStatus;
  const phase = headerPhase(state);
  const kind = phase === "idle" ? "" : phase;
  // aria-disabled instead of disabled, so the button keeps focus after the check; clicks are ignored while set. With
  // the extension context lost, both buttons stay disabled and say why.
  const lost = extensionContext.lost;
  const busy = kind === "loading" || kind === "success";
  for (const [button, disabled] of [
    [state.headerButton, busy || lost],
    [state.importButton, lost],
  ]) {
    if (disabled) button.setAttribute("aria-disabled", "true");
    else button.removeAttribute("aria-disabled");
    if (lost) button.title = BLOCKED;
    else button.removeAttribute("title");
  }
  state.headerButton.textContent = kind === "success" ? "Headers retrieved" : "Check headers";
  state.headerButton.dataset.checked = String(kind === "success");
  state.importButton.hidden = kind !== "error" || !state.snapshot?.sender?.address;
  // An automatic check (status.automatic) runs for every opened message, so it is quiet: while it loads no mark and no
  // status line appear and nothing is announced, only the button is unavailable; its result shows in the button and
  // the authentication line. A check the user started shows its progress and announces its end.
  const quiet = status?.automatic === true;
  state.headerMark.hidden = kind !== "loading" || quiet;
  state.headerMark.dataset.kind = kind === "loading" ? "loading" : "";
  state.headerMark.setAttribute("aria-label", kind === "loading" ? (status?.text ?? "") : HEADER_CHECKED);
  state.headerNotice.dataset.kind = quiet ? "" : kind;
  state.headerNotice.textContent = quiet ? "" : (status?.text ?? "");
  if (kind === "error" && state.headerNotice === document.activeElement) state.headerButton.focus();
}

// Whether this message is the first this device has seen from its sender's domain, and from its address on a free mail
// service. Resolved asynchronously from the local history; the message is scored again if either answer is yes.
// Per sender address and message: absent (not asked yet), NOT_FIRST, then the answer. NOT_FIRST means two things: the
// lookup is still pending, or neither is a first. A storage failure leaves it for good, so the signal is absent rather
// than wrong. The map is emptied only when the history is cleared.
const NOT_FIRST = { firstContact: false, firstAddress: false };
const firstContacts = new Map();
// This tab's lookups run one at a time, so its own entries reach the worker in order.
let historyLookups = Promise.resolve();

function firstContactFor(state, snapshot) {
  const domain = senderDomain(snapshot?.sender?.address);
  const id = state.message?.id;
  if (!domain?.organization || !id) return NOT_FIRST;
  const { organization } = domain;
  const address = isFreeMail(domain, defaultCatalog) ? snapshot.sender.address.trim().toLowerCase() : null;
  const cacheKey = (address ?? organization) + "\n" + id;
  if (!firstContacts.has(cacheKey)) {
    firstContacts.set(cacheKey, NOT_FIRST);
    historyLookups = historyLookups.then(() => resolveFirstContact({ cacheKey, organization, address, id }));
  }
  return firstContacts.get(cacheKey);
}

// Reads here; the worker writes (RECORD_CONTACT), so two Gmail tabs never overwrite each other's entry.
async function resolveFirstContact({ cacheKey, organization, address, id }) {
  try {
    const now = Date.now();
    const stored = (await extensionContext.request((api) => api.storage.local.get(HISTORY_KEY)))[HISTORY_KEY];
    const known = validHistory(stored) ? stored : null;
    // No history yet: the worker starts one with this salt.
    const salt = known?.salt ?? crypto.randomUUID();
    const key = await contactKey(salt, organization);
    const messageKey = await contactKey(salt, "msg:" + id);
    const addressKey = address ? await contactKey(salt, "addr:" + address) : undefined;
    const firstContact = isFirstContact(known, key, messageKey, now);
    const firstAddress = Boolean(addressKey) && isFirstAddress(known, addressKey, messageKey, now);
    // Not stored (the worker failed, or the history was replaced meanwhile): the signal stays absent.
    const entry = { salt, key, messageKey, ...(addressKey && { addressKey }) };
    if ((await toWorker({ type: RECORD_CONTACT, entry })) !== true) return;
    firstContacts.set(cacheKey, { firstContact, firstAddress });
    if (!firstContact && !firstAddress) return;
    // Every banner of the message, not only the one that asked: Gmail can redraw the message during the lookup.
    for (const state of activeStates)
      if (state.message.id === id && state.result && state.snapshot) scoreState(state, state.snapshot);
    // A new sender changes what the message reads, and the thread summary counts that.
    paintRollup();
  } catch {
    // Storage unavailable, or the extension context lost: the signal is simply absent.
  }
}

extensionContext.call((api) =>
  api.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && Object.hasOwn(changes, HISTORY_KEY) && !changes[HISTORY_KEY].newValue)
      firstContacts.clear();
  }),
);

function scoreState(state, snapshot, { headerUpdate = false } = {}) {
  const result = analyzeSafely(analyzeMessage, snapshot, {
    ...settings,
    headers: state.headers,
    ownAddress: parseOwnAddress(document.title) ?? undefined,
    threadAddresses: earlierSenders.get(state.message.root) ?? [],
    ...firstContactFor(state, snapshot),
  });
  // Each message counts once while its check keeps failing (recordCheckOutcome), until `release` forgets it.
  health = recordCheckOutcome(health, state.message.id || state.id, result.failed === true);
  const keepAi = Boolean(
    state.ai &&
    state.aiPayloadText &&
    JSON.stringify(reviewPayload({ snapshot, result }, state.ai.includeEmail)) === state.aiPayloadText,
  );
  if (
    state.evidence === evidenceOf(snapshot) &&
    JSON.stringify(result) === JSON.stringify(state.result) &&
    (!state.ai || keepAi)
  )
    return;
  commit(state, {
    type: "score",
    revision: crypto.randomUUID(),
    snapshot,
    result,
    keepAi,
    headerUpdate,
  });
}

function clearResult(state) {
  commit(state, { type: "clear" });
  if (latest === state.id) latest = undefined;
  publishIfChanged();
}

function setHeaderStatus(state, status) {
  commit(state, { type: "header-status", status });
  publishIfChanged();
}

function release(state) {
  const effects = releaseEffects(readCheck(state));
  if (effects.abortHeaderId) {
    fetches.get(effects.abortHeaderId)?.abort();
    fetches.delete(effects.abortHeaderId);
  }
  if (effects.cancelAi)
    void toWorker({ type: AI_CANCEL, messageId: state.id, requestId: state.ai.requestId }).catch(() => {});
  linkGuard.clear(state.message.body);
  // Both keys scoreState may have used; a new banner for the same message (one that gained its Gmail id, or a route
  // change) counts it again under its own key.
  health = forgetChecks(health, [state.id, state.message.id]);
  state.host.remove();
}

// Starts a review and returns true, or returns false when the reducer refuses it: a review already runs for this
// message.
function secondOpinion(state, request, payload) {
  if (blocked()) {
    pointAtNotice();
    return false;
  }
  const { connectionId, requestId, includeEmail } = request;
  if (!commit(state, { type: "ai-begin", connectionId, requestId, includeEmail, startedAt: Date.now() })) return false;
  void awaitOpinion(state, request, payload);
  return true;
}

async function awaitOpinion(state, { connectionId, requestId, includeEmail, oneClick = false }, payload) {
  state.aiPayloadText = JSON.stringify(payload);
  publishIfChanged();
  let response;
  try {
    response = await toWorker({
      type: AI_REVIEW,
      connectionId,
      requestId,
      messageId: state.id,
      payload,
      includeEmail: includeEmail === true,
      ...(oneClick && { oneClick: true }),
    });
  } catch {
    response = null;
  }
  reconcile();
  if (!isAttached(state)) return;
  commit(state, {
    type: "ai-finish",
    connectionId,
    requestId,
    opinion: response?.opinion,
    text: reviewFailureText({
      response,
      isContextLost: extensionContext.lost,
      isAddressRoute: isAddressRoute(aiConnection?.provider),
      fallback: AI_FAILED,
      blocked: BLOCKED,
    }),
    recovery: response?.recovery,
  });
  publishIfChanged();
}

function reviewPayload(state, includeEmail) {
  if (!state.snapshot || !isChecked(state.result)) return null;
  const payload = buildPayload({ result: state.result, snapshot: state.snapshot });
  if (payload && includeEmail) payload.email = buildEmailContext(state.snapshot, readSubject(conversation));
  return payload;
}

function currentReview(state) {
  return aiConnection && state.ai?.connectionId === aiConnection.connectionId ? state.ai : null;
}

// What a one-click review sent, held in memory for the panel and the popup while that review is the current one.
function sentReview(state) {
  return state.aiSent && state.ai?.requestId === state.aiSent.requestId ? state.aiSent : null;
}

// "Send to the AI in one click": the same payload the preview flow sends with the email box ticked, sent at once.
// A message without a local result is checked first, so its result is on screen before the answer.
function sendOneClick(state, requestId = crypto.randomUUID()) {
  reconcile();
  const connection = aiConnection;
  if (!connection?.oneClick || !isAttached(state) || !state.message.body || state.ai?.kind === "loading") return false;
  if (!state.result) {
    scoreState(state, readMessage(state.message));
    publishIfChanged();
  }
  state.aiDraft = null;
  if (headerPhase(state) === "loading") {
    state.aiNotice = AI_HEADERS_PENDING;
    paintInlineAi(state);
    return false;
  }
  const payload = reviewPayload(state, true);
  if (!payload) {
    state.aiNotice = "The message could not be checked. Reopen it and try again.";
    paintInlineAi(state);
    return false;
  }
  const facts = routeFacts(connection, { isInGmail: true });
  state.aiSent = {
    requestId,
    payload,
    route: facts.route,
    account: facts.account,
    providerName: facts.providerName,
    model: facts.modelLabel,
  };
  void secondOpinion(
    state,
    { connectionId: connection.connectionId, requestId, includeEmail: true, oneClick: true },
    payload,
  );
  return true;
}

function cancelOneClick(state, requestId = state.ai?.requestId) {
  const pending = state.ai;
  if (pending?.kind !== "loading" || pending.requestId !== requestId || !sentReview(state)) return false;
  commit(state, { type: "ai-cancel", connectionId: pending.connectionId, requestId, text: ONE_CLICK_COPY.canceled });
  void toWorker({ type: AI_CANCEL, messageId: state.id, requestId }).catch(() => {});
  publishIfChanged();
  return true;
}

function paintInlineAi(state) {
  const available = Boolean(aiConnection && state.message.body);
  const open = available && state.aiOpen;
  const review = currentReview(state);
  const oneClick = aiConnection?.oneClick === true;
  const view = inlineAiView({
    available,
    open,
    connection: aiConnection,
    draft: open ? state.aiDraft : null,
    review: open ? review : null,
    notice: open ? state.aiNotice : "",
    localRisk: shownLabel(state.result),
    headerPending: headerPhase(state) === "loading",
    oneClick,
    sentReview: open && review ? sentReview(state) : null,
  });
  state.aiButton.hidden = !available;
  state.aiButton.setAttribute("aria-expanded", String(open));
  // The button also names a review that runs while the panel is closed, so it takes the review's kind with the phase.
  const toggle = aiToggleView({
    open: view.phase !== "closed" && view.phase !== "unavailable",
    kind: reviewKindOf(review),
    notice: state.aiNotice,
    oneClick,
    providerName: aiConnection ? getProvider(aiConnection.provider).name : "",
  });
  state.aiToggle = toggle;
  state.aiButtonLabel.textContent = toggle.label;
  const lost = extensionContext.lost;
  for (const [name, value] of [
    ["aria-label", toggle.ariaLabel],
    ["title", lost ? BLOCKED : toggle.title],
    ["aria-disabled", toggle.disabled || lost ? "true" : null],
  ]) {
    if (value) state.aiButton.setAttribute(name, value);
    else state.aiButton.removeAttribute(name);
  }
  state.inlineAi?.paint(view);
}

// Resets the panel's per-message fields: on a new AI connection, when a commit drops the draft (with the notice
// that says why), and when the user closes the panel.
function resetAiPanel(state, reason, notice = "") {
  state.aiDraft = null;
  state.aiNotice = notice;
  if (reason === "connection") {
    state.aiOpen = false;
    state.aiIncludeEmail = undefined;
  } else if (reason === "close") {
    state.aiOpen = false;
    if (!state.aiInterrupted) state.aiIncludeEmail = undefined;
  }
}

function prepareInlineAi(state, includeEmail = state.aiIncludeEmail ?? aiConnection?.includeEmailByDefault !== false) {
  reconcile();
  if (!aiConnection || !isAttached(state) || !state.message.body || state.ai?.kind === "loading") return false;
  if (!state.result) {
    scoreState(state, readMessage(state.message));
    publishIfChanged();
  }
  const payload = reviewPayload(state, includeEmail);
  if (!payload) {
    state.aiNotice = "The message could not be checked. Reopen it and try again.";
    paintInlineAi(state);
    return false;
  }
  state.aiIncludeEmail = includeEmail;
  state.aiDraft = { connectionId: aiConnection.connectionId, revision: state.revision, includeEmail, payload };
  state.aiNotice = "";
  paintInlineAi(state);
  return true;
}

function sendInlineAi(state) {
  reconcile();
  const draft = state.aiDraft;
  if (!state.aiOpen || !draft || headerPhase(state) === "loading" || !isAttached(state)) return;
  const payload = reviewPayload(state, draft.includeEmail);
  if (
    !payload ||
    state.revision !== draft.revision ||
    aiConnection?.connectionId !== draft.connectionId ||
    JSON.stringify(payload) !== JSON.stringify(draft.payload)
  ) {
    state.aiDraft = null;
    state.aiNotice = "The message details changed. Review the updated data before sending.";
    paintInlineAi(state);
    state.inlineAi.focusRecovery();
    return;
  }
  void secondOpinion(state, { ...draft, requestId: crypto.randomUUID() }, payload);
  state.inlineAi.focus();
}

async function checkHeaders(state, automatic = false) {
  if (!automatic) reconcile();
  if (blocked()) {
    if (!automatic) pointAtNotice();
    return;
  }
  if (!isAttached(state) || !state.message.body || headerPhase(state) === "loading") return;
  if (!state.snapshot) scoreState(state, readMessage(state.message));
  if (!automatic) latest = state.id;
  const identity = readHeaderIdentity(state.message, state.snapshot.sender?.address);
  if (!identity.address) {
    if (!automatic) setHeaderStatus(state, { kind: "error", text: headerErrorText("missing-sender") });
    return;
  }
  const id = crypto.randomUUID();
  const route = location.hash;
  const controller = new AbortController();
  // Sets the request and the loading status together.
  if (!commit(state, { type: "header-begin", id, automatic })) return;
  fetches.set(id, controller);
  // The time limit starts when the fetch does, not while an automatic check waits for its turn.
  let timeout;
  const load = () => {
    timeout = setTimeout(() => controller.abort("timeout"), GMAIL_ANSWER_LIMIT_MS);
    return loadGmailHeaders(state.message, location, controller.signal);
  };
  const previous = state.headers;
  // The final status, the headers on success, and the end of the request land in one commit.
  const finish = (status, headers) => {
    commit(state, { type: "header-result", id, status, headers });
    publishIfChanged();
  };
  // A failed automatic check stays quiet: it runs for every opened message, so the banner goes back to
  // "Authentication was not checked." with Check headers offered. A check the user asked for says what went wrong
  // and offers Import Gmail headers.
  const fail = (kind) => finish(automatic ? null : { kind: "error", text: headerErrorText(kind) });
  try {
    // Inside the try: if publishing throws, the finally below still ends the request, so no loading status stays.
    publishIfChanged();
    const original = await (automatic ? autoFetches(load, controller.signal) : load());
    reconcile();
    const fetchState = headerFetchResult(readCheck(state), id, previous);
    if (fetchState === "dropped" || !isAttached(state)) return;
    if (fetchState === "superseded") {
      finish(null);
      return;
    }
    if (original.status !== "loaded") {
      noteHeaderCheck(route, original.status);
      fail(original.status);
      return;
    }
    const result = inspectHeaders(original.source, identity, { fromGmail: true });
    if (
      result.status === "rejected" ||
      JSON.stringify(identity) !== JSON.stringify(readHeaderIdentity(state.message, state.snapshot.sender?.address))
    ) {
      noteHeaderCheck(route, "unverified");
      fail("unverified");
      return;
    }
    noteHeaderCheck(route, "loaded");
    commit(state, {
      type: "header-result",
      id,
      status: { kind: "success", text: HEADER_CHECKED, ...(automatic && { automatic: true }) },
      headers: result.headers,
    });
    scoreState(state, state.snapshot, { headerUpdate: true });
    publishIfChanged();
  } catch {
    if (state.headerRequest?.id === id && isAttached(state)) {
      fail(controller.signal.reason === "timeout" ? "timeout" : "unread");
    }
  } finally {
    clearTimeout(timeout);
    if (commit(state, { type: "header-end", id })?.headerChanged) publishIfChanged();
  }
}

function setMode(state) {
  state.host.dataset.mode = settings.mode;
  state.button.hidden = settings.mode === "automatic";
  state.button.textContent = state.result ? "Recheck" : "Check this message";
  state.button.classList.toggle("gpc-scan-button", !state.result);
}

const publishBadge = createBadgePublisher(toWorker);
// A page restored from the back/forward cache lost its badge when it left: send the level again.
window.addEventListener("pageshow", (event) => {
  if (!event.persisted) return;
  publishBadge.forget();
  publishIfChanged();
});
function publishIfChanged() {
  publishBadge(badgeFor(activeStates.map((state) => state.result?.label).filter(Boolean)).level);
  if (listeners.size === 0) return;
  const view = resultView();
  const serialized = JSON.stringify(view);
  if (serialized === lastPublished) return;
  lastPublished = serialized;
  for (const listener of listeners) {
    try {
      listener.postMessage(view);
    } catch {
      listeners.delete(listener);
    }
  }
}

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const motionAllowed = () => !reducedMotion.matches;

// The next render of this banner is announced: the user asked for it.
function announceNext(state) {
  state.summary.setAttribute("role", "status");
  state.announce = true;
}

// A check the user asked for: announced, opened, made the latest, and published.
function checkNow(state, { score = true, focus = false } = {}) {
  state.hasAsked = true;
  announceNext(state);
  if (score) scoreState(state, readMessage(state.message));
  state.announce = false;
  latest = state.id;
  state.details = "open";
  applyChrome(state);
  if (focus) focusSummary(state);
  publishIfChanged();
}

function renderState(state) {
  if (!state.announce) state.summary.removeAttribute("role");
  state.announce = false;
  delete state.host.dataset.motion;
  const labelBefore = state.summary.querySelector(".gpc-label")?.textContent;
  state.rendered = renderReport(state.report, state.result, {
    privateDetails: false,
    compact: true,
    summaryContainer: state.summary,
    sensitivity: settings.sensitivity,
    chips: state.displayLinks,
    sender: state.snapshot?.sender,
    healthBroken: health.broken,
    flaggedLinks: state.flaggedLinks ?? 0,
  });
  // The label animates once when its band changes, never on a repaint that keeps it.
  const label = state.summary.querySelector(".gpc-label");
  if (label && labelBefore !== undefined && label.textContent !== labelBefore) label.classList.add("gpc-changed");
  paintNoteRow(state);
  setMode(state);
  applyChrome(state);
}

const paintNoteRow = createNoteRows(
  document,
  () => ({
    sensitivity: settings.sensitivity,
    healthBroken: health.broken,
  }),
  { send: toWorker, blocked, onBlocked: pointAtNotice },
);

const bannerView = (state) =>
  presentResult(state.result, { sensitivity: settings.sensitivity, healthBroken: health.broken });

// Whether the banner's details are closed now: the user's choice over the result's view.
const detailsClosed = (state) => detailsCollapsed(state.details, bannerView(state));

function applyChrome(state) {
  const view = bannerView(state);
  if (isWarning(view.label)) state.hasWarned = true;
  const { hasAsked, hasWarned } = state;
  state.host.hidden = isBannerSilent(view, { mode: settings.mode, hasAsked, hasWarned });
  const collapsed = detailsCollapsed(state.details, view);
  // Written for the stylesheet only; nothing reads it back.
  state.host.dataset.collapsed = collapsed ? "true" : "false";
  // The host follows the presented verdict, so a warning tints the whole banner (gmail.css), not only its label.
  state.host.dataset.risk = view.risk;
  state.detailsButton.hidden = !view.expandable || state.rendered.concise;
  state.detailsButton.setAttribute("aria-expanded", collapsed ? "false" : "true");
  // Closed details leave the tab order and the accessibility tree at once, before the closing animation ends.
  if (collapsed && state.region.contains(document.activeElement)) state.detailsButton.focus({ preventScroll: true });
  state.region.inert = collapsed;
  // Open details show the SPF, DKIM and DMARC row, so the summary sentence that restates it steps aside.
  if (state.rendered.authNote) state.rendered.authNote.hidden = !collapsed;
}

// Scrolls to and focuses the summary of a message, as the keyboard shortcut does.
function focusSummary(state) {
  state.host.scrollIntoView({ block: "nearest" });
  state.summary.tabIndex = -1;
  state.summary.focus({ preventScroll: true });
}

const ROLLUP_SHAPES = { [LABELS.likely]: "likely-phishing", [LABELS.suspicious]: "suspicious" };

// "Phishing check · 3 messages:" and one button per label present, each leading to the first message with that label.
function paintRollup() {
  const labels = activeStates.map((state) => presentedLabel(state.result, { healthBroken: health.broken }));
  const counts = threadCounts(labels);
  if (!conversation || !counts.length) {
    rollup?.remove();
    return;
  }
  if (!rollup?.isConnected) {
    rollup = element(document, "p", { className: "gpc-rollup" });
    rollup.setAttribute("role", "status");
    rollup.addEventListener("click", (event) => {
      const button = event.target.closest?.(".gpc-rollup-count");
      if (!event.isTrusted || !button) return;
      event.stopPropagation();
      const index = activeStates.findIndex(
        (state) => presentedLabel(state.result, { healthBroken: health.broken }) === button.dataset.label,
      );
      if (index >= 0) focusSummary(activeStates[index]);
    });
    owned.add(rollup);
  }
  const theme = detectTheme(conversation);
  if (theme) rollup.dataset.gpcTheme = theme;
  else delete rollup.dataset.gpcTheme;
  const key = JSON.stringify([labels.length, counts]);
  if (rollup.dataset.key !== key) {
    rollup.dataset.key = key;
    const parts = [
      element(document, "span", { className: "gpc-rollup-title", text: `Phishing check · ${labels.length} messages:` }),
    ];
    counts.forEach(({ label, text }, index) => {
      const button = element(document, "button", { className: "gpc-rollup-count" });
      button.type = "button";
      button.dataset.label = label;
      // The worst count carries its risk colour and shape.
      if (index === 0 && ROLLUP_SHAPES[label]) {
        button.dataset.risk = ROLLUP_SHAPES[label];
        button.append(icon(document, ROLLUP_SHAPES[label], "gpc-icon gpc-rollup-icon"));
      }
      button.append(text);
      parts.push(" ", button);
    });
    rollup.replaceChildren(...parts);
  }
  if (conversation.firstChild !== rollup) conversation.prepend(rollup);
}

function createState(message) {
  // A group, not a landmark, so a long thread does not add one landmark per message; named after its sender.
  const host = element(document, "section", { className: "gpc-banner" });
  host.setAttribute("role", "group");
  const senderName = (readSender(message)?.name ?? "").replace(/\p{Cf}/gu, "").trim();
  host.setAttribute("aria-label", senderName ? "Phishing check, " + senderName : "Phishing check");
  const button = element(document, "button", { className: "gpc-button gpc-scan-button", text: "Check this message" });
  button.type = "button";
  const report = element(document, "div", { className: "gpc-report" });
  const heading = element(document, "div", { className: "gpc-banner-heading" });
  // Not a live region by default: opening a thread must not announce every message. A check the user
  // starts makes it one for that result only (see announceNext); the thread summary line speaks for automatic results.
  const summary = element(document, "div", { className: "gpc-report gpc-summary" });
  const actions = element(document, "div", { className: "gpc-banner-actions" });
  const headerButton = element(document, "button", {
    className: "gpc-button gpc-header-button",
    text: "Check headers",
  });
  headerButton.type = "button";
  const headerMark = element(document, "span", { className: "gpc-header-mark" });
  headerMark.hidden = true;
  headerMark.setAttribute("role", "img");
  headerMark.setAttribute("aria-label", HEADER_CHECKED);
  const headerNotice = element(document, "p", { className: "gpc-feedback" });
  headerNotice.setAttribute("role", "status");
  headerNotice.tabIndex = -1;
  const importButton = element(document, "button", { className: "gpc-button", text: "Import Gmail headers" });
  importButton.type = "button";
  importButton.hidden = true;
  const detailsButton = element(document, "button", { className: "gpc-button gpc-details-toggle" });
  detailsButton.append(
    element(document, "span", { text: "Details" }),
    icon(document, "chevron", "gpc-icon gpc-chevron"),
  );
  detailsButton.type = "button";
  detailsButton.hidden = true;
  const aiButton = element(document, "button", { className: "gpc-button gpc-ai-toggle" });
  const aiButtonLabel = element(document, "span", { text: "Review with AI" });
  aiButton.append(icon(document, "sparkle"), aiButtonLabel);
  aiButton.type = "button";
  aiButton.hidden = !aiConnection || !message.body;
  aiButton.setAttribute("aria-expanded", "false");
  actions.append(button, headerButton, headerMark, importButton, aiButton, detailsButton, headerNotice);
  heading.append(summary, actions);
  const region = element(document, "div", { className: "gpc-details" });
  region.append(report);
  host.append(heading, region);
  owned.add(host);
  const rendered = renderReport(report, null, { summaryContainer: summary });
  const state = {
    // How renderReport last drew this banner ({ mode, concise, authNote }); applyChrome and the note row read it here.
    rendered,
    id: crypto.randomUUID(),
    message,
    host,
    button,
    report,
    region,
    summary,
    headerButton,
    headerMark,
    headerNotice,
    importButton,
    detailsButton,
    aiButton,
    aiButtonLabel,
    // The inline AI panel. Its phase is derived on each paint by aiPanelPhase (src/session/ai-panel.js), never stored:
    //   unavailable  no aiConnection, or no message body
    //   closed       aiOpen false
    //   preview      aiOpen, aiDraft set
    //   loading, success, error, canceled   state.ai.kind, for a review on the current aiConnection
    //   ready        aiOpen, none of the above; aiNotice may say why
    // aiNotice is cleared when a review begins, finishes or is cancelled, and the header-pending notice when the
    // header check ends. resetAiPanel resets these fields on a new connection, a dropped draft, and close.
    aiToggle: null,
    aiNotice: "",
    aiOpen: false,
    aiDraft: null,
    inlineAi: null,
    aiIncludeEmail: undefined,
    aiPayloadText: null,
    aiInterrupted: null,
    aiSent: null,
    note: null,
    noteRow: null,
    // "auto", "open" or "closed": see detailsCollapsed (src/session/details.js).
    details: "auto",
    // The reader asked for this message's check, so its banner shows whatever the result (src/session/silence.js).
    hasAsked: false,
    // This banner has shown a warning, so it stays when the warning is cleared.
    hasWarned: false,
    ...createCheck(),
  };
  region.id = "gpc-details-" + state.id;
  for (const type of ["transitionend", "transitioncancel"]) {
    region.addEventListener(type, (event) => {
      if (event.target === region && event.propertyName === "grid-template-rows") delete host.dataset.motion;
    });
  }
  detailsButton.setAttribute("aria-controls", region.id);
  applyChrome(state);
  detailsButton.addEventListener("click", (event) => {
    if (!event.isTrusted) return;
    event.stopPropagation();
    const wasCollapsed = detailsClosed(state);
    // With reduced motion no transition runs, so no transitionend would ever clear the attribute.
    if (motionAllowed()) state.host.dataset.motion = "toggle";
    state.details = wasCollapsed ? "open" : "closed";
    // The score beside a collapsed label is not news: the summary stops being live before it changes.
    state.summary.removeAttribute("role");
    applyChrome(state);
  });
  headerNotice.id = "gpc-header-feedback-" + state.id;
  headerButton.setAttribute("aria-describedby", headerNotice.id);
  headerButton.hidden = !message.body;
  setMode(state);
  const closeAi = () => {
    resetAiPanel(state, "close");
    paintInlineAi(state);
    aiButton.focus();
  };
  aiButton.addEventListener("click", (event) => {
    if (!event.isTrusted || !aiConnection) return;
    event.stopPropagation();
    if (blocked()) return pointAtNotice();
    // A one-click review is running: a second click (or the second half of a double click) does nothing.
    if (state.aiToggle?.disabled) return;
    reconcile();
    if (!isAttached(state) || !state.message.body) return;
    if (state.aiOpen) return closeAi();
    if (!state.inlineAi) {
      // The panel's controls that reach the extension lead to the reload notice once its context is lost.
      const live =
        (run) =>
        (...args) =>
          blocked() ? pointAtNotice() : run(...args);
      state.inlineAi = createInlineAi(document, state.id, {
        prepare: live(() => {
          if (aiConnection?.oneClick) {
            if (sendOneClick(state)) state.inlineAi.focus();
          } else if (prepareInlineAi(state)) state.inlineAi.focusPreview();
        }),
        // Focus goes to the panel's title, never to the send control that replaces Cancel.
        cancelReview: () => {
          if (cancelOneClick(state)) state.inlineAi.focus();
        },
        summary: live(() => {
          if (prepareInlineAi(state, false)) state.inlineAi.focusPreview();
        }),
        setEmail: live((include) => prepareInlineAi(state, include)),
        settings: live(async () => {
          if (await openAiSettings().catch(() => false)) return;
          state.aiNotice = extensionContext.lost
            ? BLOCKED
            : "Could not open AI settings. Open Settings from the extension toolbar.";
          paintInlineAi(state);
        }),
        send: live(() => sendInlineAi(state)),
        close: closeAi,
      });
      // Two wrappers so the panel's row can animate from zero height (see .gpc-ai-region in gmail.css).
      const aiRegion = element(document, "div", { className: "gpc-ai-region" });
      const aiClip = element(document, "div", { className: "gpc-ai-clip" });
      aiClip.append(state.inlineAi.panel);
      aiRegion.append(aiClip);
      host.append(aiRegion);
      aiButton.setAttribute("aria-controls", state.inlineAi.panel.id);
    }
    // Opening the panel on open details closes them with the usual motion, so the panel is in view; closing the
    // panel does not open them again.
    if (!detailsClosed(state) && !detailsButton.hidden) {
      if (motionAllowed()) state.host.dataset.motion = "toggle";
      state.details = "closed";
      state.summary.removeAttribute("role");
      applyChrome(state);
    }
    state.aiOpen = true;
    if (currentReview(state) || (aiConnection.oneClick && state.aiNotice)) paintInlineAi(state);
    else if (aiConnection.oneClick) sendOneClick(state);
    else prepareInlineAi(state);
    state.inlineAi.focus();
  });
  headerButton.addEventListener("click", (event) => {
    if (event.isTrusted && blocked()) {
      event.stopPropagation();
      return pointAtNotice();
    }
    // The button stays focusable while a check runs or after it succeeded; clicks then do nothing.
    const phase = headerPhase(state);
    if (!event.isTrusted || phase === "loading" || phase === "success") return;
    event.stopPropagation();
    void checkHeaders(state);
  });
  importButton.addEventListener("click", async (event) => {
    if (!event.isTrusted) return;
    event.stopPropagation();
    if (blocked()) return pointAtNotice();
    try {
      if (await openHeaderImportFromGmail(state.id)) return;
    } catch {
      // The popup still offers paste import if Chrome cannot open the tab.
    }
    // Not applied while a header check runs; that check's end decides the status (reduceCheck, header-error).
    if (commit(state, { type: "header-error", status: { kind: "error", text: headerErrorText("import-tab") } }))
      publishIfChanged();
  });
  button.addEventListener("click", (event) => {
    if (!event.isTrusted || settings.mode !== "manual") return;
    event.stopPropagation();
    reconcile();
    if (!isAttached(state)) return;
    checkNow(state);
  });
  return state;
}

// Matches the banners to the open messages. The page runs in three phases:
//   boot      settings not loaded yet: reconcile does nothing (`settingsLoaded` false)
//   running   the first watchSettings delivery sets `settingsLoaded` and reconciles; after that the observer
//             reconciles at once when a message opens, and otherwise calls `schedule`, which batches mutations
//             (`pendingScopes`, `pendingFullScan`) into one pass 40 ms later
//   new route a changed `route` releases every banner before the pass, which then treats each message as new
// A direct call does not clear a pending `schedule` timer; that costs one extra scoped pass, nothing more.
function reconcile(scopes = null) {
  if (!settingsLoaded) return;
  // A lost extension context is noticed here too: enterLost runs right after this pass.
  extensionContext.alive();
  const nextRoute = location.pathname + location.search + location.hash;
  if (nextRoute !== route) {
    for (const state of states.values()) release(state);
    states.clear();
    latest = undefined;
    route = nextRoute;
    scopes = null;
  }

  conversation = getConversation(document);
  const messages = openMessages(conversation);
  const threadChanged = collectThreadSenders(messages);
  // Messages scored in this pass already used the new thread senders; the thread-change rescore skips them, so a
  // check runs (and a failed one is counted) once per pass.
  const scored = new Set();
  const current = new Map(messages.map((message) => [message.root, message]));
  for (const [root, state] of states) {
    const message = current.get(root);
    if (!messageRemains(state.message, message, state.host.isConnected)) {
      release(state);
      states.delete(root);
      continue;
    }
    state.message = message;
    if (scopes && !scopes.some((scope) => root.contains(scope) || scope.contains(root))) continue;
    const snapshot = readMessage(message);
    const plan = rescorePlan(readCheck(state), {
      mode: settings.mode,
      body: Boolean(message.body),
      messageId: message.id,
      evidence: evidenceOf(snapshot),
      senderAddress: snapshot.sender?.address,
    });
    if (plan === "clear" || plan === "replace") clearResult(state);
    if (plan === "score" || plan === "replace") {
      scoreState(state, snapshot);
      scored.add(state);
    }
  }
  // Every new message is read before any banner goes in, so opening a thread costs one layout, not two per message.
  const opened = messages
    .filter((message) => !states.has(message.root))
    .map((message) => [message, settings.mode === "automatic" && message.body ? readMessage(message) : null]);
  for (const [message, snapshot] of opened) {
    const state = createState(message);
    states.set(message.root, state);
    // The AI button's label names what a click does (one-click or preview) from the start, not after the first score.
    paintInlineAi(state);
    if (extensionContext.lost) paintHeader(state);
    if (message.body) message.body.before(state.host);
    else message.header.after(state.host);
    if (snapshot) {
      scoreState(state, snapshot);
      scored.add(state);
    }
  }
  activeStates = messages.map(({ root }) => states.get(root));
  if (threadChanged) {
    for (const state of activeStates)
      if (state.result && state.snapshot && !scored.has(state)) scoreState(state, state.snapshot);
  }
  if (latest && !activeStates.some(({ id }) => id === latest)) latest = undefined;
  const theme = detectTheme(conversation ?? document.body);
  for (const state of activeStates) {
    const themeChanged = (state.host.dataset.gpcTheme ?? "") !== (theme ?? "");
    if (theme) state.host.dataset.gpcTheme = theme;
    else delete state.host.dataset.gpcTheme;
    // Flagged links carry a theme-aware mark; repaint it when Gmail's theme changes.
    if (themeChanged && state.result) linkGuard.refresh(state.message.body);
  }
  paintRollup();
  checkHealth(messages);
  if (autoHeadersEnabled(settings) && !extensionContext.lost) {
    const ownAddress = parseOwnAddress(document.title) ?? undefined;
    for (const state of activeStates) {
      const address = state.snapshot?.sender?.address;
      // Targeted mode asks only when the result could depend on the headers; the banner already shows the result.
      const enabled = autoHeaderWanted(settings, state.result, { address, ownAddress });
      if (!shouldLatchAutoHeader(readCheck(state), { enabled, address, messageId: state.message.id })) continue;
      commit(state, { type: "latch-auto", address });
      void checkHeaders(state, true);
    }
  }
  publishIfChanged();
}

function schedule(scope) {
  if (scope instanceof Element) pendingScopes.add(scope);
  else pendingFullScan = true;
  if (scheduled !== undefined) return;
  scheduled = setTimeout(() => {
    scheduled = undefined;
    const scopes = pendingFullScan ? null : [...pendingScopes];
    pendingScopes = new Set();
    pendingFullScan = false;
    reconcile(scopes);
  }, 40);
}

function isOwnMutation(mutation) {
  const target = mutation.target.nodeType === Node.ELEMENT_NODE ? mutation.target : mutation.target.parentElement;
  if (owned.has(target?.closest(".gpc-banner, .gpc-rollup, .gpc-health, .gpc-list-tip"))) return true;
  const nodes = [...mutation.addedNodes, ...mutation.removedNodes];
  return nodes.length > 0 && nodes.every((node) => owned.has(node));
}

// A newly opened message is checked inside the observer callback, which runs before the next paint, so its
// banner appears in the same frame as the message instead of pushing the text down a few frames later.
// Typing and other small changes only add text or inline nodes, so they keep the debounced path.
const OPENED = ".adn, .h7, .a3s, .ii.gt, .adP";
function opensMessage(mutation) {
  return [...mutation.addedNodes].some(
    (node) =>
      node.nodeType === Node.ELEMENT_NODE &&
      !owned.has(node) &&
      !node.closest?.('[contenteditable="true"]') &&
      (node.matches(OPENED) || node.querySelector(OPENED)),
  );
}

const observer = new MutationObserver((mutations) => {
  if (settingsLoaded && mutations.some(opensMessage)) reconcile();
  for (const mutation of mutations) {
    if (isOwnMutation(mutation)) continue;
    const target = mutation.target.nodeType === Node.ELEMENT_NODE ? mutation.target : mutation.target.parentElement;
    if (!conversation?.isConnected || (mutation.target.contains(conversation) && mutation.type !== "characterData")) {
      schedule();
    } else if (conversation.contains(mutation.target)) {
      schedule(target?.closest("h2.hP, h1") ? undefined : target);
    }
  }
});
observer.observe(document.body, {
  subtree: true,
  childList: true,
  characterData: true,
  attributes: true,
  attributeFilter: [
    "class",
    "hidden",
    "aria-hidden",
    "aria-label",
    "style",
    "href",
    "email",
    "name",
    "data-hovercard-id",
    "data-message-id",
    "data-legacy-message-id",
    "data-filename",
    "download",
    "title",
  ],
});
window.addEventListener("hashchange", schedule);
// An image's size is only known once it loads, which mutates nothing, so a load inside the conversation rechecks it.
document.addEventListener(
  "load",
  (event) => {
    if (event.target instanceof HTMLImageElement && conversation?.contains(event.target)) schedule(event.target);
  },
  true,
);
window.addEventListener("popstate", schedule);
window.navigation?.addEventListener("currententrychange", schedule);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", schedule);
onResultsConnection((port) => {
  reconcile();
  port.postMessage(resultView());
  listeners.add(port);
  port.onDisconnect.addListener(() => listeners.delete(port));
  port.onMessage.addListener((request) => {
    if (!["check-headers", "scan", "ai-send", "ai-email", "ai-send-now", "ai-stop"].includes(request?.type)) return;
    if (request.type !== "check-headers") reconcile();
    const state = activeStates.find(({ id }) => id === request.id);
    if (request.type === "scan") {
      if (state?.message.body && settings.mode === "manual" && !state.result) {
        checkNow(state);
      }
      return;
    }
    if (request.type === "check-headers") {
      if (state) void checkHeaders(state);
      return;
    }
    if (request.type === "ai-stop") {
      if (state && typeof request.requestId === "string") cancelOneClick(state, request.requestId);
      return;
    }
    if (!state || !isChecked(state.result) || state.revision !== request.revision) {
      port.postMessage({ type: "ai-stale", id: request.id, requestId: request.requestId });
      return;
    }
    if (request.type === "ai-send-now") {
      // One-click from the popup: only while the option is on for this very connection.
      const sent =
        typeof request.requestId === "string" &&
        aiConnection?.oneClick === true &&
        aiConnection.connectionId === request.connectionId &&
        sendOneClick(state, request.requestId);
      if (!sent) port.postMessage(staleReply(request, { ai: state.ai, notice: state.aiNotice }));
      return;
    }
    if (request.type === "ai-email" && typeof request.requestId === "string") {
      port.postMessage({
        type: "ai-email",
        id: state.id,
        revision: state.revision,
        requestId: request.requestId,
        email: buildEmailContext(state.snapshot, readSubject(conversation)),
      });
    } else if (
      request.type === "ai-send" &&
      typeof request.connectionId === "string" &&
      typeof request.requestId === "string"
    ) {
      if (headerPhase(state) === "loading") {
        port.postMessage({
          type: "ai-stale",
          id: request.id,
          requestId: request.requestId,
          notice: AI_HEADERS_PENDING,
        });
        return;
      }
      // Rebuild the payload here and send it only if it is exactly what the popup previewed.
      const payload = reviewPayload(state, request.includeEmail === true);
      if (!payload || Object.hasOwn(request, "excerpt") || JSON.stringify(payload) !== request.expected) {
        port.postMessage({ type: "ai-stale", id: request.id, requestId: request.requestId });
      } else if (!secondOpinion(state, request, payload)) {
        // Refused because a review already runs for this message: on this connection the popup stops waiting and
        // shows that one; one on another connection reads as a changed message.
        port.postMessage(staleReply(request, { ai: state.ai }));
      }
    }
  });
});
// The header import page's port, Gmail side. To the page: `ready` (the selected sender), `preview` (the parsed
// headers), `error` (`terminal` when the message is gone; the page then needs a new import), `done`. From the page:
// `inspect` (pasted source) and `commit` (`confirmWeak`). `pending` holds the staged import (stageImport) between
// `inspect` and `commit`; decideImport answers apply, stale or hold. `hold` is a weak binding committed without
// confirmWeak. The page cannot send that, because its Import stays disabled until the box is ticked (importChrome);
// if it ever did, the non-terminal error reply takes the page out of "Importing headers…" back to the paste field.
onHeaderConnection((port, id) => {
  let pending = null;
  const selected = () => {
    reconcile();
    return activeStates.find((state) => state.id === id && isChecked(state.result) && state.snapshot?.sender?.address);
  };
  const state = selected();
  if (!state) {
    port.postMessage({ type: "error", message: IMPORT_COPY.lost, terminal: true });
    return;
  }
  const selectedIdentity = readHeaderIdentity(state.message, state.snapshot.sender.address);
  port.postMessage({
    type: "ready",
    senderName: state.snapshot.sender.name.replace(/\p{Cf}/gu, ""),
    senderAddress: state.snapshot.sender.address.replace(/\p{Cf}/gu, ""),
    senderDate: Number.isFinite(selectedIdentity.date) ? new Date(selectedIdentity.date).toISOString() : "",
  });
  port.onMessage.addListener((request) => {
    if (request?.type !== "inspect" && request?.type !== "commit") return;
    const current = selected();
    if (!current) {
      pending = null;
      port.postMessage({ type: "error", message: IMPORT_COPY.lost, terminal: true });
      return;
    }
    const identity = readHeaderIdentity(current.message, current.snapshot.sender.address);
    const token = JSON.stringify(identity);
    if (request.type === "inspect") {
      pending = null;
      const preview = inspectHeaders(request.source, identity);
      if (preview.status === "rejected") {
        port.postMessage({ type: "error", message: preview.error });
        return;
      }
      pending = stageImport({ evidence: current.evidence, token, headers: preview.headers, previous: current.headers });
      port.postMessage({ type: "preview", headers: preview.headers });
      return;
    }
    const decision = decideImport(pending, {
      evidence: current.evidence,
      token,
      previous: current.headers,
      confirmWeak: request.confirmWeak,
    });
    if (decision.name === "hold") {
      port.postMessage({ type: "error", message: IMPORT_COPY.confirm, terminal: false });
      return;
    }
    pending = null;
    if (decision.name === "stale") {
      port.postMessage({ type: "error", message: IMPORT_COPY.lost, terminal: true });
      return;
    }
    // Sets the headers and ends any header check, aborting a fetch that is still running.
    commit(current, { type: "import-headers", headers: decision.headers });
    scoreState(current, current.snapshot, { headerUpdate: true });
    latest = current.id;
    publishIfChanged();
    port.postMessage({ type: "done" });
  });
});
extensionContext.call((api) =>
  api.runtime.onMessage.addListener((request, sender, respond) => {
    if (sender.id !== api.runtime.id) return;
    if (
      request?.type === SHOW_HEADER_IMPORT_MESSAGE &&
      sender.url?.split("#", 1)[0] === api.runtime.getURL("headers.html")
    ) {
      reconcile();
      const state = activeStates.find(({ id }) => id === request.messageId);
      if (state) {
        // The reader comes back from the import page to see this message's result.
        state.hasAsked = true;
        applyChrome(state);
      }
      state?.host.scrollIntoView({ block: "nearest" });
      respond(Boolean(state));
      return;
    }
    if (request?.type === AI_AVAILABILITY) {
      void refreshAiAvailability();
      return;
    }
    if (request?.type === GMAIL_PING) {
      respond(true);
      return;
    }
    if (request?.type !== CHECK_MESSAGE) return;
    reconcile();
    const expanded = activeStates.filter((item) => item.message.body);
    const middle = window.innerHeight / 2;
    const state =
      expanded.find(({ message }) => message.root.contains(document.activeElement)) ??
      expanded.find(({ message }) => {
        const bounds = message.root.getBoundingClientRect();
        return bounds.top <= middle && bounds.bottom > middle;
      }) ??
      expanded.at(-1);
    if (!state) return;
    checkNow(state, { score: !state.result || settings.mode === "manual", focus: true });
  }),
);
let presence = null;
function connectPresence() {
  try {
    presence = extensionContext.call((api) => {
      const port = api.runtime.connect({ name: GMAIL_PRESENCE });
      port.onDisconnect.addListener(() => {
        extensionContext.call((current) => void current.runtime.lastError);
        if (presence === port) presence = null;
      });
      return port;
    }, null);
  } catch {
    // The worker cannot be reached; this page has no worker to talk to.
    presence = null;
  }
}
function followPresence(event) {
  const step = presenceStep(presence !== null, event);
  if (step === "disconnect") {
    try {
      presence.disconnect();
    } catch {
      // Already gone with its extension context.
    }
    presence = null;
  } else if (step === "connect") connectPresence();
}
window.addEventListener("pagehide", followPresence);
window.addEventListener("pageshow", followPresence);
connectPresence();
followLiveness();
void refreshAiAvailability();
// Message-list markers follow their own switch, not the scan mode: they are not a message check.
const listMarkers = createListMarkers(document, { own: (node) => owned.add(node) });
watchSettings((next) => {
  listMarkers.update(next);
  const disableAutoHeaders = autoHeadersEnabled(settings) && !autoHeadersEnabled(next);
  const thresholdsChanged = next.sensitivity !== settings.sensitivity;
  const rescore = thresholdsChanged || JSON.stringify(next.allowlist) !== JSON.stringify(settings.allowlist);
  settings = next;
  settingsLoaded = true;
  for (const state of states.values()) {
    setMode(state);
    // A quiet result draws no banner in Automatic mode and one in Manual mode, so a mode switch shows or hides it.
    applyChrome(state);
    if (disableAutoHeaders) {
      const effects = commit(state, { type: "release-auto" });
      if (effects?.headerChanged) publishIfChanged();
    }
    if (rescore && state.snapshot) scoreState(state, state.snapshot);
    // scoreState skips an unchanged result, but the banner also shows the thresholds; repaint only, so no AI
    // request or header fetch is repeated.
    const flagged = linkGuard.refresh(state.message.body);
    if ((thresholdsChanged || flagged !== state.flaggedLinks) && state.result) {
      state.flaggedLinks = flagged;
      renderState(state);
    }
  }
  reconcile();
});
// Does nothing today: settings arrive asynchronously, so `settingsLoaded` is still false here and the first real pass
// is the one in the watchSettings callback above.
reconcile();
