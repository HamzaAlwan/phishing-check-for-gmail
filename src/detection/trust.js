import { describeHostname, senderDomain } from "./domains.js";

export function normalizeTrustedEntry(value) {
  if (typeof value !== "string") return null;
  const entry = value.trim();
  if (entry.includes("@")) {
    const local = entry.slice(0, entry.lastIndexOf("@"));
    if (!/^[\p{L}\p{N}!#$%&'*+/=?^_\x60{|}~-]+(?:\.[\p{L}\p{N}!#$%&'*+/=?^_\x60{|}~-]+)*$/u.test(local)) return null;
    const domain = senderDomain(entry);
    return domain?.domain && !domain.isIp ? local + "@" + domain.host : null;
  }
  if (!/^[\p{L}\p{N}\p{M}.-]+$/u.test(entry)) return null;
  try {
    const domain = describeHostname(new URL("https://" + entry).hostname);
    return domain.domain && !domain.isIp ? domain.host : null;
  } catch {
    return null;
  }
}

const protectedFindings = new Set([
  "link-domain-mismatch",
  "link-own-domain-mismatch",
  "link-unrelated-login",
  "link-lookalike",
  "link-mixed-script",
  "link-file-download",
  "link-file-disguised",
  "content-sensitive-request",
  "content-brand-claim",
  "content-callback",
  "content-mixed-script",
]);

// The trusted-list entry that covers this sender, or null. A full address matches only itself; a domain also covers
// its subdomains (acme.com covers mail.acme.com).
export function trustedEntry({ sender, domain, allowlist }) {
  if (!domain || !Array.isArray(allowlist)) return null;
  const mailbox = normalizeTrustedEntry(sender?.address);
  const entries = Array.from(new Set(allowlist.map(normalizeTrustedEntry).filter(Boolean)));
  return (
    entries.find((item) => item === mailbox) ??
    entries.find((item) => !item.includes("@") && (item === domain.host || domain.host.endsWith("." + item))) ??
    null
  );
}

export function evaluateTrust({
  sender,
  domain,
  allowlist,
  complete,
  localFindings,
  weakLinkPoints,
  protectedEvidence,
}) {
  const entry = trustedEntry({ sender, domain, allowlist });
  if (!entry) return null;

  const protectedRule = protectedEvidence || localFindings.some(({ code }) => protectedFindings.has(code));
  const greeting = localFindings.some(({ code }) => code === "content-greeting") ? 3 : 0;
  return { entry, discount: complete && !protectedRule ? Math.min(10, greeting + weakLinkPoints) : 0 };
}
