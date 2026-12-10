import { defaultCatalog } from "../detection/catalog.js";
import { checkContent, requestTypes } from "../detection/content.js";
import { senderDomain } from "../detection/domains.js";
import { gmailReported, headerOrigin } from "../detection/headers.js";
import { inspectLink, signInDestinations } from "../detection/links.js";
import { checkSender } from "../detection/sender.js";
import { findImpersonation } from "../detection/brands.js";
import { findingCodes } from "./signals.js";

const STATUSES = new Set([
  "pass",
  "fail",
  "softfail",
  "neutral",
  "none",
  "policy",
  "temperror",
  "permerror",
  "hardfail",
  "unavailable",
  "not-checked",
]);
const METHODS = ["spf", "dkim", "dmarc"];
const BRANDS = new Set(defaultCatalog.brands.map(({ name }) => name));
const HOSTNAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/u;
const EXTENSION = /^[a-z0-9]{1,10}$/u;
const LIST_CAP = 10;
const LINK_COUNT_CAP = 1000;
export const LINK_PROFILE = ["senderDomain", "otherDomains", "unverified", "signIn", "offDomainSignIn", "download"];
export const LINK_FLAGS = [
  "sign-in",
  "download",
  "mismatch",
  "tracked",
  "shortened",
  "lookalike",
  "ip-address",
  "sender-domain",
];
const SIGNALS = ["imagesOnly", "hiddenText", "firstContact"];
const RESEMBLES = ["own-or-trusted-domain", "earlier-thread-participant"];
export const AUTH_SOURCES = ["gmail", "imported", "unverified", "not-checked"];
export const REPLY_TYPES = [
  "same-organization",
  "different-organization",
  "no-difference-reported",
  "unverified",
  "not-checked",
];
const SUBJECT_LIMIT = 1000;
export const EMAIL_BODY_LIMIT = 20000;
const NAME_LIMIT = 200;
const ADDRESS_LIMIT = 320;

const isHostname = (value) => typeof value === "string" && value.length <= 253 && HOSTNAME.test(value);

function messageContext(snapshot) {
  const catalog = defaultCatalog;
  const links = snapshot.links ?? [];
  let signIns;
  const refuseExemption = (claimed) =>
    (signIns ??= signInDestinations(links, catalog)).some((organization) => !claimed.domains.includes(organization));
  const { brand, domain } = checkSender(snapshot.sender, catalog, { refuseExemption });
  const { bodyBrand, requests } = checkContent(snapshot.text, domain, brand, catalog.brands, {
    refuseExemption,
    freeMail: catalog.freeMail,
  });
  return { claimsBrand: (brand ?? bodyBrand)?.name ?? null, requests };
}

function extensionOf(name) {
  const trimmed = String(name)
    .replace(/\p{Cf}/gu, "")
    .trim()
    .replace(/[. ]+$/u, "");
  const match = /\.([a-z0-9]+)$/iu.exec(trimmed)?.[1].toLowerCase();
  return match && EXTENSION.test(match) ? match : null;
}

// Most telling first: a link with a finding, then off-domain and other sign-in links, then hidden destinations.
function linkWeight(flags) {
  if (["mismatch", "lookalike", "ip-address"].some((flag) => flags.includes(flag))) return 4;
  if (flags.includes("sign-in")) return flags.includes("sender-domain") ? 2 : 3;
  return ["tracked", "shortened", "download"].some((flag) => flags.includes(flag)) ? 1 : 0;
}

function linkEvidence(links, senderOrganization) {
  const entries = [];
  for (const link of links.slice(0, LINK_COUNT_CAP)) {
    const inspected = inspectLink(link, defaultCatalog);
    if (inspected.kind === "skip") continue;
    const destination = inspected.destination && !inspected.unverified ? inspected.destination : null;
    const impersonation =
      destination &&
      !destination.isIp &&
      destination.organization !== senderOrganization &&
      findImpersonation(destination, defaultCatalog.brands);
    const flags = [
      inspected.signIn && "sign-in",
      inspected.download && "download",
      inspected.mismatch && "mismatch",
      inspected.tracker && !inspected.shortener && "tracked",
      inspected.shortener && "shortened",
      impersonation && impersonation.kind !== "regional" && "lookalike",
      destination?.isIp && "ip-address",
      destination && senderOrganization && destination.organization === senderOrganization && "sender-domain",
    ].filter(Boolean);
    const shown = inspected.shown?.[0]?.organization?.toLowerCase() ?? null;
    entries.push({
      inspected,
      evidence: {
        shown: shown && isHostname(shown) ? shown : null,
        destination:
          destination && !destination.isIp && isHostname(destination.organization) ? destination.organization : null,
        flags,
      },
    });
  }
  return entries
    .map((entry, index) => ({ ...entry, index }))
    .sort((a, b) => linkWeight(b.evidence.flags) - linkWeight(a.evidence.flags) || a.index - b.index);
}

function findingDetail({ brand, resembles }) {
  if (typeof brand === "string" && BRANDS.has(brand)) return { brand };
  if (RESEMBLES.includes(resembles)) return { resembles };
  return {};
}

export function buildPayload({ result, snapshot }) {
  const methods = new Map((result.authentication?.methods ?? []).map(({ method, status }) => [method, status]));
  const authentication = Object.fromEntries(
    METHODS.map((method) => {
      const status = result.authentication ? (methods.get(method) ?? "unavailable") : "not-checked";
      return [method, STATUSES.has(status) ? status : "unavailable"];
    }),
  );
  const domain = senderDomain(snapshot?.sender?.address);
  const linkProfile = Object.fromEntries(LINK_PROFILE.map((key) => [key, 0]));
  const ordered = linkEvidence(snapshot?.links ?? [], domain?.organization);
  for (const { inspected, evidence } of ordered) {
    if (inspected.signIn) linkProfile.signIn++;
    if (inspected.download) linkProfile.download++;
    if (!inspected.destination || inspected.unverified) {
      linkProfile.unverified++;
      continue;
    }
    if (domain?.organization) {
      if (evidence.flags.includes("sender-domain")) linkProfile.senderDomain++;
      else {
        linkProfile.otherDomains++;
        if (inspected.signIn) linkProfile.offDomainSignIn++;
      }
    }
  }
  const evidence = [];
  const seen = new Set();
  for (const { evidence: item } of ordered) {
    const key = JSON.stringify(item);
    if (seen.has(key)) continue;
    seen.add(key);
    evidence.push(item);
    if (evidence.length === LIST_CAP) break;
  }
  const domains = [...new Set(ordered.map(({ evidence: item }) => item.destination).filter(Boolean))].slice(
    0,
    LIST_CAP,
  );
  const types = (snapshot?.attachments ?? []).map(extensionOf).filter(Boolean);
  const message = messageContext(snapshot ?? {});
  const report = result.authentication;
  const reply = result.findings.find(({ code }) => code === "header-reply-to");
  const authenticationSource = !report ? "not-checked" : !gmailReported(report) ? "unverified" : headerOrigin(report);
  const replyTo = !report
    ? "not-checked"
    : report.binding !== "strong"
      ? "unverified"
      : (report.replyTo ?? (reply ? "different-organization" : "no-difference-reported"));
  return {
    findings: result.findings
      .filter(({ code }) => findingCodes.has(code))
      .map((finding) => ({
        code: finding.code,
        count: finding.details.length > 1 ? "several" : "one",
        ...findingDetail(finding),
      })),
    partial: result.coverage.length > 0,
    authentication,
    sender: {
      domain:
        domain && !domain.isIp && isHostname(domain.organization.toLowerCase())
          ? domain.organization.toLowerCase()
          : null,
      claimsBrand: message.claimsBrand,
    },
    links: { count: ordered.length, domains, evidence },
    attachments: { types: [...new Set(types)].slice(0, LIST_CAP) },
    context: {
      authenticationSource,
      replyTo,
      requests: message.requests,
      links: linkProfile,
      signals: {
        imagesOnly: snapshot?.images?.mostlyImages === true,
        hiddenText: snapshot?.hiddenText === true,
        firstContact: result.findings.some(({ code }) => code === "sender-first-contact"),
      },
    },
  };
}

// Secrets that have no detection value: a password or one-time code after a label, in the seven rule languages.
const B = "(?<![\\p{L}\\p{N}])";
const E = "(?![\\p{L}\\p{N}])";
const STRONG_LABELS = [
  "password",
  "passcode",
  "pin",
  "one-time (?:pass)?code",
  "one-time password",
  "otp",
  "(?:verification|security|login|sign-in|access|authentication|confirmation|2fa) code",
  "passwort",
  "kennwort",
  "einmal(?:code|passwort)",
  "(?:best(?:ä|a|ae)tigungs|sicherheits|verifizierungs|anmelde)code",
  "tan",
  "mot de passe",
  "code (?:de (?:v[ée]rification|s[ée]curit[ée]|confirmation|connexion)|pin|[àa] usage unique)",
  "contrase(?:ñ|n)a",
  "clave",
  "c(?:ó|o)digo (?:de (?:verificaci(?:ó|o)n|seguridad|confirmaci(?:ó|o)n|acceso)|pin)",
  "senha",
  "palavra-passe",
  "c(?:ó|o)digo (?:de (?:verifica(?:çã|ca)o|seguran(?:ç|c)a|confirma(?:çã|ca)o|acesso))",
  "codice (?:di (?:verifica|sicurezza|conferma|accesso)|pin|otp)",
  "hesl(?:o|a|em)",
  "(?:ov(?:ě|e)řovac(?:í|i)|ov(?:ě|e)rovaci|bezpe(?:č|c)nostn(?:í|i)|jednor(?:á|a)zov(?:ý|y)|potvrzovac(?:í|i)|p(?:ř|r)ihla(?:š|s)ovac(?:í|i)) k(?:ó|o)d",
];
const WEAK_LABELS = ["code", "k(?:ó|o)d", "c(?:ó|o)digo", "codice"];
const VERB = "(?:is|ist|lautet|est|es|(?:é|e)|(?:è|e)|je|zn(?:í|i))";
const strongLabel = new RegExp(B + "(?:" + STRONG_LABELS.join("|") + ")" + E, "iu");
// Group 1 is the separator, group 2 the value.
const labelledValue = new RegExp(
  B +
    "(?:(?:" +
    STRONG_LABELS.join("|") +
    ")(\\s{0,3}[:=]\\s{0,3}|\\s{1,3}" +
    VERB +
    "\\s{1,3}|\\s{1,3})|(?:" +
    WEAK_LABELS.join("|") +
    ")(\\s{0,3}[:=]\\s{0,3}|\\s{1,3}" +
    VERB +
    "\\s{1,3}))([^\\s<>\"']{3,64})",
  "giu",
);
const standaloneCode =
  /(?<![\p{L}\p{N}#$€£+\-/.,:])(?<!\d[ .-])\d{4,8}(?![\p{L}\p{N}])(?![ .-]?\d)(?![.,]\d)(?!\s?(?:%|€|\$|usd|eur|gbp|kč|czk))/giu;
const REDACTED = "[redacted]";

export function redactSecrets(text) {
  const labelled = String(text).replace(labelledValue, (match, strongSeparator, weakSeparator, value) => {
    const separator = strongSeparator ?? weakSeparator;
    // Sentence punctuation after the value stays; "!" and "?" are kept as part of a possible password.
    const trailing = /[.,;:)]$/u.test(value) ? value.slice(-1) : "";
    const secret = trailing ? value.slice(0, -1) : value;
    // After a verb or a bare space, only a value with a digit looks like a secret ("is incorrect" is not one).
    if (!/[:=]/u.test(separator) && !/\d/u.test(secret)) return match;
    return match.slice(0, match.length - value.length) + REDACTED + trailing;
  });
  // A bare 4 to 8 digit code in the same sentence as a password or code word, except years.
  return labelled.replace(/[^.!?\n]+[.!?\n]*/gu, (sentence) =>
    strongLabel.test(sentence)
      ? sentence.replace(standaloneCode, (digits) => (/^(?:19|20)\d\d$/u.test(digits) ? digits : REDACTED))
      : sentence,
  );
}

// Over-long bodies keep the start and the end, where signatures and payment instructions often sit.
function headAndTail(body) {
  if (body.length <= EMAIL_BODY_LIMIT) return body;
  const marker = (count) => `\n[… ${count.toLocaleString("en-US")} characters omitted …]\n`;
  const tailLength = Math.floor(EMAIL_BODY_LIMIT / 4);
  // Sized for the whole body's digit count, which is never shorter than the omitted count's.
  const headLength = EMAIL_BODY_LIMIT - tailLength - marker(body.length).length;
  return body.slice(0, headLength) + marker(body.length - headLength - tailLength) + body.slice(-tailLength);
}

export function buildEmailContext(snapshot, subject) {
  const body = redactSecrets(snapshot?.text ?? "");
  const cleanSubject = redactSecrets(subject);
  const { name = "", address = "" } = snapshot?.sender ?? {};
  return {
    subject: cleanSubject.slice(0, SUBJECT_LIMIT),
    sender: { name: name.slice(0, NAME_LIMIT), address: address.slice(0, ADDRESS_LIMIT) },
    body: headAndTail(body),
    truncated:
      cleanSubject.length > SUBJECT_LIMIT ||
      body.length > EMAIL_BODY_LIMIT ||
      name.length > NAME_LIMIT ||
      address.length > ADDRESS_LIMIT,
  };
}

const exactKeys = (value, keys) =>
  Boolean(value) &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));
const uniqueList = (list, cap, ok) =>
  Array.isArray(list) && list.length <= cap && new Set(list).size === list.length && list.every(ok);

export function validatePayload(payload, { includeEmail = false } = {}) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return false;
  const keys = ["findings", "partial", "authentication", "sender", "links", "attachments"];
  if (Object.hasOwn(payload, "context")) keys.push("context");
  if (includeEmail) keys.push("email");
  if (!exactKeys(payload, keys)) return false;
  if (typeof payload.partial !== "boolean") return false;
  const seen = new Set();
  const findingShape = (item) =>
    exactKeys(item, ["code", "count"]) ||
    (exactKeys(item, ["code", "count", "brand"]) && BRANDS.has(item.brand)) ||
    (exactKeys(item, ["code", "count", "resembles"]) && RESEMBLES.includes(item.resembles));
  if (
    !Array.isArray(payload.findings) ||
    payload.findings.length > findingCodes.size ||
    !payload.findings.every((item) => {
      if (
        !findingShape(item) ||
        !findingCodes.has(item.code) ||
        !["one", "several"].includes(item.count) ||
        seen.has(item.code)
      )
        return false;
      seen.add(item.code);
      return true;
    })
  )
    return false;
  if (
    !exactKeys(payload.authentication, METHODS) ||
    !METHODS.every((method) => STATUSES.has(payload.authentication[method]))
  )
    return false;
  const { sender, links, attachments } = payload;
  if (
    !exactKeys(sender, ["domain", "claimsBrand"]) ||
    !(sender.domain === null || isHostname(sender.domain)) ||
    !(sender.claimsBrand === null || BRANDS.has(sender.claimsBrand))
  )
    return false;
  const evidenceItem = (item) =>
    exactKeys(item, ["shown", "destination", "flags"]) &&
    (item.shown === null || isHostname(item.shown)) &&
    (item.destination === null || isHostname(item.destination)) &&
    uniqueList(item.flags, LINK_FLAGS.length, (flag) => LINK_FLAGS.includes(flag));
  if (
    !exactKeys(links, ["count", "domains", "evidence"]) ||
    !Number.isInteger(links.count) ||
    links.count < 0 ||
    links.count > LINK_COUNT_CAP ||
    !uniqueList(links.domains, LIST_CAP, isHostname) ||
    !Array.isArray(links.evidence) ||
    links.evidence.length > LIST_CAP ||
    links.evidence.length > links.count ||
    !links.evidence.every(evidenceItem)
  )
    return false;
  if (
    !exactKeys(attachments, ["types"]) ||
    !uniqueList(attachments.types, LIST_CAP, (type) => typeof type === "string" && EXTENSION.test(type))
  )
    return false;
  const context = payload.context;
  if (
    Object.hasOwn(payload, "context") &&
    (!exactKeys(context, ["authenticationSource", "replyTo", "requests", "links", "signals"]) ||
      !exactKeys(context.signals, SIGNALS) ||
      !SIGNALS.every((key) => typeof context.signals[key] === "boolean") ||
      !AUTH_SOURCES.includes(context.authenticationSource) ||
      !REPLY_TYPES.includes(context.replyTo) ||
      !uniqueList(context.requests, requestTypes.size, (type) => requestTypes.has(type)) ||
      !exactKeys(context.links, LINK_PROFILE) ||
      !LINK_PROFILE.every(
        (key) => Number.isInteger(context.links[key]) && context.links[key] >= 0 && context.links[key] <= links.count,
      ))
  )
    return false;
  if (includeEmail) {
    const email = payload.email;
    const fits = (value, limit) => typeof value === "string" && value.length <= limit;
    if (
      !exactKeys(email, ["subject", "sender", "body", "truncated"]) ||
      !exactKeys(email.sender, ["name", "address"]) ||
      !fits(email.subject, SUBJECT_LIMIT) ||
      !fits(email.sender.name, NAME_LIMIT) ||
      !fits(email.sender.address, ADDRESS_LIMIT) ||
      !fits(email.body, EMAIL_BODY_LIMIT) ||
      typeof email.truncated !== "boolean"
    )
      return false;
  }
  return true;
}
