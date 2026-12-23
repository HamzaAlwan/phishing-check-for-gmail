// Message-list markers: the list shows only a sender's name and address, so only the sender identity
// rules run, and a row is marked only for strong identity findings. Measured on the corpus, the two findings below
// fired on no legitimate email; a row is marked only when the sender alone reaches Suspicious at Standard, so a brand
// name on an unrelated domain (24 points, no warning on its own) is not enough without a free mail address or a look-alike.
import { defaultCatalog } from "./catalog.js";
import { checkSender } from "./sender.js";
import { evaluateTrust } from "./trust.js";
import { sensitivities } from "../settings.js";

export const MARKING_FINDINGS = new Set(["sender-lookalike", "sender-brand-mismatch"]);
const MARK_AT = sensitivities.standard.suspicious;
const MAX_NAME = 200;
const MAX_SHOWN_NAME = 60;

function clean(value, limit) {
  return typeof value === "string"
    ? value
        .replace(/\p{Cf}/gu, "")
        .trim()
        .slice(0, limit)
    : "";
}

// One sender's strongest marking finding, or null. Trusted senders and the user's own address are never marked.
export function senderVerdict(sender, { catalog = defaultCatalog, allowlist = [], ownAddress } = {}) {
  const address = clean(sender?.address, 320);
  if (!address) return null;
  if (ownAddress && address.toLowerCase() === String(ownAddress).toLowerCase()) return null;
  const name = clean(sender?.name, MAX_NAME);
  const { domain, findings } = checkSender({ name, address }, catalog);
  if (!domain || findings.reduce((total, { points }) => total + points, 0) < MARK_AT) return null;
  const strongest = findings
    .filter(({ code }) => MARKING_FINDINGS.has(code))
    .sort((one, two) => two.points - one.points)[0];
  if (!strongest) return null;
  if (
    evaluateTrust({
      sender: { name, address },
      domain,
      allowlist,
      complete: false,
      localFindings: [],
      weakLinkPoints: 0,
    })
  )
    return null;
  const brand = strongest.brand;
  if (strongest.code === "sender-lookalike") {
    return {
      code: strongest.code,
      points: strongest.points,
      name,
      reason: `the address is on ${domain.host}, which looks like ${brand} but isn’t one of ${brand}’s domains`,
      label: `Suspicious sender: the address looks like ${brand} but isn’t one of its domains`,
    };
  }
  const free = findings.some(({ code }) => code === "sender-free-mail");
  return {
    code: strongest.code,
    points: strongest.points,
    name,
    reason: free
      ? `the name says ${brand}, but the address is a free ${domain.organization} address`
      : `the name says ${brand}, but the address is on ${domain.host}, which isn’t one of ${brand}’s domains`,
    label: free
      ? `Suspicious sender: the name says ${brand}, but the address is a free email address`
      : `Suspicious sender: the name says ${brand}, but the address is on another domain`,
  };
}

// senderVerdict for the list markers: a check that throws gives no marker, as a sender with no finding, so one row
// cannot stop the batch it is read in (src/ui/list-markers.js).
export function markerVerdict(sender, options) {
  try {
    return senderVerdict(sender, options);
  } catch {
    return null;
  }
}

// A row's verdict from its senders (one, or several for a conversation); `verdictOf` lets the caller cache per sender.
export function listVerdict(senders, options = {}, verdictOf = (sender) => senderVerdict(sender, options)) {
  if (!Array.isArray(senders)) return null;
  let best = null;
  for (const sender of senders) {
    const verdict = verdictOf(sender);
    if (verdict && (!best || verdict.points > best.points)) best = verdict;
  }
  if (!best) return null;
  const several = new Set(senders.map((sender) => clean(sender?.address, 320).toLowerCase()).filter(Boolean)).size > 1;
  const shown = best.name.length > MAX_SHOWN_NAME ? best.name.slice(0, MAX_SHOWN_NAME - 1) + "…" : best.name;
  const lead =
    several && shown ? `Sender check only, for one sender in this conversation (${shown}): ` : "Sender check only: ";
  return {
    code: best.code,
    label: best.label,
    tooltip: lead + best.reason + ". Open the message to see the full check.",
  };
}
