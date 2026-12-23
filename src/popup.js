import { defaultSettings } from "./settings.js";
import {
  FOCUS_GMAIL,
  GMAIL_AVAILABLE,
  connectToActiveTab,
  openAiSettings,
  openHeaderImport,
  openOptions,
  addTrustedSender,
  removeTrustedSender,
} from "./browser.js";
import { itSummary } from "./ui/guidance.js";
import { element, renderReport } from "./ui/report.js";
import {
  SETTINGS_TIP,
  consentRows,
  createEmailPreview,
  renderAiDisclosure,
  renderConsent,
} from "./ui/ai-disclosure.js";
import { watchAiState } from "./ai/settings.js";
import { icon, renderAiVerdict } from "./ui/ai-verdict.js";
import { getProvider } from "./ai/providers.js";
import { routeFacts } from "./ai/route-copy.js";
import { AI_HEADERS_PENDING, AI_INTERRUPTED, HEADER_CHECKED, headerPhase } from "./session/check.js";
import { NOTICE_COPY, copyDiagnostics, openIssue } from "./ui/health-notice.js";
import { decisionOn, decisionView, emptyDecision, moveTrust, settleNote, settleTrust } from "./session/decision.js";
import { moveNote } from "./session/note-row.js";
import { NOTE_MISS, NOTE_UNDO } from "./session/notes.js";
import { ONE_CLICK_COPY, popupOpenView, sentNote, sentProviderName } from "./session/one-click.js";
import {
  POPUP_COPY,
  chooseSelection,
  draftMatches,
  emptyDraft,
  presentAi,
  presentLocal,
  presentPopup,
  reduceDraft,
} from "./session/present.js";

const empty = document.querySelector("#empty");
const field = document.querySelector("#message-field");
const picker = document.querySelector("#message");
const report = document.querySelector("#result");
const importButton = document.querySelector("#import-headers");
const checkButton = document.querySelector("#check-headers");
const scanButton = document.querySelector("#check-message");
const controls = document.querySelector("#header-controls");
const feedback = document.querySelector("#header-feedback");
const error = document.querySelector("#settings-error");
const node = (id) => document.getElementById(id);
const aiPanel = node("ai-panel");
const aiOpen = node("ai-open");
const aiSetup = node("ai-setup");
const aiFeedback = node("ai-feedback");
const aiOpinion = node("ai-opinion");
const aiPreview = node("ai-preview");
const includeEmail = node("ai-include-email");
const readablePreview = createEmailPreview(document);
node("ai-readable-preview").append(readablePreview.details);
// Built on the first one-click review, so the preview flow's page is unchanged.
let sentEmail;
let sentRequest;
for (const summary of document.querySelectorAll("summary")) {
  if (!summary.querySelector(".gpc-chevron")) summary.append(icon(document, "chevron", "gpc-icon gpc-chevron"));
}

// Where the popup's state lives:
// - Selection: the `<select>` itself (`picker.value`) holds the selected message id. `publishedLatest` is the
//   Gmail tab's latest check when the popup last followed it, and `selectionLocked` turns true once the user picks a
//   message and is never cleared; chooseSelection (src/session/present.js) decides from the three.
// - Render keys: `lastReportKey`, `lastOpinionKey`, `displayedRequest`, `sentRequest` and `sentEmail` only prevent
//   a re-render, or a second entry animation, of what is already on screen; no other decision reads them.
// - Connection: `connection`, `activePort`, `tabId`, `messages`; the painted stage is `shownStage`.
let messages = [];
let publishedLatest;
let mode = defaultSettings.mode;
let sensitivity = "standard";
let tabId;
let activePort;
let connection = "looking";
// The painted stage (presentPopup) and the number of the last gmail-available question, so a late answer is dropped.
let shownStage;
let gmailQuestion = 0;
let aiState = { connectionId: null };
let aiSetupStatus = "loading";
let draft = emptyDraft();
let draftRecovery;
// The last painted views, so guards read what the user saw instead of reading the DOM back.
let lastLocal = null;
let lastAi = null;
let selectionLocked = false;
let lastReportKey;
let lastOpinionKey;
let displayedRequest;
// The decision row of the selected message (src/session/decision.js), and what its result offers.
let decision = emptyDecision();
let decisionOffer = { trustAction: null, trustEntry: "", noteLabel: "" };
let health = null;

function paintHealth() {
  const copy = NOTICE_COPY[health?.kind];
  node("health").hidden = !copy;
  node("health-title").textContent = copy?.title ?? "";
  node("health-text").textContent = copy?.text ?? "";
  if (!copy) {
    node("health-status").textContent = "";
    node("health-diagnostics").hidden = true;
  }
}

function selectedMessage() {
  return messages.find(({ id }) => id === picker.value);
}

function reviewPayload(message) {
  const metadata = message?.aiPayload;
  return metadata && draft.email ? { ...metadata, email: draft.email } : metadata;
}

function paint(selectedId, { notice = null, focusPreview = false } = {}) {
  const message = messages.find(({ id }) => id === selectedId);
  const focused = document.activeElement;
  const previousDraft = draft;
  draft = reduceDraft(draft, { type: "reconcile", message, connectionId: aiState.connectionId });
  if (draftRecovery?.id !== selectedId) draftRecovery = null;
  if (
    previousDraft.review?.id === selectedId &&
    !draft.review &&
    previousDraft.review.connectionId === aiState.connectionId
  ) {
    const text =
      headerPhase(message) === "success" && lastLocal?.headerMarkKind !== "success"
        ? "Header results changed. Review the updated data before sending."
        : POPUP_COPY.aiStale;
    draftRecovery = { id: selectedId, includeEmail: Boolean(previousDraft.emailRequestId), text };
  }
  if (
    message?.aiInterrupted &&
    !draftRecovery &&
    previousDraft.submitting?.requestId === message.aiInterrupted.requestId
  ) {
    draftRecovery = { id: message.id, includeEmail: message.aiInterrupted.includeEmail, text: AI_INTERRUPTED };
  }
  const provider = aiState.connectionId ? getProvider(aiState.provider) : null;
  // The popup is an extension page, so the address is allowed here.
  const facts = provider ? routeFacts(aiState, { isInGmail: false }) : null;
  const previewing = Boolean(draft.review);
  const payload = previewing ? reviewPayload(message) : null;
  const ai = presentAi({
    message,
    setup: aiSetupStatus,
    connectionId: aiState.connectionId,
    providerLabel: provider?.label ?? null,
    modelLabel: facts?.modelLabel ?? "",
    accountName: facts?.account ?? "",
    routeLabel: facts && previewing ? facts.route : "",
    routeNotes: facts?.warnings ?? [],
    verified: aiState.verified === true,
    draft,
    payloadText: payload ? JSON.stringify(payload, null, 2) : "",
    notice,
    recovery: draftRecovery?.text ?? null,
  });
  const view = presentPopup({
    connection,
    messages,
    mode,
    sensitivity,
    selectedId,
    ai,
    healthBroken: health?.broken === true,
  });
  empty.hidden = view.emptyHidden;
  empty.textContent = view.emptyText;
  node("local-panel").hidden = report.hidden = view.localHidden;
  field.hidden = view.pickerHidden;
  const sender = node("single-sender");
  sender.hidden = view.senderHidden;
  sender.textContent = view.sender;
  sender.title = view.sender;
  if (
    picker.length !== view.options.length ||
    view.options.some(({ id, label }, index) => picker[index].value !== id || picker[index].text !== label)
  ) {
    picker.replaceChildren(...view.options.map(({ id, label }) => new Option(label, id)));
  }
  if (view.selectedId) picker.value = view.selectedId;
  const local = view.local;
  lastLocal = local;
  controls.hidden = !local || (!local.showCheck && !local.showImport && !local.showScan);
  scanButton.hidden = !local?.showScan;
  checkButton.hidden = !local?.showCheck;
  checkButton.disabled = Boolean(local?.checkDisabled);
  checkButton.textContent = local?.headerMarkKind === "success" ? "Headers retrieved" : "Check headers";
  checkButton.dataset.checked = String(local?.headerMarkKind === "success");
  importButton.hidden = !local?.showImport;
  const headerMark = node("header-mark");
  headerMark.hidden = !local?.showHeaderMark;
  headerMark.dataset.kind = local?.headerMarkKind ?? "";
  headerMark.textContent = local?.headerMarkKind === "loading" ? "" : "✓";
  headerMark.setAttribute(
    "aria-label",
    local?.headerMarkKind === "loading" ? (local?.feedbackText ?? "") : HEADER_CHECKED,
  );
  feedback.dataset.kind = local?.feedbackKind ?? "";
  feedback.textContent = local?.feedbackText ?? "";
  if (focused === checkButton && checkButton.disabled && !feedback.hidden) feedback.focus();
  if (focused === feedback && local?.feedbackKind === "error" && local.showCheck) checkButton.focus();
  node("more-actions").hidden = !local?.checked;
  decision = decisionOn(decision, view.selectedId);
  decisionOffer = {
    trustAction: view.senderAddress || view.result?.trust ? (local?.trustAction ?? null) : null,
    trustEntry: view.result?.trust?.entry ?? "",
    noteLabel: local?.feedback?.text ?? "This looks wrong",
  };
  paintDecision();
  const reportKey = JSON.stringify([
    view.localHidden,
    view.selectedId,
    message?.revision,
    view.sensitivity,
    local?.note,
    health?.broken === true,
  ]);
  if (reportKey !== lastReportKey) {
    lastReportKey = reportKey;
    if (view.localHidden) report.replaceChildren();
    else {
      renderReport(report, view.result, {
        sensitivity: view.sensitivity,
        chips: message?.linkChips,
        healthBroken: health?.broken === true,
        foldDetails: true,
        sender: view.senderAddress ? { name: message?.senderName ?? "", address: view.senderAddress } : null,
      });
      if (local?.note) report.append(element(document, "p", { className: "gpc-note", text: local.note }));
    }
  }
  document.body.dataset.state = view.stage;
  node("empty-help").hidden = !view.offerGmail;
  if (view.stage !== shownStage) {
    shownStage = view.stage;
    const openGmail = node("open-gmail");
    openGmail.hidden = true;
    const asked = ++gmailQuestion;
    if (view.offerGmail) {
      // The tab the popup belongs to is left out: showing it would do nothing.
      chrome.runtime.sendMessage({ type: GMAIL_AVAILABLE, except: tabId }, (yes) => {
        // An answer for an earlier stage would show the button beside a report.
        if (asked === gmailQuestion) openGmail.hidden = yes !== true;
      });
    }
  }
  const opinion = view.ai;
  lastAi = opinion;
  aiPanel.hidden = opinion.panelHidden;
  aiPanel.dataset.state = opinion.phase;
  aiPanel.dataset.phase = opinion.showPreview ? "preview" : opinion.feedbackKind || "ready";
  node("ai-state").textContent = opinion.badge;
  node("ai-state").dataset.connected = String(opinion.connected);
  node("ai-description").textContent = opinion.description;
  aiFeedback.dataset.kind = opinion.feedbackKind;
  aiFeedback.textContent = opinion.feedbackText;
  aiSetup.hidden = !opinion.showSetup;
  aiOpen.hidden = !opinion.showOpen;
  const oneClick = aiState.oneClick === true;
  // One-click keeps the button focusable while a review runs (aria-disabled); the preview flow disables it.
  const openDisabled = oneClick ? false : opinion.openDisabled;
  aiOpen.disabled = openDisabled;
  node("ai-summary-only").hidden = !opinion.showSummaryOnly;
  node("ai-recovery-settings").hidden = !opinion.showRecoverySettings;
  const openView = popupOpenView({
    recovery: Boolean(draftRecovery),
    showOpinion: opinion.showOpinion,
    oneClick,
    loading: opinion.feedbackKind === "loading",
    providerName: provider?.name ?? "",
  });
  aiOpen.textContent = openView.label;
  for (const [name, value] of [
    ["aria-label", openView.ariaLabel],
    ["title", openView.title],
    ["aria-disabled", openView.disabled ? "true" : null],
  ]) {
    if (value) aiOpen.setAttribute(name, value);
    else aiOpen.removeAttribute(name);
  }
  paintSent(opinion.panelHidden || opinion.showPreview ? null : message, opinion.feedbackKind);
  aiOpinion.hidden = !opinion.showOpinion;
  aiOpinion.setAttribute("aria-live", opinion.showPreview ? "off" : "polite");
  const opinionKey = JSON.stringify([message?.id, opinion.review?.requestId, opinion.localLabel, opinion.showPreview]);
  if (lastOpinionKey !== opinionKey) {
    lastOpinionKey = opinionKey;
    aiOpinion.replaceChildren();
    if (opinion.showOpinion) {
      renderAiVerdict(aiOpinion, {
        verdict: opinion.verdict,
        reason: opinion.reason,
        evidence: opinion.evidence,
        localLabel: opinion.localLabel,
        note: opinion.opinionNote,
        review: opinion.review,
        previous: opinion.showPreview,
        animate: displayedRequest !== opinion.review.requestId,
      });
      displayedRequest = opinion.review.requestId;
    }
  }
  aiPreview.hidden = !opinion.showPreview;
  renderConsent(
    node("ai-consent"),
    opinion.showPreview
      ? consentRows({
          includeEmail: Boolean(draft.emailRequestId),
          email: draft.email,
          route: opinion.routeLabel,
          account: opinion.accountName,
        })
      : [],
  );
  const routeNotes = node("ai-route-notes");
  routeNotes.replaceChildren(
    ...opinion.routeNotes.map((text) =>
      Object.assign(document.createElement("p"), { className: "hint", textContent: text }),
    ),
  );
  routeNotes.hidden = opinion.routeNotes.length === 0;
  renderAiDisclosure(node("ai-data-fields"), payload);
  const json = node("ai-payload");
  if (json.textContent !== opinion.payloadText) json.textContent = opinion.payloadText;
  node("ai-send").disabled = opinion.sendDisabled;
  node("ai-send").textContent = draft.emailRequestId
    ? "Send email context for AI review"
    : "Send summary for AI review";
  includeEmail.checked = Boolean(draft.emailRequestId);
  node("ai-email-hint").textContent = includeEmail.checked ? SETTINGS_TIP : "";
  node("ai-email-hint").hidden = !includeEmail.checked;
  node("ai-email-status").textContent =
    headerPhase(message) === "loading"
      ? AI_HEADERS_PENDING
      : draft.emailRequestId && !draft.email
        ? "Preparing the email preview…"
        : draft.email?.truncated
          ? "Long fields were shortened."
          : "";
  readablePreview.paint(draft.email);
  if (focusPreview && opinion.showPreview) includeEmail.focus();
  else if (aiPreview.contains(focused) && aiPreview.hidden && !opinion.panelHidden)
    (!opinion.showOpen || openDisabled ? node("ai-title") : aiOpen).focus();
}

// A review sent in one click: why there was no preview, Cancel while it runs, and afterwards what was sent.
function paintSent(message, kind) {
  const record = message?.aiSent && message.ai?.requestId === message.aiSent.requestId ? message.aiSent : null;
  node("ai-sent").hidden = !record;
  if (!record) return;
  node("ai-sent-note").textContent = sentNote(sentProviderName(record)).text;
  node("ai-stop").hidden = kind !== "loading";
  node("ai-sent-settings").hidden = message.ai.recovery === "settings";
  node("ai-sent-details").hidden = kind === "loading";
  if (sentRequest === record.requestId) return;
  sentRequest = record.requestId;
  if (!sentEmail) {
    sentEmail = createEmailPreview(document);
    node("ai-sent-email").append(sentEmail.details);
  }
  node("ai-sent-details").open = node("ai-sent-raw").open = false;
  renderConsent(
    node("ai-sent-consent"),
    consentRows({ includeEmail: true, email: record.payload.email, route: record.route, account: record.account }),
  );
  sentEmail.paint(record.payload.email);
  node("ai-sent-payload").textContent = JSON.stringify(record.payload, null, 2);
}

function showView(view) {
  connection = "live";
  const selection = chooseSelection(view.messages ?? [], view.latest, {
    id: picker.value,
    latest: publishedLatest,
    locked: selectionLocked || Boolean(draft.review),
  });
  publishedLatest = selection.latest;
  mode = view.mode === "manual" ? "manual" : defaultSettings.mode;
  sensitivity = view.sensitivity === "high" || view.sensitivity === "standard" ? view.sensitivity : "standard";
  messages = view.messages ?? [];
  health = view.health ?? null;
  paint(selection.id);
  paintHealth();
}

function showIdle() {
  health = null;
  paintHealth();
  connection = "idle";
  messages = [];
  paint("");
}

function showLost() {
  health = null;
  paintHealth();
  connection = "lost";
  messages = [];
  publishedLatest = undefined;
  draft = reduceDraft(draft, { type: "tab-lost" });
  paint("");
}

async function followActiveTab() {
  try {
    const attached = await connectToActiveTab();
    if (!attached) {
      showIdle();
      return;
    }
    const { port } = attached;
    tabId = attached.tabId;
    activePort = port;
    port.onMessage.addListener((view) => {
      if (view.type === "ai-stale") {
        if (view.id && view.id !== picker.value) return;
        // The Gmail tab already runs a review for this message: stop waiting and show that one, with no notice.
        if (view.reason === "busy") {
          const next = reduceDraft(draft, { type: "busy", requestId: view.requestId });
          if (next === draft) return;
          draft = next;
          paint(picker.value);
          return;
        }
        const next = reduceDraft(draft, { type: "stale", requestId: view.requestId });
        if (next === draft) return;
        draftRecovery = {
          id: picker.value,
          includeEmail: draft.review ? Boolean(draft.emailRequestId) : draft.submitting.includeEmail,
          text: view.notice ?? (draft.submitting?.oneClick ? ONE_CLICK_COPY.stale : POPUP_COPY.aiStale),
        };
        draft = next;
        paint(picker.value);
      } else if (view.type === "ai-email") {
        const next = reduceDraft(draft, {
          type: "email-arrived",
          id: view.id,
          revision: view.revision,
          requestId: view.requestId,
          email: view.email,
        });
        if (next === draft) return;
        draft = next;
        paint(picker.value);
      } else showView(view);
    });
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      activePort = null;
      if (connection === "live") showLost();
      else showIdle();
    });
  } catch {
    showIdle();
  }
}

picker.addEventListener("change", () => {
  selectionLocked = true;
  paint(picker.value);
});
scanButton.addEventListener("click", () => {
  try {
    activePort?.postMessage({ type: "scan", id: picker.value });
  } catch {
    error.textContent = "Reopen the popup to check this message.";
  }
});
node("open-gmail").addEventListener("click", () => {
  chrome.runtime
    .sendMessage({ type: FOCUS_GMAIL, except: tabId })
    .then((opened) => {
      if (!opened) error.textContent = "Open a Gmail tab and try again.";
    })
    .catch(() => {
      error.textContent = "Could not show the Gmail tab. Switch to it from the tab bar.";
    });
});
function setBusy(control, busy) {
  if (busy) control.setAttribute("aria-disabled", "true");
  else control.removeAttribute("aria-disabled");
}

// Paints the decision row from `decision` and `decisionOffer`; Undo stands in for its button until the selection changes.
function paintDecision() {
  const row = decisionView(decision, decisionOffer.trustAction);
  const { trustAction, trustEntry } = decisionOffer;
  const trustButton = node("trust-sender");
  trustButton.hidden = row.trustHidden;
  setBusy(trustButton, row.trustBusy);
  trustButton.textContent =
    trustAction === "remove"
      ? `Stop trusting ${trustEntry.includes("@") ? trustEntry : "domain " + trustEntry}`
      : "Trust this sender";
  node("trust-hint").hidden = !trustAction;
  node("undo-trust").hidden = row.undoTrustHidden;
  setBusy(node("undo-trust"), row.undoTrustBusy);
  node("note-miss").textContent = decisionOffer.noteLabel;
  node("note-miss").hidden = row.noteHidden;
  setBusy(node("note-miss"), row.noteBusy);
  node("undo-note").hidden = row.undoNoteHidden;
  setBusy(node("undo-note"), row.undoNoteBusy);
  node("decision-status").textContent = row.status;
  node("it-summary").hidden = row.summaryHidden;
  node("it-summary").textContent = row.summary;
}

// Sends one trust request; `pending` is null while another trust request is in flight, and the click does nothing.
async function requestTrust(pending, send, focus) {
  if (!pending) return;
  decision = { ...decision, trust: pending };
  paintDecision();
  const result = await send(pending).catch(() => undefined);
  // The selection changed, so the reply belongs to a row that is gone.
  if (decision.trust !== pending) return;
  decision = { ...decision, ...settleTrust(pending, result) };
  paint(picker.value);
  focus();
}

node("trust-sender").addEventListener("click", () => {
  const message = selectedMessage();
  if (!moveTrust(decision.trust, "saving")) return;
  const removing = message?.result?.trust?.entry;
  const entry = removing || message?.senderAddress;
  if (!entry) {
    decision = { ...decision, status: "This sender address cannot be trusted." };
    paintDecision();
    return;
  }
  void requestTrust(
    moveTrust(decision.trust, "saving", { entry, removing: Boolean(removing) }),
    () => (removing ? removeTrustedSender(entry) : addTrustedSender(entry)),
    () => {
      // Keep keyboard focus on a visible control when Undo replaces this button.
      if (!node("undo-trust").hidden) node("undo-trust").focus();
    },
  );
});
node("undo-trust").addEventListener("click", () => {
  void requestTrust(
    moveTrust(decision.trust, "undoing"),
    ({ entry, restore }) => (restore ? addTrustedSender(entry) : removeTrustedSender(entry)),
    () => {
      if (!node("trust-sender").hidden) node("trust-sender").focus();
    },
  );
});

// Sends one note request; `pending` is null while another note request is in flight, and the click does nothing.
function requestNote(pending, request, verdict, focus) {
  if (!pending) return;
  decision = { ...decision, note: pending };
  paintDecision();
  chrome.runtime.sendMessage(request, (reply) => {
    if (decision.note !== pending) return;
    decision = { ...decision, ...settleNote(pending, reply, verdict) };
    paintDecision();
    focus(decision.note.phase);
  });
}

node("note-miss").addEventListener("click", () => {
  const message = selectedMessage();
  const verdict = presentLocal(message, mode).feedback?.verdict ?? "";
  requestNote(
    moveNote(decision.note, "saving"),
    {
      type: NOTE_MISS,
      codes: message?.result?.findings?.map((finding) => finding.code) ?? [],
      band: message?.result?.label ?? "",
      verdict,
      score: message?.result?.score,
      scoreParts: message?.result?.scoreParts,
    },
    verdict,
    (phase) => {
      if (phase === "saved") node("undo-note").focus();
    },
  );
});
node("undo-note").addEventListener("click", () => {
  const pending = moveNote(decision.note, "undoing");
  if (!pending) return;
  const { at, verdict } = pending;
  requestNote(pending, { type: NOTE_UNDO, at, verdict }, verdict, (phase) => {
    if (phase === "removed") node("note-miss").focus();
  });
});
node("copy-diagnostics").addEventListener("click", () => {
  if (health?.diagnostics)
    copyDiagnostics(health.diagnostics, { status: node("health-status"), output: node("health-diagnostics") });
});
node("report-issue").addEventListener("click", () => {
  if (health?.diagnostics) openIssue(window, health);
});
node("copy-summary").addEventListener("click", () => {
  const message = selectedMessage();
  const summary = itSummary(message?.result, { healthBroken: health?.broken === true });
  decision = { ...decisionOn(decision, message?.id ?? ""), summary };
  paintDecision();
  if (!summary) return;
  const copied = decision;
  const settle = (status) => {
    if (decision.id !== copied.id) return;
    decision = { ...decision, status };
    paintDecision();
  };
  navigator.clipboard
    ?.writeText(summary)
    .then(() => settle("Copied. It lists the band, score, and rule codes."))
    .catch(() => settle("The summary is shown below. Select it to copy."));
});
checkButton.addEventListener("click", () => {
  try {
    activePort?.postMessage({ type: "check-headers", id: picker.value });
  } catch {
    error.textContent = "Reopen the popup to check headers for this message.";
  }
});
importButton.addEventListener("click", () => {
  if (tabId === undefined || !lastLocal?.showImport || !picker.value) return;
  openHeaderImport(tabId, picker.value).catch(() => {
    error.textContent = "Could not open the header import. Reopen the popup and try again.";
  });
});
document.querySelector("#open-settings").addEventListener("click", () => {
  openOptions().catch(() => {
    error.textContent = "Could not open settings. Open them from chrome://extensions.";
  });
});
async function showAiSettings() {
  if (!(await openAiSettings().catch(() => false)))
    error.textContent = "Could not open AI settings. Open Settings from this popup’s header.";
}
aiSetup.addEventListener("click", showAiSettings);
node("ai-recovery-settings").addEventListener("click", showAiSettings);
// Waits while a review is being sent or runs: a preview would replace it.
const reviewRunning = () => lastAi?.phase === "submitting" || lastAi?.phase === "loading";

function startReview(summaryOnly = false) {
  const message = selectedMessage();
  if (!message?.revision || !aiState.connectionId || !activePort || reviewRunning()) return;
  const scope =
    !summaryOnly &&
    (draftRecovery?.id === message.id
      ? draftRecovery.includeEmail
      : (message.aiInterrupted?.includeEmail ?? aiState.includeEmailByDefault !== false));
  const next = reduceDraft(draft, {
    type: "open-preview",
    review: { id: message.id, revision: message.revision, connectionId: aiState.connectionId },
  });
  if (next === draft) return;
  draftRecovery = null;
  draft = next;
  node("ai-raw-preview").open = false;
  node("ai-data-summary").open = false;
  paint(message.id, { focusPreview: true });
  if (scope) requestEmail();
}

// "Send to the AI in one click": the Gmail tab builds and sends the same payload the preview flow would, with the email.
function sendNow() {
  const message = selectedMessage();
  if (
    !message?.revision ||
    !aiState.connectionId ||
    !activePort ||
    reviewRunning() ||
    message.ai?.kind === "loading" ||
    draft.submitting
  )
    return;
  draftRecovery = null;
  const request = {
    id: message.id,
    revision: message.revision,
    connectionId: aiState.connectionId,
    requestId: crypto.randomUUID(),
    includeEmail: true,
    oneClick: true,
  };
  draft = reduceDraft(draft, { type: "send", request });
  try {
    activePort.postMessage({ type: "ai-send-now", ...request });
    paint(message.id);
  } catch {
    draft = reduceDraft(draft, { type: "send-failed" });
    paint(message.id, { notice: POPUP_COPY.aiReopen });
  }
}
aiOpen.addEventListener("click", () => (aiState.oneClick === true ? sendNow() : startReview()));
node("ai-stop").addEventListener("click", () => {
  const message = selectedMessage();
  if (message?.ai?.kind !== "loading") return;
  try {
    activePort?.postMessage({ type: "ai-stop", id: message.id, requestId: message.ai.requestId });
  } catch {
    error.textContent = POPUP_COPY.aiReopen;
  }
  // Focus the heading, never the send button that replaces Cancel.
  node("ai-title").focus();
});
node("ai-sent-settings").addEventListener("click", showAiSettings);
node("ai-summary-only").addEventListener("click", () => startReview(true));
node("ai-send").addEventListener("click", () => {
  const message = selectedMessage();
  if (
    !draft.review ||
    !draftMatches(message, draft.review, aiState.connectionId) ||
    !activePort ||
    !message.aiPayload ||
    headerPhase(message) === "loading" ||
    (draft.emailRequestId && !draft.email)
  )
    return;
  const request = {
    ...draft.review,
    requestId: crypto.randomUUID(),
    expected: JSON.stringify(reviewPayload(message)),
    includeEmail: Boolean(draft.email),
  };
  draft = reduceDraft(draft, { type: "send", request });
  try {
    activePort.postMessage({ type: "ai-send", ...request });
    paint(message.id);
  } catch {
    draftRecovery = { id: message.id, includeEmail: request.includeEmail, text: POPUP_COPY.aiReopen };
    draft = reduceDraft(draft, { type: "send-failed" });
    paint(message.id, { notice: POPUP_COPY.aiReopen });
  }
});
function requestEmail(include = true) {
  draft = reduceDraft(draft, { type: "email-requested", requestId: include ? crypto.randomUUID() : null });
  paint(picker.value);
  if (!draft.review || !draft.emailRequestId) return;
  try {
    activePort.postMessage({
      type: "ai-email",
      id: draft.review.id,
      revision: draft.review.revision,
      requestId: draft.emailRequestId,
    });
  } catch {
    draft = reduceDraft(draft, { type: "email-unsent" });
    paint(picker.value, { notice: POPUP_COPY.aiStale });
  }
}
includeEmail.addEventListener("change", () => requestEmail(includeEmail.checked));
node("ai-cancel").addEventListener("click", () => {
  draft = reduceDraft(draft, { type: "cancel" });
  paint(picker.value);
  aiOpen.focus();
});
watchAiState(
  (next) => {
    draft = reduceDraft(draft, { type: "connection-changed", previous: aiState, next });
    aiState = next;
    aiSetupStatus = "ready";
    paint(picker.value);
  },
  () => {
    draft = reduceDraft(draft, { type: "settings-unreadable" });
    aiState = { connectionId: null };
    aiSetupStatus = "error";
    paint(picker.value);
  },
);
followActiveTab();
