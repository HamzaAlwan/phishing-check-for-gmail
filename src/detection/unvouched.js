import { isActionFromNewSender } from "./click-risk.js";
import { senderDomain } from "./domains.js";
import { inspectLink, unrelatedDestinations } from "./links.js";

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

// Sites of other owners, and pages anyone can publish on a known brand's host (a form on docs.google.com), by host.
function sitesElsewhere({ webLinks, inspected, domain, catalog }) {
  const organizations = unrelatedDestinations(webLinks, catalog, [domain.organization]).map(
    ({ organization }) => organization,
  );
  const published = inspected
    .filter(({ isPublishedPage, destination }) => isPublishedPage && !organizations.includes(destination.organization))
    .map(({ destination }) => destination.host);
  return [...new Set([...organizations, ...published])];
}

// A link to another site, or one that asks the reader to sign in, pay or open something, also on the sender's own
// site: a scammer's own domain serves both the mail and the sign-in page.
function linkReason({ links, domain, catalog }) {
  const webLinks = Array.isArray(links) ? links.filter(isWebLink) : [];
  if (webLinks.length === 0 || webLinks.length > MAX_WEB_LINKS) return null;
  const inspected = webLinks
    .map((link) => inspectLink(link, catalog, { senderOrganization: domain.organization }))
    .filter(({ kind, destination }) => kind === "checked" && destination);
  const [site, ...more] = sitesElsewhere({ webLinks, inspected, domain, catalog });
  if (site) return { reason: "link", site, moreSites: more.length };
  return inspected.some((info) => isActionFromNewSender(info, catalog.brands ?? [])) ? { reason: "action" } : null;
}

function reasonToAct({ snapshot, score, domain, catalog }) {
  const { links, attachments, images } = snapshot;
  const link = linkReason({ links, domain, catalog });
  if (link) return link;
  if (attachments?.length > 0) return { reason: "attachment" };
  if (images?.mostlyImages) return { reason: "images" };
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
  const reason = reasonToAct({ snapshot, score, domain, catalog });
  return reason && { sender: isFree ? address : domain.organization, ...reason };
}
