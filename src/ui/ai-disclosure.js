import { element } from "./report.js";
import { icon } from "./icons.js";

export function createEmailPreview(document) {
  const make = (tag, className, text) => element(document, tag, { className, text });
  const details = make("details", "gpc-email-preview");
  // The label lives in its own span, so repainting it keeps the shared chevron.
  const summary = make("summary");
  const summaryLabel = make("span", "", "Preview email content");
  summary.append(summaryLabel, icon(document, "chevron", "gpc-icon gpc-chevron"));
  const subject = make("bdi");
  // Name and address in separate isolates, so a right-to-left name never reorders "name · address".
  const sender = make("span");
  const senderName = make("bdi");
  const senderAddress = make("bdi");
  senderAddress.dir = "ltr";
  senderAddress.setAttribute("translate", "no");
  const body = make("div", "gpc-email-body");
  body.tabIndex = 0;
  body.setAttribute("role", "group");
  body.setAttribute("aria-label", "Email body text to send");
  body.dir = "auto";
  const identity = make("div", "gpc-email-identity");
  for (const [label, value] of [
    ["Subject", subject],
    ["Sender", sender],
  ]) {
    const line = make("p");
    line.append(make("strong", "", label + " "), value);
    identity.append(line);
  }
  details.append(summary, identity, body);
  return {
    details,
    paint(email) {
      details.hidden = !email;
      if (!email) details.open = false;
      if (body.textContent !== (email?.body ?? "")) body.textContent = email?.body ?? "";
      subject.textContent = email?.subject || "None available";
      senderName.textContent = email?.sender.name ?? "";
      senderAddress.textContent = email?.sender.address ?? "";
      const parts = [email?.sender.name && senderName, email?.sender.address && senderAddress].filter(Boolean);
      sender.replaceChildren(...parts.flatMap((part, index) => (index ? [" · ", part] : [part])));
      if (email && !parts.length) sender.textContent = "None available";
      summaryLabel.textContent = email
        ? `Preview email content (${email.body.length.toLocaleString()} characters of body text)`
        : "Preview email content";
    },
  };
}

const REDACTION_NOTE = "Labelled passwords and codes only; other secrets can remain.";
export const SETTINGS_TIP =
  "To make the summary-only review the default, turn off “Include the email in AI reviews by default” in Settings.";

// What a review sends, where to and what is hidden, as three plain rows. `route` is the route description,
// The route sentence. An address route has no account, so it has no billing clause.
export function routeLine(route, account = "") {
  return account ? `${route}. Billed to your ${account} account.` : `${route}.`;
}

// `account` the provider whose account is billed; the email rows appear only when the email is included.
export function consentRows({ includeEmail, email = null, route = "", account = "" }) {
  const body = email
    ? ` (${email.body.length.toLocaleString()} characters${email.truncated ? ", shortened to its start and end" : ""})`
    : "";
  const rows = [
    [
      "Sends",
      includeEmail
        ? `The check summary, plus the subject, sender address and body text${body}, which can include quoted replies.`
        : "The check summary, with the sender and link domains. No email text.",
    ],
  ];
  // An address route has no account to bill.
  if (route) rows.push(["To", routeLine(route, account)]);
  if (includeEmail) rows.push(["Redacted", REDACTION_NOTE]);
  return rows;
}

// Renders the rows; the To row's model name is drawn strong when `model` is given.
export function renderConsent(list, rows, { model = "" } = {}) {
  const { ownerDocument: document } = list;
  list.replaceChildren();
  for (const [label, value] of rows) {
    const definition = element(document, "dd");
    const at = model && label === "To" ? value.lastIndexOf(model) : -1;
    if (at >= 0)
      definition.append(
        value.slice(0, at),
        element(document, "strong", { className: "gpc-ai-model", text: model }),
        value.slice(at + model.length),
      );
    else definition.textContent = value;
    if (label === "To") definition.dataset.row = "route";
    list.append(element(document, "dt", { text: label }), definition);
  }
}

const RESEMBLES_TEXT = {
  "own-or-trusted-domain": "your own or a trusted domain",
  "earlier-thread-participant": "an earlier sender in this conversation",
};
const describeLink = ({ shown, destination, flags }) =>
  (shown ? `“${shown}” → ` : "") +
  (destination ?? "hidden destination") +
  (flags.length ? ` (${flags.join(", ")})` : "");

export function renderAiDisclosure(list, payload) {
  const { ownerDocument: document } = list;
  list.replaceChildren();
  if (!payload) return;
  const auth = Object.entries(payload.authentication)
    .map(([method, status]) => `${method.toUpperCase()} ${status === "not-checked" ? "Not checked" : status}`)
    .join(" · ");
  const rows = [
    [
      "Rule findings",
      payload.findings.length ? `${payload.findings.length} matched rules with occurrence counts` : "None",
    ],
    [
      "Finding details",
      payload.findings
        .filter((item) => item.brand || item.resembles)
        .map((item) => `${item.code}: ${item.brand ?? RESEMBLES_TEXT[item.resembles]}`)
        .join("; ") || "None",
    ],
    ["Check coverage", payload.partial ? "Partial" : "No coverage gaps reported"],
    ["Authentication", auth],
    ["Sender domain", payload.sender.domain ?? "Unavailable"],
    ["Claimed brand", payload.sender.claimsBrand ?? "None identified"],
    ["Link count", String(payload.links.count)],
    ["Link domains", payload.links.domains.join(", ") || "None identified"],
    ["Link evidence", payload.links.evidence.map(describeLink).join("; ") || "None"],
    ["Attachment types", payload.attachments.types.join(", ") || "None identified"],
  ];
  if (payload.context) {
    const context = payload.context;
    // One spelling for "Not checked" across the rows; other values stay as the raw words that are sent.
    const readable = (value) => (value === "not-checked" ? "Not checked" : value.replaceAll("-", " "));
    rows.push(
      ["Header source", readable(context.authenticationSource)],
      ["Reply-To relationship", readable(context.replyTo)],
      ["Request cues", context.requests.map(readable).join(", ") || "None identified"],
      [
        "Link context",
        `${context.links.senderDomain} on sender domain, ${context.links.otherDomains} on other domains, ${context.links.unverified} unverified`,
      ],
      [
        "Link actions",
        `${context.links.signIn} sign-in (${context.links.offDomainSignIn} off domain), ${context.links.download} download`,
      ],
      [
        "Message signals",
        [
          context.signals.imagesOnly && "mostly images",
          context.signals.hiddenText && "hidden text",
          context.signals.firstContact && "first message from this domain",
        ]
          .filter(Boolean)
          .join(", ") || "None",
      ],
    );
  }
  if (payload.email) {
    rows.push([
      "Email content",
      "Visible subject, sender name and address, and body text" +
        (payload.email.truncated ? ", shortened to its start and end" : "") +
        ". Labelled passwords and codes appear as [redacted].",
    ]);
  }
  for (const [label, value] of rows) {
    list.append(element(document, "dt", { text: label }), element(document, "dd", { text: value }));
  }
}
