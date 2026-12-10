import { consentRows } from "../ui/ai-disclosure.js";
import { isAddressRoute } from "../ai/providers.js";
import { checkAddress, isCloudModel } from "../ai/address.js";

// "Send to the AI in one click": a standing, per-device choice to send a review without the preview step.
// The consent record names the provider (and, for an address route, the origin) it was given for; it counts only while
// that connection is the live one.
export const ONE_CLICK_COPY = {
  label: "Send to the AI in one click",
  send: "Send for AI review",
  pending: "AI review in progress",
  canceled: "AI review canceled. The provider may already have received the email.",
  off: "One-click sending is off. Choose Review with AI to see a preview first.",
  needsProvider: "Connect an AI provider above to turn this on.",
  alwaysEmail: "One-click reviews always include the email.",
  stale: "The message changed. Choose Send for AI review to send the updated data.",
  whatWasSent: "What was sent",
  dataSent: "Data sent (JSON)",
};

// The consent record names the provider, and for an address route also the origin the user confirmed. A cloud record
// has no origin: its host is fixed by the provider, so records saved before the address routes keep working.
function covers(record, { provider, origin } = {}) {
  if (!provider || typeof record?.provider !== "string" || record.provider !== provider) return false;
  if (!isAddressRoute(provider)) return true;
  return typeof record.origin === "string" && record.origin === origin;
}

export function oneClickActive(record, connection) {
  return covers(record, connection);
}

// The record Settings stores when the user confirms one-click for the live connection (`state` is the AI state). An
// address route names the origin from the saved address, never from what is typed in the field now. A cloud record stays
// `{ provider }`: its host is fixed.
export function oneClickRecord({ provider, address }) {
  if (!isAddressRoute(provider)) return { provider };
  const checked = checkAddress(provider, address);
  return checked.ok ? { provider, origin: checked.origin } : { provider };
}

// Whether an address route moved to a model that runs in the cloud: the consent was given for a model on the user's
// own server, so a switch to a cloud model needs confirming again (a model that stays cloud is not a switch).
function switchedToCloudModel({ provider, model, previousModel }) {
  return isAddressRoute(provider) && model !== undefined && model !== previousModel && isCloudModel(model);
}

// Whether a consent record survives a new connection to `provider` at `origin`, and a change of model on it.
export function keepOneClick(record, connection) {
  return covers(record, connection) && !switchedToCloudModel(connection);
}

const sendNow = (providerName) => ({
  label: ONE_CLICK_COPY.send,
  ariaLabel: `${ONE_CLICK_COPY.send}: sends this email to ${providerName} now`,
  title: `Sends this email to ${providerName} now, without a preview`,
  disabled: false,
});
const plain = (label, disabled = false) => ({ label, ariaLabel: null, title: null, disabled });

// The Gmail banner's AI button. With one-click off the labels are the preview flow's, unchanged.
export function aiToggleView({ open = false, kind = "", notice = "", oneClick = false, providerName = "" }) {
  if (oneClick && kind === "loading") return plain(ONE_CLICK_COPY.pending, true);
  if (open) return plain("Hide AI review");
  if (kind === "loading") return plain(ONE_CLICK_COPY.pending);
  if (kind === "success") return plain("AI review ready");
  if (kind === "error" || kind === "canceled" || notice) return plain("See AI review status");
  return oneClick ? sendNow(providerName) : plain("Review with AI");
}

// The panel's "Review data again" control: in one-click mode there is no draft, so it sends.
export function retryLabel({ kind = "", oneClick = false }) {
  if (kind === "success") return "Start another AI review";
  return oneClick ? ONE_CLICK_COPY.send : "Review data again";
}

// The popup's open button.
export function popupOpenView({
  recovery = false,
  showOpinion = false,
  oneClick = false,
  loading = false,
  providerName = "",
}) {
  if (!oneClick) {
    return plain(recovery ? "Review updated data" : showOpinion ? "Start another AI review" : "Review with AI");
  }
  if (loading) return plain(ONE_CLICK_COPY.pending, true);
  if (showOpinion && !recovery) return plain("Start another AI review");
  return sendNow(providerName);
}

// A record kept without providerName still names its account.
export function sentProviderName(record) {
  return record.providerName ?? record.account;
}

export function sentNote(providerName) {
  return {
    text: `Sent to ${providerName} without a preview because “${ONE_CLICK_COPY.label}” is on.`,
    link: "Open AI settings",
  };
}

// The Settings confirmation, from the live connection.
const CLOUD_PREVIEW_ROW =
  "None. Each click sends at once, and each review may be billed. The panel shows what was sent afterwards.";
const ADDRESS_PREVIEW_ROW = "None. Each click sends at once. The panel shows what was sent afterwards.";
const ADDRESS_SCOPE =
  "This covers any model on this server. Changing the address, the route or disconnecting turns it off.";

export function oneClickConfirmation({ providerName, route, isAddressRoute: isOnAddressRoute = false, warnings = [] }) {
  return {
    prompt: `Send emails to ${providerName} without a preview?`,
    rows: [
      ...consentRows({ includeEmail: true, route, account: isOnAddressRoute ? "" : providerName }),
      ["Preview", isOnAddressRoute ? ADDRESS_PREVIEW_ROW : CLOUD_PREVIEW_ROW],
    ],
    scope: isOnAddressRoute
      ? ADDRESS_SCOPE
      : `This covers any ${providerName} model. Changing the provider or disconnecting turns it off.`,
    // The same warnings the panels show, so the choice is made knowing where the email goes.
    warnings: [...new Set(warnings)],
    confirm: "Turn on one-click sending",
  };
}
