import { senderDomain } from "./domains.js";
import { unrelatedDestinations } from "./links.js";

// More web links than this is a newsletter's, as for the mail that names the reader (analyze.js).
const MAX_WEB_LINKS = 8;

const isWebLink = ({ href }) => /^\s*https?:/iu.test(String(href ?? ""));

// On a free mail service each address is a sender of its own; elsewhere the domain is.
export function isFreeMail(domain, catalog) {
  return catalog.freeMail?.has(domain?.organization) === true;
}

// Whether the message comes from the reader or the reader's own organisation. A free mail service is no organisation.
function isOwnSender({ address, domain, ownAddress, catalog }) {
  if (!ownAddress) return false;
  if (address === ownAddress.trim().toLowerCase()) return true;
  return !isFreeMail(domain, catalog) && senderDomain(ownAddress)?.organization === domain.organization;
}

function sitesElsewhere({ links, domain, catalog }) {
  if (!Array.isArray(links) || links.filter(isWebLink).length > MAX_WEB_LINKS) return [];
  const destinations = unrelatedDestinations(links.filter(isWebLink), catalog, [domain.organization]);
  return [...new Set(destinations.map(({ organization }) => organization))];
}

function reasonToAct({ links, attachments, score, domain, catalog }) {
  const [site, ...more] = sitesElsewhere({ links, domain, catalog });
  if (site) return { reason: "link", site, moreSites: more.length };
  if (attachments?.length > 0) return { reason: "attachment" };
  return score > 0 ? { reason: "weak" } : null;
}

// Why an unflagged message can't be vouched for: its sender is new to the reader and it gives them something to act
// on. Returns { sender, reason, site?, moreSites? } or null. It adds no points: a new sender is normal. Passed
// authentication does not change it, because anyone passes for a domain of their own.
export function unvouchedSender({ snapshot, domain, score, firstContact, firstAddress, ownAddress, catalog }) {
  if (!domain) return null;
  const address = snapshot.sender.address.trim().toLowerCase();
  const isFree = isFreeMail(domain, catalog);
  const isNew = isFree ? firstAddress : firstContact;
  if (!isNew || isOwnSender({ address, domain, ownAddress, catalog })) return null;
  const { links, attachments } = snapshot;
  const reason = reasonToAct({ links, attachments, score, domain, catalog });
  return reason && { sender: isFree ? address : domain.organization, ...reason };
}
