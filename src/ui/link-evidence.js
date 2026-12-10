import { defaultCatalog } from "../detection/catalog.js";
import { senderDomain } from "../detection/domains.js";
import { inspectLink } from "../detection/links.js";

export function linkChips(links, { senderAddress } = {}) {
  const senderOrganization = senderDomain(senderAddress)?.organization;
  const chips = [];
  const seen = new Set();
  for (const link of links ?? []) {
    if (chips.length === 4) break;
    const info = inspectLink(link, defaultCatalog, { senderOrganization, explainMismatch: true });
    if (!info.mismatch) continue;
    const detail = info.mismatchDetail;
    if (seen.has(detail)) continue;
    seen.add(detail);
    const clean = String(link.text ?? "")
      .replace(/\s+/gu, " ")
      .trim();
    const visible = clean.length > 80 ? clean.slice(0, 79).trimEnd() + "…" : clean;
    chips.push({
      detail,
      visible,
      host: info.destination.host,
      registrable: info.destination.isIp ? info.destination.host : info.destination.organization,
      mismatch: true,
      ...(info.unverified && { viaRedirect: true }),
    });
  }
  return chips;
}
