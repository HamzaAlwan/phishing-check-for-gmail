export const REVIEW_COPY = {
  busy: "An AI check is already in progress for this message.",
  disconnected: "The AI connection changed. Check Settings and open a fresh preview.",
  unreadable: "The encrypted token could not be read. Reconnect the provider in Settings.",
  unavailable: "Encrypted storage is not available right now. Try again in a moment.",
  canceled: "The AI check was canceled.",
  stopped: "The review stopped before the model answered. Try again.",
};

export const VERDICTS = {
  "low-risk": "Low risk",
  suspicious: "Suspicious",
  "likely-phishing": "Likely phishing",
  uncertain: "Uncertain",
};

// The kinds of evidence the AI may name. The interface shows these labels, never the model's own words.
export const EVIDENCE = {
  "sender-identity": "Sender identity",
  "link-destination": "Link destination",
  "request-wording": "Request wording",
  attachment: "Attachment",
  authentication: "Authentication",
  "reviewer-instruction": "Instruction to the reviewer",
};

export function reviewGate({ busy = false, aborted = false, revision, expectedRevision } = {}) {
  if (busy) return "busy";
  if (aborted || revision !== expectedRevision) return "disconnected";
  return "open";
}

// The text for a finished review. A missing reply on an address route means the server stopped answering, which the
// message says; the lost extension context keeps its own text because a reload fixes it.
export function reviewFailureText({ response, isContextLost, isAddressRoute, fallback, blocked }) {
  if (response?.error) return response.error;
  if (isContextLost) return blocked;
  return isAddressRoute && response == null ? REVIEW_COPY.stopped : fallback;
}
