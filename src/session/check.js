import { LABELS, STATUS } from "../settings.js";

export const HEADER_CHECKING = "Checking headers…";
export const HEADER_CHECKED = "Headers retrieved.";
export const AI_FAILED = "AI review didn’t finish. Your local check is still available.";
export const AI_HEADERS_PENDING = "Wait for the header check to finish before sending.";
export const AI_INTERRUPTED =
  "The message details changed after the review started. Check the updated data and your provider’s usage before sending again.";

// The header fetch's error kinds. loadGmailHeaders (src/providers/gmail-original.js) returns the status "loaded",
// "refused", "unreadable", "unreachable" (no usable answer from Gmail) or "missing-message"; "unreadable" and
// "unreachable" have no entry here and are shown as `unread`, the default.
const HEADER_ERRORS = {
  "missing-message": "This Gmail view didn’t expose a message ID. Reopen the message or choose Import Gmail headers.",
  refused: "Gmail denied access to the original. Use More → Show original in Gmail, then choose Import Gmail headers.",
  timeout: "Gmail took too long. Try again or import the headers manually.",
  unverified: "The headers couldn’t be verified for this message. Try again or choose Import Gmail headers.",
  "missing-sender": "The sender address is unavailable. Reopen this Gmail message and try again.",
  "import-tab": "Couldn’t open the import tab. Try Import Gmail headers in the extension popup.",
  unread: "Gmail didn’t provide readable headers. Try again or choose Import Gmail headers.",
};

export function headerErrorText(kind) {
  return HEADER_ERRORS[kind] ?? HEADER_ERRORS.unread;
}

// Runs the check of one message. A check that throws must not stop the page's pass over the other messages: that
// message gets the unavailable result, so its banner says "Unable to check". `failed` tells this apart from a message
// that could not be read; the page counts it for the diagnostics (recordCheckFailure in session/health.js).
export function analyzeSafely(analyze, snapshot, options) {
  try {
    return analyze(snapshot, options);
  } catch {
    return { status: STATUS.unavailable, score: null, label: LABELS.unable, coverage: [], findings: [], failed: true };
  }
}

export function evidenceOf(snapshot) {
  return JSON.stringify(snapshot);
}

export function autoHeadersEnabled(preferences) {
  return preferences.mode === "automatic" && preferences.autoHeaders === true;
}

// Every kind a review in `check.ai` can have.
export const AI_KINDS = ["loading", "success", "error", "canceled"];

const HEADER_PHASES = new Set(["loading", "success", "error"]);

// The header check of one message: "idle", "loading", "success" or "error". The only way other code asks about it;
// the request itself is read only to drop a stale fetch result and by the auto latch.
export function headerPhase(check) {
  const kind = check?.headerStatus?.kind;
  return HEADER_PHASES.has(kind) ? kind : "idle";
}

export function createCheck() {
  return {
    revision: null,
    snapshot: null,
    evidence: null,
    result: null,
    headers: null,
    // Header fetch, per message:
    //   From              Event                                         To
    //   idle              header-begin (click, popup, auto latch)       loading
    //   loading           header-result with a success status           success
    //   loading           header-result with an error status            error
    //   loading           header-result with no status (superseded, or  idle
    //                     a failed automatic check, which stays quiet)
    //   loading           import-headers                                idle, fetch aborted
    //   loading           clear, release-auto (automatic request)       idle, fetch aborted
    //   loading           header-end (a thrown error)                   idle
    //   success or error  clear or import-headers                       idle
    //   not loading       header-error (the import tab did not open)    error
    //   loading           header-error                                  loading, unchanged
    // Invariant: headerRequest is set exactly when headerPhase is "loading".
    headerStatus: null,
    headerRequest: null,
    autoHeaderSender: undefined,
    ai: null,
  };
}

export function readCheck(state) {
  return {
    revision: state.revision ?? null,
    snapshot: state.snapshot ?? null,
    evidence: state.evidence ?? null,
    result: state.result ?? null,
    headers: state.headers ?? null,
    headerStatus: state.headerStatus ?? null,
    headerRequest: state.headerRequest
      ? { id: state.headerRequest.id, automatic: state.headerRequest.automatic === true }
      : null,
    autoHeaderSender: state.autoHeaderSender,
    ai: state.ai ?? null,
  };
}

// The check record of one message, applied by `commit` in src/content.js. An event that does not apply returns the
// same object: that is how a late async answer (a header fetch, an AI reply) is ignored, and `checkEffects` then
// reports no change.
//   Result        When
//   unchecked     `result` null: nothing scored yet, or after `clear`
//   checked       `result.status` STATUS.checked (src/settings.js)
//   unavailable   `result.status` STATUS.unavailable: the message could not be read (src/detection/analyze.js)
// Invariants: `score` sets `revision`, `snapshot`, `evidence` and `result` together; `headers` survive a rescore and
// drop on `clear`; `autoHeaderSender` survives `clear`; the header fetch and the AI review follow the tables in
// createCheck and src/session/ai-panel.js.
export function reduceCheck(check, event) {
  switch (event.type) {
    case "score":
      return {
        ...check,
        ai: event.keepAi ? check.ai : null,
        revision: event.revision,
        snapshot: event.snapshot,
        evidence: evidenceOf(event.snapshot),
        result: event.result,
      };
    case "clear":
      if (
        !check.revision &&
        !check.snapshot &&
        !check.result &&
        !check.headers &&
        !check.headerRequest &&
        !check.headerStatus &&
        !check.ai
      ) {
        return check;
      }
      return { ...createCheck(), autoHeaderSender: check.autoHeaderSender };
    case "set-headers":
      return { ...check, headers: event.headers };
    // A status without a fetch (an error found before one starts); a running fetch ends only with its result.
    case "header-status":
      if (check.headerStatus === event.status || check.headerRequest || event.status?.kind === "loading") return check;
      return { ...check, headerStatus: event.status };
    // An error status from outside the fetch (the import tab did not open). Not applied while a fetch runs: replacing
    // the loading status would break the invariant above, and the fetch's own end decides what to show. A success
    // means the import is no longer needed; a failure shows its own error, which offers the import again.
    case "header-error":
      if (event.status?.kind !== "error" || check.headerRequest) return check;
      return check.headerStatus === event.status ? check : { ...check, headerStatus: event.status };
    case "header-begin":
      if (check.headerRequest) return check;
      return {
        ...check,
        headerRequest: { id: event.id, automatic: event.automatic === true },
        headerStatus: { kind: "loading", text: HEADER_CHECKING, ...(event.automatic === true && { automatic: true }) },
      };
    // The final status, the headers on success, and the end of the request, in one step.
    case "header-result":
      if (check.headerRequest?.id !== event.id) return check;
      return {
        ...check,
        ...(event.headers && { headers: event.headers }),
        headerStatus: event.status ?? null,
        headerRequest: null,
      };
    // Safety net for a fetch that ended without a result: no loading status stays behind.
    case "header-end":
      if (check.headerRequest?.id !== event.id) return check;
      return {
        ...check,
        headerRequest: null,
        headerStatus: check.headerStatus?.kind === "loading" ? null : check.headerStatus,
      };
    case "import-headers":
      return { ...check, headers: event.headers, headerRequest: null, headerStatus: null };
    case "latch-auto":
      return { ...check, autoHeaderSender: event.address };
    case "release-auto": {
      const automatic = check.headerRequest?.automatic === true;
      if (check.autoHeaderSender === undefined && !automatic) return check;
      return {
        ...check,
        autoHeaderSender: undefined,
        headerRequest: automatic ? null : check.headerRequest,
        headerStatus: automatic ? null : check.headerStatus,
      };
    }
    case "ai-begin":
      if (check.ai?.kind === "loading") return check;
      return {
        ...check,
        ai: {
          kind: "loading",
          connectionId: event.connectionId,
          requestId: event.requestId,
          includeEmail: event.includeEmail === true,
          startedAt: event.startedAt,
        },
      };
    case "ai-finish": {
      if (
        check.ai?.kind !== "loading" ||
        check.ai.requestId !== event.requestId ||
        check.ai.connectionId !== event.connectionId
      )
        return check;
      const { includeEmail, startedAt } = check.ai;
      const metadata = {
        connectionId: event.connectionId,
        requestId: event.requestId,
        includeEmail,
        startedAt,
      };
      return {
        ...check,
        ai: event.opinion
          ? { kind: "success", opinion: event.opinion, ...metadata }
          : { kind: "error", text: event.text, recovery: event.recovery, ...metadata },
      };
    }
    // The user stopped a pending review: no verdict will be shown for it, and a late answer is dropped.
    case "ai-cancel":
      if (
        check.ai?.kind !== "loading" ||
        check.ai.requestId !== event.requestId ||
        check.ai.connectionId !== event.connectionId
      )
        return check;
      return { ...check, ai: { ...check.ai, kind: "canceled", text: event.text } };
    default:
      return check;
  }
}

export function checkEffects(before, after, event) {
  const requestChanged = Boolean(before.headerRequest) && before.headerRequest.id !== after.headerRequest?.id;
  const ended = event.type === "header-end" || event.type === "header-result";
  return {
    cancelAi: before.ai?.kind === "loading" && after.ai?.requestId !== before.ai.requestId,
    abortHeaderId: requestChanged && !ended ? before.headerRequest.id : null,
    dropHeaderId: ended && requestChanged ? before.headerRequest.id : null,
    headerChanged:
      before.headerStatus !== after.headerStatus ||
      before.snapshot?.sender?.address !== after.snapshot?.sender?.address,
    reportChanged: before.result !== after.result,
  };
}

export function releaseEffects(check) {
  return {
    abortHeaderId: check.headerRequest?.id ?? null,
    cancelAi: check.ai?.kind === "loading",
  };
}

export function headerFetchResult(check, requestId, previousHeaders) {
  if (check.headerRequest?.id !== requestId) return "dropped";
  if (check.headers !== previousHeaders) return "superseded";
  return "current";
}

export function messageRemains(attached, current, hostConnected) {
  return (
    Boolean(current) &&
    current.id === attached.id &&
    current.legacyId === attached.legacyId &&
    current.body === attached.body &&
    hostConnected
  );
}

export function rescorePlan(check, { mode, body, messageId, evidence, senderAddress }) {
  if (!(check.result || (mode === "automatic" && body)) || check.evidence === evidence) return "keep";
  const sameSender = Boolean(senderAddress) && senderAddress === check.snapshot?.sender?.address;
  const clear = Boolean(check.result) && (mode !== "automatic" || !messageId || !sameSender);
  const score = mode === "automatic" && body;
  if (clear && score) return "replace";
  if (clear) return "clear";
  if (score) return "score";
  return "keep";
}

export function shouldLatchAutoHeader(check, { enabled, address, messageId }) {
  return (
    enabled &&
    Boolean(address) &&
    Boolean(messageId) &&
    check.autoHeaderSender !== address &&
    !check.headers &&
    !check.headerRequest
  );
}

export function stageImport(proposal) {
  return {
    evidence: proposal.evidence,
    token: proposal.token,
    headers: proposal.headers,
    previous: proposal.previous,
  };
}

export function decideImport(pending, attempt) {
  if (
    !pending ||
    pending.evidence !== attempt.evidence ||
    pending.token !== attempt.token ||
    pending.previous !== attempt.previous
  ) {
    return { name: "stale" };
  }
  if (pending.headers.binding === "weak" && attempt.confirmWeak !== true) return { name: "hold" };
  return { name: "apply", headers: pending.headers };
}
