import { presentResult, presentedLabel } from "../ui/guidance.js";
import { AI_INTERRUPTED, AI_KINDS, headerPhase } from "./check.js";
import { routeLine } from "../ui/ai-disclosure.js";
import { LABELS, UNVOUCHED_LABEL, isChecked, isWarning, shownLabel } from "../settings.js";
export const POPUP_COPY = {
  looking: "Looking for an open Gmail message…",
  idle: "Open a Gmail message to see its check here.",
  lost: "This popup lost the Gmail page. Close it and open it again.",
  waiting: "Waiting for the Gmail message to load.",
  manual: "Open the message body, then use Check this message.",
  aiChoose: "AI is off. Set it up in Settings.",
  aiWaiting: "Waiting for the AI review…",
  aiKeepsWarnings: "The local check found warnings. This opinion doesn’t remove them.",
  aiStale: "The message changed. Open a fresh preview.",
  aiReopen: "Reopen the popup to review this message.",
};

export const IMPORT_COPY = {
  reviewing: "Reviewing headers…",
  applying: "Importing headers…",
  done: "Headers imported. Return to Gmail to see the updated check.",
  canceled: "Import canceled. Open a new import from Gmail to start again.",
  lost: "The selected message changed. Open a new import from its check.",
  nextStep: "Return to the message in Gmail and choose Import Gmail headers again.",
  confirm: "Tick the box above to import.",
  sourceGone: "The selected Gmail message is no longer open. Close this tab and open the message in Gmail.",
};

const AI_REVIEW_LABELS = { loading: "Reviewing…", success: "Reviewed", error: "Review failed" };
const AI_SETUP_LABELS = { loading: "Checking…", error: "Unavailable", ready: "Off" };

export function createImportSession() {
  return { name: "connecting", senderName: "" };
}

const SEVERITY = { [LABELS.likely]: 2, [LABELS.suspicious]: 1 };

// The worst warning in the thread, the first of its kind, or nothing when no message carries a warning.
function worstMessage(messages) {
  let worst = null;
  for (const message of messages) {
    const rank = SEVERITY[message.result?.label] ?? 0;
    if (rank > (SEVERITY[worst?.result?.label] ?? 0)) worst = message;
  }
  return worst;
}

export function chooseSelection(messages, latest, previous) {
  const preferred = !previous.locked && latest && latest !== previous.latest ? latest : previous.id;
  // Until the user picks a message, a thread opens on its worst warning.
  const unchosen = !previous.locked && !messages.some(({ id }) => id === previous.id);
  const selectedId = messages.some(({ id }) => id === preferred)
    ? preferred
    : ((unchosen ? worstMessage(messages)?.id : undefined) ??
      messages.find(({ id }) => id === latest)?.id ??
      messages.at(-1)?.id ??
      "");
  return { id: selectedId, latest };
}

export const SHORT_LABELS = {
  [LABELS.safe]: "No strong signs",
  [UNVOUCHED_LABEL]: "New sender",
  [LABELS.unable]: "Unable to check",
};

// Trusting a sender whose identity is in doubt would also make it a reference name for the own-domain look-alike check.
const IDENTITY_DOUBT = new Set([
  "sender-lookalike",
  "sender-brand-mismatch",
  "sender-free-mail",
  "sender-brand-regional",
  "sender-own-organization",
  "sender-own-address",
]);

export function presentLocal(message, mode) {
  const checked = isChecked(message?.result);
  const header = headerPhase(message);
  const showScan = mode === "manual" && !message?.result && Boolean(message?.canCheck);
  return {
    note: message?.result || showScan ? "" : mode === "automatic" ? POPUP_COPY.waiting : POPUP_COPY.manual,
    showScan,
    // As in the banner, the paste import is offered only after the header check failed.
    showImport: Boolean(message?.canImport) && header === "error",
    showCheck: Boolean(message?.canCheck),
    checkDisabled: header === "loading" || header === "success",
    showHeaderMark: header === "loading",
    headerMarkKind: header === "loading" || header === "success" ? header : "",
    feedbackKind: header === "idle" ? "" : header,
    feedbackText: message?.headerStatus?.text ?? "",
    checked,
    trustAction: message?.result?.trust
      ? "remove"
      : checked &&
          message.result.label !== LABELS.likely &&
          !(message.result.findings ?? []).some(({ code }) => IDENTITY_DOUBT.has(code))
        ? "add"
        : null,
    feedback: !checked
      ? null
      : message.result.label === LABELS.safe
        ? { verdict: "missed", text: "Missed phishing" }
        : { verdict: "false-alarm", text: "False alarm" },
  };
}

export function draftMatches(message, expected, connectionId) {
  return (
    message?.id === expected.id && message.revision === expected.revision && connectionId === expected.connectionId
  );
}

export function emptyDraft() {
  return { review: null, submitting: null, emailRequestId: null, email: null };
}

export function retainDraft(draft, previous, next) {
  if (previous.connectionId === next.connectionId) return draft;
  return { ...emptyDraft(), submitting: draft.submitting };
}

export function reconcileDraft(message, draft, connectionId) {
  const review = draft.review && draftMatches(message, draft.review, connectionId) ? draft.review : null;
  const pending =
    draft.submitting &&
    draftMatches(message, draft.submitting, connectionId) &&
    message?.ai?.requestId !== draft.submitting.requestId;
  return {
    review,
    submitting: pending ? draft.submitting : null,
    emailRequestId: review ? (draft.emailRequestId ?? null) : null,
    email: review ? (draft.email ?? null) : null,
  };
}

const isEmptyDraft = (draft) => !draft.review && !draft.submitting && !draft.emailRequestId && !draft.email;
const sameDraft = (a, b) =>
  a.review === b.review &&
  a.submitting === b.submitting &&
  a.emailRequestId === b.emailRequestId &&
  a.email === b.email;

// The popup's review draft. Each kind of write in src/popup.js is one event; an event that is illegal in the current
// draft returns the same object.
//   Event                From                         To
//   open-preview         empty or preview             preview of `review` (never while submitting)
//   email-requested      preview                      preview waiting for the email (or without it: requestId null)
//   email-arrived        preview waiting for it       preview with the email
//   email-unsent         preview waiting for it       preview without the email
//   send                 empty or preview             submitting `request`
//   send-failed          submitting                   empty
//   reconcile            any                          what still matches the message (echoed or stale parts drop)
//   cancel               preview                      empty (keeps a submitting request)
//   stale                preview or submitting        empty, when the reply names this draft's request
//   busy                 submitting                   empty: the tab already runs a review for this message
//   connection-changed   any                          empty but a submitting request, on a new connection
//   settings-unreadable  any                          empty
//   tab-lost             any                          empty
export function reduceDraft(draft, event) {
  switch (event.type) {
    case "open-preview":
      if (draft.submitting) return draft;
      return { ...emptyDraft(), review: event.review };
    case "email-requested":
      if (!draft.review) return draft;
      return { ...draft, emailRequestId: event.requestId ?? null, email: null };
    case "email-arrived":
      if (
        !draft.review ||
        event.id !== draft.review.id ||
        event.revision !== draft.review.revision ||
        event.requestId !== draft.emailRequestId
      )
        return draft;
      return { ...draft, email: event.email };
    case "email-unsent":
      if (!draft.review || !draft.emailRequestId) return draft;
      return { ...draft, emailRequestId: null };
    case "send":
      if (draft.submitting) return draft;
      return { ...emptyDraft(), submitting: event.request };
    case "send-failed":
      if (!draft.submitting) return draft;
      return emptyDraft();
    case "reconcile": {
      const next = reconcileDraft(event.message, draft, event.connectionId);
      return sameDraft(next, draft) ? draft : next;
    }
    case "cancel":
      if (!draft.review) return draft;
      return { ...emptyDraft(), submitting: draft.submitting };
    case "stale": {
      if (!(draft.review ?? draft.submitting)) return draft;
      if (event.requestId && ![draft.emailRequestId, draft.submitting?.requestId].includes(event.requestId))
        return draft;
      return emptyDraft();
    }
    case "busy":
      if (!draft.submitting || draft.submitting.requestId !== event.requestId) return draft;
      return { ...draft, submitting: null };
    case "connection-changed":
      return retainDraft(draft, event.previous, event.next);
    case "settings-unreadable":
    case "tab-lost":
      return isEmptyDraft(draft) ? draft : emptyDraft();
    default:
      return draft;
  }
}

// The popup's AI panel; the first phase that applies wins (src/popup.js paints it; aiPanel.dataset.state mirrors it):
//   Phase        When
//   hidden       the selected message has no local result
//   setup        no AI connection (checking, off or unavailable)
//   preview      a draft review is open
//   submitting   a review was sent and the Gmail tab has not echoed it yet
//   loading      the review on the current connection is running
//   recovery     a notice says why the last draft or send ended
//   interrupted  the Gmail tab cancelled a running review because the message changed
//   success, error, canceled   the review on the current connection ended that way
//   ready        connected, nothing of the above
export function aiPhase({ message, connectionId, providerLabel, draft, notice = null, recovery = null }) {
  if (!isChecked(message?.result)) return "hidden";
  if (!providerLabel) return "setup";
  if (draft.review) return "preview";
  if (draft.submitting) return "submitting";
  const remote = connectionId && message.ai?.connectionId === connectionId ? message.ai : null;
  if (remote?.kind === "loading") return "loading";
  if (notice != null || recovery != null) return "recovery";
  if (message.aiInterrupted && !message.ai) return "interrupted";
  if (AI_KINDS.includes(remote?.kind)) return remote.kind;
  return "ready";
}

export function presentAi({
  message,
  setup,
  connectionId,
  providerLabel,
  modelLabel,
  accountName,
  routeLabel,
  routeNotes = [],
  draft,
  payloadText = "",
  notice = null,
  recovery = null,
  verified = false,
}) {
  const phase = aiPhase({ message, connectionId, providerLabel, draft, notice, recovery });
  const remote = connectionId && message?.ai?.connectionId === connectionId ? message.ai : null;
  const kind = draft.submitting ? "loading" : (remote?.kind ?? "");
  const connected = Boolean(providerLabel);
  const showPreview = Boolean(draft.review);
  const interrupted = !showPreview && Boolean(message?.aiInterrupted) && !message.ai;
  const shownNotice = notice ?? recovery ?? (interrupted ? AI_INTERRUPTED : null);
  // The recovery actions belong to the review on the current connection, like its text, and wait while a send runs.
  const recoverable = phase !== "preview" && phase !== "submitting" && phase !== "hidden";
  return {
    phase,
    panelHidden: phase === "hidden",
    showSummaryOnly: recoverable && remote?.recovery === "summary",
    showRecoverySettings: recoverable && remote?.recovery === "settings",
    badge: connected ? (AI_REVIEW_LABELS[kind] ?? (verified ? "Ready" : "Credential saved")) : AI_SETUP_LABELS[setup],
    connected,
    description: connected ? `${providerLabel} with ${modelLabel}` : POPUP_COPY.aiChoose,
    feedbackKind: kind,
    feedbackText: shownNotice ?? (kind === "loading" ? POPUP_COPY.aiWaiting : (remote?.text ?? "")),
    showSetup: !connected && setup !== "loading",
    showOpen: Boolean(connectionId) && !showPreview,
    openDisabled: kind === "loading",
    showOpinion: kind === "success",
    verdict: kind === "success" ? remote.opinion.verdict : "",
    reason: kind === "success" ? remote.opinion.reason : "",
    // A review stored before the evidence list existed has none.
    evidence: kind === "success" ? (remote.opinion.evidence ?? []) : [],
    review: kind === "success" ? remote : null,
    localLabel: shownLabel(message?.result),
    opinionNote:
      kind === "success" && remote.opinion.verdict === "low-risk" && isWarning(message?.result?.label)
        ? POPUP_COPY.aiKeepsWarnings
        : "",
    showPreview,
    route: showPreview ? routeLine(routeLabel, accountName) : "",
    routeLabel: showPreview ? routeLabel : "",
    accountName: showPreview ? accountName : "",
    // The same warnings the Gmail panel shows (src/session/ai-panel.js), so the popup does not hide where the email goes.
    routeNotes: showPreview ? [...new Set(routeNotes)] : [],
    payloadText: showPreview ? payloadText : "",
    sendDisabled:
      showPreview &&
      (!payloadText || headerPhase(message) === "loading" || Boolean(draft.emailRequestId && !draft.email)),
  };
}

// The popup's stage, from its connection to the Gmail tab (src/popup.js; document.body.dataset.state mirrors it):
//   Stage    When                                           Shows
//   looking  the popup is still attaching to the active tab  the looking text
//   idle     no Gmail tab answered, or it left before a view the idle text, the help line, Show the Gmail tab*
//   lost     the Gmail tab left after it sent a view         the lost text, the help line, Show the Gmail tab*
//   empty    the Gmail tab is attached but has no message    the idle text, the help line, Show the Gmail tab*
//   report   the Gmail tab sent at least one message        the picker, the report, the decision row, AI
// * only when the background answers gmail-available with true; the popup asks once per stage.
// `idle` and `lost` are final: the popup never reconnects.
export const POPUP_STAGES = ["looking", "idle", "lost", "empty", "report"];

export function popupStage(connection, messages) {
  if (connection === "live") return messages.length > 0 ? "report" : "empty";
  return connection === "looking" || connection === "lost" ? connection : "idle";
}

const STAGE_TEXT = {
  looking: POPUP_COPY.looking,
  idle: POPUP_COPY.idle,
  lost: POPUP_COPY.lost,
  empty: POPUP_COPY.idle,
};

export function presentPopup({
  connection,
  messages,
  mode,
  sensitivity = "standard",
  selectedId,
  ai,
  healthBroken = false,
}) {
  const stage = popupStage(connection, messages);
  const visible = stage === "report";
  const selected = visible ? messages.find(({ id }) => id === selectedId) : undefined;
  const sender = visible && messages.length === 1 ? (messages[0].senderName ?? "") : "";
  return {
    stage,
    emptyHidden: visible,
    emptyText: STAGE_TEXT[stage] ?? "",
    // The help line and the question whether a Gmail tab can be shown.
    offerGmail: stage === "idle" || stage === "lost" || stage === "empty",
    localHidden: !visible,
    pickerHidden: !visible || messages.length < 2,
    // "3 · Likely phishing · PayPal Support": number, the label as displayed (shortened), sender.
    options: visible
      ? messages.map(({ id, senderName, senderAddress, result }, index) => {
          const shown = presentedLabel(result, { healthBroken });
          const isShortened = isChecked(result) && shown !== LABELS.unable;
          const verdict = (isShortened && SHORT_LABELS[shown]) || presentResult(result, { healthBroken }).displayLabel;
          const sender = senderName || senderAddress;
          return { id, label: [String(index + 1), verdict, sender].filter(Boolean).join(" · ") };
        })
      : [],
    selectedId: visible ? (selected?.id ?? "") : "",
    senderHidden: !sender,
    sender,
    senderAddress: visible ? (selected?.senderAddress ?? "") : "",
    sensitivity: sensitivity === "high" ? sensitivity : "standard",
    local: visible ? presentLocal(selected, mode) : null,
    result: visible ? (selected?.result ?? null) : null,
    ai: visible ? ai : { ...ai, panelHidden: true, showPreview: false, showOpen: false, showOpinion: false },
  };
}

function keepSender(session, next) {
  if (next === session) return session;
  return {
    senderName: session.senderName,
    ...(session.senderAddress && { senderAddress: session.senderAddress }),
    ...(session.senderDate && { senderDate: session.senderDate }),
    ...next,
  };
}

// How long a request to the Gmail tab waits for its answer: the header fetch (src/content.js) and a Cancel clicked
// while importing (the import page, src/headers.js).
export const GMAIL_ANSWER_LIMIT_MS = 8000;

// A Cancel clicked while importing waits for Gmail's answer; the import page runs a timer of GMAIL_ANSWER_LIMIT_MS
// exactly while this holds, and sends `cancel-timeout` when it runs out.
export function awaitingCancelAnswer(session) {
  return session.name === "applying" && session.cancelRequested === true;
}

export function reduceImport(session, event) {
  switch (event.type) {
    case "ready":
      if (session.name !== "connecting") return session;
      return keepSender(session, {
        name: "ready",
        senderName: typeof event.senderName === "string" ? event.senderName : "",
        ...(event.senderAddress && { senderAddress: event.senderAddress }),
        ...(event.senderDate && { senderDate: event.senderDate }),
      });
    case "inspect":
      if (session.name !== "ready" && !(session.name === "rejected" && !session.terminal)) return session;
      return keepSender(session, { name: "reviewing" });
    case "preview":
      if (session.name !== "reviewing" || !event.headers) return session;
      return keepSender(session, {
        name: "preview",
        headers: event.headers,
        confirmed: event.headers.binding !== "weak",
      });
    case "confirm":
      if (session.name !== "preview" || session.headers.binding !== "weak") return session;
      return keepSender(session, { ...session, confirmed: event.checked === true });
    case "commit":
      if (session.name !== "preview" || !session.confirmed) return session;
      return keepSender(session, { ...session, name: "applying" });
    case "done":
      if (session.name !== "applying") return session;
      return keepSender(session, { name: "done" });
    // After the import, Return to Gmail found no Gmail tab showing the message.
    case "source-gone":
      if (session.name !== "done" || session.sourceGone) return session;
      return keepSender(session, { name: "done", sourceGone: true });
    case "error":
      if (session.name === "done" || session.name === "canceled" || session.name === "lost") return session;
      // Gmail did not apply the import, so a Cancel clicked while importing now stands.
      if (session.cancelRequested) return keepSender(session, { name: "canceled" });
      return keepSender(session, {
        name: "rejected",
        message: typeof event.message === "string" ? event.message : "",
        terminal: event.terminal === true,
      });
    // Gmail applies a commit as soon as it arrives, so a Cancel while applying is only a request: the session stays
    // applying until Gmail answers. `done` means the import was applied and wins; an `error` means it was not, and the
    // cancel then stands. A lost connection leaves the outcome unknown and never reads as canceled.
    case "cancel":
      if (session.name === "done" || session.name === "canceled" || session.cancelRequested) return session;
      if (session.name === "applying") return keepSender(session, { ...session, cancelRequested: true });
      return keepSender(session, { name: "canceled" });
    // Gmail gave no answer to the cancel request in time: the outcome is unknown, so the page reads as lost, and an
    // answer that comes later is ignored (`done` and `error` do not apply to a lost session).
    case "cancel-timeout":
      if (!awaitingCancelAnswer(session)) return session;
      return keepSender(session, { name: "lost" });
    case "lost":
      if (session.name === "done" || session.name === "canceled") return session;
      return keepSender(session, { name: "lost" });
    default:
      return session;
  }
}

export function importChrome(session) {
  const previewing = session.name === "preview" || session.name === "applying";
  const terminal =
    session.name === "done" ||
    session.name === "canceled" ||
    session.name === "lost" ||
    (session.name === "rejected" && session.terminal);
  const weak = previewing && session.headers.binding === "weak";
  const status =
    {
      reviewing: IMPORT_COPY.reviewing,
      applying: IMPORT_COPY.applying,
      done: session.sourceGone ? IMPORT_COPY.sourceGone : IMPORT_COPY.done,
      canceled: IMPORT_COPY.canceled,
      lost: IMPORT_COPY.lost,
      rejected: session.message,
    }[session.name] ?? "";
  const sender = [
    session.senderName,
    session.senderAddress === session.senderName ? "" : session.senderAddress,
    session.senderDate ? new Date(session.senderDate).toLocaleString() : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    status,
    senderText: sender
      ? "Selected message from " + sender
      : session.name === "connecting"
        ? ""
        : "Selected Gmail message",
    formHidden: previewing || terminal,
    fieldsDisabled:
      previewing || terminal || (session.name !== "ready" && !(session.name === "rejected" && !session.terminal)),
    previewHidden: !previewing,
    confirmHidden: !weak,
    confirmed: previewing ? session.confirmed : false,
    applyDisabled: session.name !== "preview" || !session.confirmed,
    headers: previewing ? session.headers : null,
    closeVisible: terminal,
    nextStep: session.name === "lost" || (session.name === "rejected" && session.terminal) ? IMPORT_COPY.nextStep : "",
  };
}
