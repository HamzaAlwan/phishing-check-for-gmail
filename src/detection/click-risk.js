import { defaultCatalog } from "./catalog.js";
import { senderDomain } from "./domains.js";
import { inspectLink, lookalikeTarget } from "./links.js";
import { isChecked } from "../settings.js";
import { mixedScript, unicodeHost } from "./scripts.js";

// Only the strongest link findings interrupt a click. Each one is gated on the matching finding in the checked
// result, so the warning always agrees with the report above the message.
const GATES = {
  mismatch: "link-domain-mismatch",
  lookalike: "link-lookalike",
  ip: "link-ip-address",
  signin: "link-unrelated-login",
  mixedScript: "link-mixed-script",
  download: "link-file-download",
  disguised: "link-file-disguised",
};

function ownedByAnyBrand(organization, brands) {
  return brands.some(
    ({ domains, signInDomains = [] }) => domains.includes(organization) || signInDomains.includes(organization),
  );
}

export function linkWarning(link, result, { catalog = defaultCatalog, senderAddress } = {}) {
  if (!isChecked(result)) return null;
  const present = new Set((result.findings ?? []).filter(({ points }) => points > 0).map(({ code }) => code));
  if (!Object.values(GATES).some((code) => present.has(code))) return null;
  const senderOrganization = senderDomain(senderAddress)?.organization;
  const info = inspectLink(link, catalog, { senderOrganization });
  if (info.kind !== "checked" || !info.destination) return null;
  const destination = info.destination.host;
  // The registrable domain lets the warning single out the real site inside a long host.
  const registrable = info.destination.isIp ? destination : info.destination.organization;
  const clean = String(link.text ?? "")
    .replace(/\s+/gu, " ")
    .trim();
  const text = clean.length > 80 ? clean.slice(0, 79).trimEnd() + "…" : clean;
  const brands = catalog.brands ?? [];
  // A listed redirect page is unwrapped, so the warning names the real destination and says where the link starts.
  const via = info.forwards?.redirect;
  const note = (reason) =>
    via ? `${reason} It starts on ${via.name}’s redirect page (${via.host}), which forwards there.` : reason;

  if (present.has(GATES.mismatch) && info.mismatch && info.tracker?.decoded !== false) {
    const shown = info.shown.map(({ host }) => host).join(", ");
    return {
      kind: "mismatch",
      text,
      shown,
      destination,
      registrable,
      reason: note(`The link text shows ${shown}, but the link goes to ${destination}.`),
    };
  }
  // The report decides which destinations imitate which brand (some count only for the brand the message claims);
  // the warning reads that decision for this link instead of deciding again.
  const imitated = lookalikeTarget(result.findings, destination);
  if (imitated) {
    return {
      kind: "lookalike",
      text,
      shown: null,
      destination,
      registrable,
      reason: note(`The link goes to ${destination}, which looks like ${imitated} but isn’t one of its domains.`),
    };
  }
  const mixed =
    present.has(GATES.mixedScript) &&
    info.destination.organization !== senderOrganization &&
    mixedScript(info.destination);
  if (mixed) {
    return {
      kind: "mixed-script",
      text,
      shown: null,
      destination,
      registrable,
      reason: note(
        `The link goes to ${unicodeHost(destination)}, whose name uses letters from another alphabet that look like Latin ones, so it can pass for a different name.`,
      ),
    };
  }
  if (info.file && present.has(info.file.code)) {
    return {
      kind: "download",
      text,
      shown: null,
      destination,
      registrable,
      reason: note(
        info.file.kind === "page"
          ? `This link opens ${info.file.name}, a web page presented as a document. A page like this can ask for your password.`
          : `This link downloads ${info.file.name}, a type of file that can run a program on your computer.`,
      ),
    };
  }
  if (present.has(GATES.ip) && info.destination.isIp) {
    return {
      kind: "ip",
      text,
      shown: null,
      destination,
      registrable,
      reason: note(`The link goes to the numeric address ${destination} instead of a named website.`),
    };
  }
  if (present.has(GATES.signin) && info.signIn && !ownedByAnyBrand(info.destination.organization, brands)) {
    return {
      kind: "signin",
      text,
      shown: null,
      destination,
      registrable,
      reason: note(
        `This sign-in link goes to ${destination}, which isn’t a site of the organization the email claims to be from.`,
      ),
    };
  }
  return null;
}
