import { parse } from "tldts";

export function describeHostname(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/u, "");
  const parsed = parse(host, { allowPrivateDomains: true });
  return { ...parsed, host, organization: parsed.domain ?? host };
}

export function senderDomain(address) {
  const match = /^[^@\s<>]+@([^@\s<>/:?#\\%]+)$/u.exec(address?.trim() ?? "");
  if (!match) return null;
  if (/^\[(?:\d{1,3}\.){3}\d{1,3}\]$/u.test(match[1])) {
    const domain = describeHostname(match[1].slice(1, -1));
    return domain.isIp ? domain : null;
  }

  try {
    const domain = describeHostname(new URL("https://" + match[1]).hostname);
    return domain.domain || domain.isIp ? domain : null;
  } catch {
    return null;
  }
}
