import { describeHostname, senderDomain } from "./domains.js";
import { findImpersonation } from "./brands.js";

const MIN_LABEL = 4;

function withinOneEdit(first, second) {
  if (first === second) return true;
  if (Math.abs(first.length - second.length) > 1) return false;
  let i = 0;
  while (i < first.length && first[i] === second[i]) i++;
  return (
    first.slice(i + 1) === second.slice(i + 1) ||
    first.slice(i) === second.slice(i + 1) ||
    first.slice(i + 1) === second.slice(i)
  );
}

// A sender whose domain resembles, but is not, the domain of an earlier message in the same conversation: the
// pattern of a scammer joining an invoice thread. Mere difference never counts, and neither does the same name
// under a different country ending (acme.de next to acme.com), which real companies use side by side; a
// one-letter change of ending (acme.co for acme.com) still counts.
export function checkThreadLookalike(domain, catalog, earlierAddresses = []) {
  if (!domain || domain.isIp) return [];
  const organizations = new Set();
  for (const address of earlierAddresses) {
    const earlier = senderDomain(address);
    if (earlier && !earlier.isIp) organizations.add(earlier.organization);
  }
  if (organizations.has(domain.organization)) return [];
  for (const organization of organizations) {
    const reference = describeHostname(organization);
    const label = reference.domainWithoutSuffix;
    if (
      !label ||
      label.length < MIN_LABEL ||
      catalog.freeMail?.has(organization) ||
      (catalog.brands ?? []).some(({ domains }) => domains.includes(organization))
    )
      continue;
    if (label === domain.domainWithoutSuffix && !withinOneEdit(reference.publicSuffix ?? "", domain.publicSuffix ?? ""))
      continue;
    const brand = { name: organization, aliases: [label], domains: [organization] };
    if (findImpersonation(domain, [brand], { claimed: brand })?.kind !== "lookalike") continue;
    return [
      {
        code: "sender-lookalike",
        points: 28,
        details: [
          `The sender domain ${domain.host} resembles ${organization}, which an earlier message in this conversation came from.`,
        ],
        resembles: "earlier-thread-participant",
      },
    ];
  }
  return [];
}
