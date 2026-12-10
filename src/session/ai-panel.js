import { routeFacts } from "../ai/route-copy.js";
import { SETTINGS_TIP, consentRows } from "../ui/ai-disclosure.js";
import { AI_HEADERS_PENDING, AI_KINDS, headerPhase } from "./check.js";
import { retryLabel } from "./one-click.js";
import { isWarning } from "../settings.js";
import { POPUP_COPY } from "./present.js";

// The inline AI panel in a Gmail message, one phase at a time; the first that applies wins:
//   Phase                       When
//   unavailable                 no AI connection, or no message body (the AI button is hidden)
//   closed                      the panel is not open
//   preview                     open, with a draft waiting to be sent
//   loading                     the review on the current connection is running
//   success, error, canceled    the review on the current connection ended that way
//   ready                       open, none of the above; may carry a notice
export function aiPanelPhase({ available, open, draft, kind }) {
  if (!available) return "unavailable";
  if (!open) return "closed";
  if (draft) return "preview";
  if (AI_KINDS.includes(kind)) return kind;
  return "ready";
}

// The kind of a review, or "" for none and for a kind the views do not know.
export function reviewKindOf(review) {
  return AI_KINDS.includes(review?.kind) ? review.kind : "";
}

// The warnings under the consent rows. The privacy line stays in Settings, so the cloud panel reads as it did.
function routeNotes({ warnings }) {
  return [...new Set(warnings)];
}

// Everything the panel paints, from what the page holds for one message. `review` is the review on the current
// connection; a kind the panel does not know counts as no review.
export function inlineAiView({
  available = true,
  open = false,
  connection = null,
  draft = null,
  review = null,
  notice = "",
  localRisk,
  headerPending = false,
  oneClick = false,
  sentReview = null,
}) {
  const reviewKind = reviewKindOf(review);
  const phase = aiPanelPhase({ available, open, draft, kind: reviewKind });
  const loading = reviewKind === "loading";
  const success = reviewKind === "success";
  const preview = Boolean(draft);
  const sent = open && !preview ? sentReview : null;
  const showRetry = !preview && !loading && open && Boolean(connection);
  const showStop = Boolean(sent) && loading;
  const showSummaryOnly = !preview && review?.recovery === "summary";
  const showSettings = !preview && review?.recovery === "settings";
  const emailChecked = draft?.includeEmail === true;
  // Gmail never holds the address, so the facts are built without one.
  const facts = connection ? routeFacts(connection, { isInGmail: true }) : null;
  return {
    phase,
    reviewKind,
    hidden: !open,
    consentRows:
      draft && facts
        ? consentRows({
            includeEmail: emailChecked,
            email: draft.payload?.email,
            route: facts.route,
            account: facts.account,
          })
        : [],
    consentModel: facts?.modelLabel ?? "",
    routeNotes: facts ? routeNotes(facts) : [],
    // A running review keeps its waiting state; a notice set meanwhile follows the waiting text.
    feedbackKind: loading ? "loading" : notice ? "error" : reviewKind,
    feedbackText: loading ? [POPUP_COPY.aiWaiting, notice].filter(Boolean).join(" ") : notice || (review?.text ?? ""),
    busy: loading,
    // While a new preview is open the previous verdict is repainted, not news: keep it quiet.
    opinionLive: preview ? "off" : "polite",
    showOpinion: success,
    opinionKey: JSON.stringify([reviewKind, review?.requestId, localRisk, preview]),
    opinion: success
      ? {
          verdict: review.opinion.verdict,
          reason: review.opinion.reason,
          evidence: review.opinion.evidence,
          localLabel: localRisk,
          review,
          previous: preview,
          note: review.opinion.verdict === "low-risk" && isWarning(localRisk) ? POPUP_COPY.aiKeepsWarnings : "",
        }
      : null,
    showRetry,
    retryLabel: preview ? "Review data again" : retryLabel({ kind: reviewKind, oneClick }),
    sent,
    showStop,
    // An error that already offers Open AI settings does not get a second link to it.
    showSentSettings: review?.recovery !== "settings",
    // The disclosure of what was sent appears once the answer, an error or a cancel is in.
    showSentInspect: !loading,
    showSummaryOnly,
    showSettings,
    showRecovery: showStop || showRetry || showSummaryOnly || showSettings,
    showPreview: preview,
    emailChecked,
    sendLabel: emailChecked ? "Send email context for AI review" : "Send summary for AI review",
    sendDisabled: Boolean(headerPending),
    sendStatus: preview && headerPending ? AI_HEADERS_PENDING : "",
    json: preview ? JSON.stringify(draft.payload, null, 2) : "",
    hint: emailChecked ? SETTINGS_TIP : "",
    email: draft?.payload?.email,
    payload: draft?.payload,
    closeDisclosures: !preview,
  };
}

// The Gmail tab's refusal of a popup's `ai-send` or `ai-send-now`. `reason: "busy"` only while a review on the
// request's own connection runs for the message: the popup then stops waiting and shows that review. Any other
// refusal, a review on another connection included, is a plain `ai-stale`, and the popup says the message changed.
export function staleReply(request, { ai = null, notice = "" } = {}) {
  const busy = ai?.kind === "loading" && ai.connectionId === request.connectionId;
  return {
    type: "ai-stale",
    id: request.id,
    requestId: request.requestId,
    ...(busy ? { reason: "busy" } : notice && { notice }),
  };
}

// The panel's notice after a reducer step: a review that ends shows its own text, and the header-pending notice
// ends with the header check.
export function noticeAfter(notice, before, after, event) {
  if (!notice) return notice;
  if (event.type === "ai-finish" || event.type === "ai-cancel") return "";
  if (notice === AI_HEADERS_PENDING && headerPhase(before) === "loading" && headerPhase(after) !== "loading") return "";
  return notice;
}
