export const findingCodes = new Set([
  "sender-brand-mismatch",
  "sender-free-mail",
  "sender-lookalike",
  "sender-own-address",
  "sender-own-organization",
  "sender-first-contact",
  "sender-brand-regional",
  "sender-name-address",
  "sender-mixed-script",
  // The code only: the disguised words and the borrowed alphabet are never sent.
  "sender-name-mixed-script",
  "link-mixed-script",
  "content-mixed-script",
  "link-user-content",
  "link-forwards",
  "link-file-download",
  "link-file-disguised",
  "combo-user-content-lure",
  "sender-relay-platform",
  "combo-relayed-request",
  "link-brand-regional",
  "link-domain-mismatch",
  "link-own-domain-mismatch",
  "link-lookalike",
  "link-ip-address",
  "link-random-domain",
  "link-shortener",
  "link-tracked",
  "link-unrelated-login",
  "link-unusual-suffix",
  "content-brand-claim",
  "content-greeting",
  "content-callback",
  "content-image-only",
  "content-hidden-text",
  "content-sensitive-request",
  "content-urgency",
  "attachment-archive-claim",
  "attachment-macro",
  "attachment-legacy-office",
  "attachment-risky-type",
  "header-reply-to",
  "header-spf",
  "header-dkim",
  "header-dmarc",
  // The fact only: the domains the checks passed for are never sent.
  "header-other-domain",
  "combo-credential-signin",
  "combo-brand-credential-link",
  "combo-payment-context",
  "combo-callback-identity",
  "combo-image-only",
  "combo-hidden-text",
  "combo-new-sender-brand",
  "combo-thread-lookalike-payment",
  // Gmail's own notice box: the codes only. Its quoted words are page text and are never sent.
  "gmail-alert",
  "gmail-danger-alert",
  "content-mailbox-notice",
  "combo-mailbox-notice",
  "combo-brand-opening-link",
  // The code only: that the message names the reader is sent, never the address it names or the sites involved.
  "combo-reader-named-link",
]);

export function sanitizeExcerpt(body) {
  const lines = [];
  let cut = false;
  for (const full of body.split(/\r?\n/u)) {
    const line = full.slice(0, 1000);
    cut ||= line.length < full.length;
    if (/^\s*(?:--\s*$|On .{1,200}wrote:\s*$|[- ]{0,40}(?:Original Message|Forwarded message)[- ]{0,40}$)/iu.test(line))
      break;
    if (!/^\s*>/u.test(line)) lines.push(line);
  }
  const masked = lines
    .join("\n")
    .replace(/\b(?:https?:\/\/|www\.)[^\s<>]+/giu, "[link]")
    .replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu, "[email]")
    .replace(
      /\b(password|passcode|api (?:key|token)|access token|pin|verification code|code|account number)\s*(?::|=|\bis\b)\s*[\w+./=-]+/giu,
      "$1: [redacted]",
    )
    .replace(/(?<!\w)\+?\d(?:[\s().-]*\d){6,}(?!\w)/gu, "[number]")
    .replace(/\b\d{4,6}\b/gu, "[number]")
    .trim();
  return { text: masked.slice(0, 2000), truncated: cut || masked.length > 2000 };
}
