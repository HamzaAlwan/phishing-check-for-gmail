import { senderDomain } from "./domains.js";
import { normalizeTrustedEntry } from "./trust.js";

const MAX_HEADER_BYTES = 64 * 1024;
const METHODS = ["spf", "dkim", "dmarc"];
const RECEIVER = /^mx\.google\.com\.?(?:\s+1)?$/iu;
// Gmail also names the internationalised-mail protocols of RFC 6531, such as UTF8SMTPS.
const EDGE_RECEIVED = /^from\s+\S+\s+by\s+mx\.google\.com\.?\s+with\s+(?:utf8|e)?smtp[a-z]*\b.*;/iu;
const VALID_RESULTS = new Set([
  "pass",
  "fail",
  "softfail",
  "neutral",
  "none",
  "policy",
  "temperror",
  "permerror",
  "hardfail",
]);

export function extractHeaderBlock(source) {
  if (typeof source !== "string") throw new Error("Paste the message source from Gmail.");
  const prefix = source.slice(0, MAX_HEADER_BYTES + 4);
  const boundary = prefix.search(/\r\n\r\n|\n\n|\r\r/u);
  const block = (boundary < 0 ? prefix : prefix.slice(0, boundary)).replace(/^\uFEFF/u, "");
  if (new TextEncoder().encode(block).length > MAX_HEADER_BYTES || (boundary < 0 && source.length > prefix.length)) {
    throw new Error("The header block is too large. The limit is 64 KB.");
  }
  if (!block.trim()) throw new Error("Paste the message source from Gmail.");
  return block;
}

function parseFields(source) {
  const fields = [];
  for (const line of extractHeaderBlock(source).split(/\r\n?|\n/u)) {
    if (/^[ \t]/u.test(line) && fields.length) {
      fields.at(-1).value += " " + line.trim();
      continue;
    }
    if (!line) continue;
    const match = /^([!-9;-~]+):[ \t]*(.*)$/u.exec(line);
    if (!match) throw new Error("The pasted source has a malformed header line.");
    fields.push({ name: match[1].toLowerCase(), value: match[2] });
  }
  return fields;
}

// Strip RFC comments while preserving quoted strings. Split only on unquoted,
// uncommented semicolons when reading Authentication-Results.
function headerParts(value, split = false) {
  const parts = [""];
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (const character of value) {
    if (escaped) {
      if (!depth) parts[parts.length - 1] += character;
      escaped = false;
    } else if (character === "\\" && (depth || quoted)) {
      if (!depth) parts[parts.length - 1] += character;
      escaped = true;
    } else if (!quoted && character === "(") {
      if (!depth) parts[parts.length - 1] += " ";
      depth++;
    } else if (!quoted && character === ")" && depth) {
      depth--;
    } else if (!depth) {
      if (character === '"') quoted = !quoted;
      if (split && !quoted && character === ";") parts.push("");
      else parts[parts.length - 1] += character;
    }
  }
  return depth || quoted || escaped ? [] : parts.map((part) => part.trim());
}

function field(fields, name) {
  const matches = fields.filter((item) => item.name === name);
  return matches.length === 1 ? matches[0].value : null;
}

// Linear form of the old display-name pattern: the part before "<" is quoted
// strings and characters other than , < > ", then one <address>, then only
// whitespace. Anything else returns null and the caller uses the whole text.
function angleAddress(text) {
  let quoted = false;
  let open = -1;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character === "\\") index++;
      else if (character === '"') quoted = false;
    } else if (character === '"') quoted = true;
    else if (character === "<") {
      open = index;
      break;
    } else if (character === "," || character === ">") return null;
  }
  if (open === -1) return null;
  const close = text.indexOf(">", open + 1);
  if (close === -1 || text.slice(close + 1).trim()) return null;
  const inside = text.slice(open + 1, close).trim();
  return inside && !/[<>]/u.test(inside) ? inside : null;
}

function mailbox(value) {
  const [text] = headerParts(String(value ?? "").slice(0, 998));
  if (!text) return null;
  const address = normalizeTrustedEntry(angleAddress(text) ?? text);
  return address?.includes("@") ? address : null;
}

function rfcMessageId(value) {
  const [text] = headerParts(value ?? "");
  return /^<[^<>\s@]+@[^<>\s@]+>$/u.test(text ?? "") ? text : null;
}

function rfcDate(value) {
  const [text] = headerParts(value ?? "");
  if (!text || !/(?:[+-]\d{4}|\b(?:gmt|utc|ut))$/iu.test(text)) return NaN;
  return Date.parse(text);
}

function matchMessage(fields, identity, from, fromGmail) {
  if (!identity?.address || mailbox(identity.address) !== from) return "rejected";
  if (fields.filter(({ name }) => name === "message-id").length > 1) return "rejected";
  const importedId = rfcMessageId(field(fields, "message-id"));
  const displayedId = rfcMessageId(identity.messageId);
  if (importedId && displayedId) return importedId === displayedId ? "strong" : "rejected";
  // The Gmail request already targets the exact message. The delivery time
  // can differ from the sender’s Date header.
  if (fromGmail) return "strong";
  const importedDate = rfcDate(field(fields, "date"));
  if (Number.isFinite(importedDate) && Number.isFinite(identity.date)) {
    return Math.abs(identity.date - importedDate) <= 5 * 60 * 1000 ? "strong" : "rejected";
  }
  return "weak";
}

function receiverParts(fields) {
  const received = [];
  const results = [];
  const firstOrigin = fields.findIndex(({ name }) => ["from", "date", "subject", "message-id", "to"].includes(name));
  fields.forEach(({ name, value }, index) => {
    if (name === "received" && EDGE_RECEIVED.test(headerParts(value)[0]?.replace(/\s+/gu, " ") ?? ""))
      received.push(index);
    if (name === "authentication-results") {
      const parts = headerParts(value, true);
      if (RECEIVER.test(parts[0] ?? "")) results.push({ index, parts: parts.slice(1) });
    }
  });
  if (received.length !== 1 || results.length !== 1) return null;
  const [edge] = received;
  const [{ index, parts }] = results;
  if (edge >= firstOrigin || index >= firstOrigin) return null;
  const between = fields.slice(Math.min(edge, index) + 1, Math.max(edge, index));
  return between.length <= 1 && between.every(({ name }) => name === "received-spf") ? parts : null;
}

// Gmail names the domain whose DMARC policy applied: the sender's own host, or a parent of it down to the
// organisation's domain. Anything else is a result for some other sender.
function dmarcDomainCovers(reported, sender) {
  if (!sender) return false;
  const { host, organization } = sender;
  if (reported === host) return true;
  return host.endsWith("." + reported) && (reported === organization || reported.endsWith("." + organization));
}

function reportedMethods(parts, from) {
  const records = new Map(METHODS.map((method) => [method, new Set()]));
  for (const clause of parts ?? []) {
    const match = /^(spf|dkim|dmarc)(?:\/\d+)?\s*=\s*([a-z]+)\b(.*)$/iu.exec(clause);
    if (!match) continue;
    const method = match[1].toLowerCase();
    const result = match[2].toLowerCase();
    const reportedFrom = /\bheader\.from\s*=\s*"?([\w.-]+)/iu.exec(match[3])?.[1]?.toLowerCase();
    const fromMatches = method !== "dmarc" || !reportedFrom || dmarcDomainCovers(reportedFrom, senderDomain(from));
    records.get(method).add(fromMatches && VALID_RESULTS.has(result) ? result : "unavailable");
  }
  return METHODS.map((method) => {
    const reported = [...records.get(method)];
    const status =
      method === "dkim" && reported.includes("pass") ? "pass" : reported.length === 1 ? reported[0] : "unavailable";
    return { method, status, ...(reported.length > 1 && { reported }) };
  });
}

// A host name with at least two labels and a top-level label that starts with a letter (so not an IP address).
const HOST_NAME = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;
const PROPERTIES = {
  "header.d": /(?:^|\s)header\.d\s*=\s*("[^"]*"|[^\s"]+)/iu,
  "header.i": /(?:^|\s)header\.i\s*=\s*("[^"]*"|[^\s"]+)/iu,
  "smtp.mailfrom": /(?:^|\s)smtp\.mailfrom\s*=\s*("[^"]*"|[^\s"]+)/iu,
};

// The domain a property names: the part after the last "@" of an address, or a bare domain.
function propertyDomain(clause, name) {
  const value = PROPERTIES[name].exec(clause)?.[1]?.replace(/^"|"$/gu, "");
  if (!value) return null;
  const domain = value
    .slice(value.lastIndexOf("@") + 1)
    .toLowerCase()
    .replace(/\.$/u, "");
  return HOST_NAME.test(domain) ? domain : null;
}

// The domains Gmail's report says each passing DKIM signature and the passing SPF check were for.
// Clauses that did not pass name nothing; two different SPF domains name none.
function passedDomains(parts) {
  const dkim = new Set();
  const spf = new Set();
  for (const clause of parts ?? []) {
    const match = /^(spf|dkim)(?:\/\d+)?\s*=\s*pass\b(.*)$/iu.exec(clause);
    if (!match) continue;
    if (match[1].toLowerCase() === "dkim") {
      const domain = propertyDomain(match[2], "header.d") ?? propertyDomain(match[2], "header.i");
      if (domain) dkim.add(domain);
    } else {
      const domain = propertyDomain(match[2], "smtp.mailfrom");
      if (domain) spf.add(domain);
    }
  }
  return { dkim: [...dkim], spf: spf.size === 1 ? [...spf][0] : null };
}

// Gmail's own report, read from headers that are bound to the message: the only authentication results that count.
export function gmailReported(headers) {
  return headers?.binding === "strong" && headers.context === "gmail";
}

// Labels shown for where headers came from. Code decides by `origin` ("gmail" or "imported"), never by the label.
const GMAIL_SOURCE = "From Gmail";
const IMPORTED_SOURCE = "User-imported";

// Headers and reports made before `origin` existed carry only the label; read them as before.
export function headerOrigin(headers) {
  return headers?.origin ?? (headers?.source === GMAIL_SOURCE ? "gmail" : "imported");
}

export function inspectHeaders(source, identity, { fromGmail = false } = {}) {
  try {
    const fields = parseFields(source);
    const from = mailbox(field(fields, "from"));
    if (!from) return { status: "rejected", error: "The source needs one readable From address." };
    const match = matchMessage(fields, identity, from, fromGmail);
    if (match === "rejected") {
      return { status: match, error: "These headers do not match the selected Gmail message." };
    }
    const reply = mailbox(field(fields, "reply-to"));
    const replyTo =
      reply && reply !== from
        ? {
            address: reply,
            external: senderDomain(reply)?.organization !== senderDomain(from)?.organization,
          }
        : null;
    const parts = receiverParts(fields);
    return {
      status: match,
      headers: {
        binding: match,
        ...(fromGmail && { source: GMAIL_SOURCE, origin: "gmail" }),
        context: parts ? "gmail" : "unavailable",
        methods: reportedMethods(parts, from),
        passedFor: passedDomains(parts),
        replyTo,
      },
    };
  } catch (error) {
    return { status: "rejected", error: error.message };
  }
}

// Gmail shows "via" beside such a sender: SPF or DKIM passed, but only for domains of other organisations, and DMARC,
// which would show one of them matched the From address, did not pass. Only results Gmail reported as passing count.
function otherDomainFinding(headers, senderAddress) {
  const { methods, passedFor } = headers;
  const from = senderDomain(senderAddress);
  if (!gmailReported(headers) || !from || from.isIp || !passedFor) return null;
  const passed = (method) => methods.some((item) => item.method === method && item.status === "pass");
  if (passed("dmarc")) return null;
  const organization = (host) => senderDomain("x@" + host)?.organization ?? host;
  const dkim = passed("dkim") ? (passedFor.dkim ?? []).map(organization) : [];
  const spf = passed("spf") && passedFor.spf ? [organization(passedFor.spf)] : [];
  if (!dkim.length && !spf.length) return null;
  if ([...dkim, ...spf].includes(from.organization)) return null;
  const checks = [spf.length && "SPF", dkim.length && "DKIM"].filter(Boolean).join(" and ");
  const domains = [...new Set([...dkim, ...spf])].slice(0, 2);
  return {
    code: "header-other-domain",
    points: 0,
    details: [
      `${checks} passed for ${domains.join(" and ")}, not for ${from.organization}. A mailing service may have sent this email for the sender. These results do not confirm the From address.`,
    ],
    domains,
    fromDomain: from.organization,
  };
}

export function checkImportedHeaders(headers, { senderName = "", senderAddress = "" } = {}) {
  if (!headers) return { replyFindings: [], authFindings: [], report: null };
  const { binding, context, methods, replyTo, source = IMPORTED_SOURCE } = headers;
  const origin = headerOrigin(headers);
  // A reply address on the sender's own domain (a ticket or thread mailbox, as notification mail uses) is ordinary:
  // it is not a finding. Only another organisation's reply address is.
  // Mail sent through a survey or help-desk tool names the organisation's address in the sender name ("a@org via Tool")
  // and sets Reply-To to that same address: replies go where the name says, so it is not a diversion.
  const shownInName =
    Boolean(replyTo) &&
    String(senderName)
      .toLowerCase()
      .split(/[\s<>()"',;]+/u)
      .includes(replyTo.address.toLowerCase());
  const replyFindings =
    replyTo?.external && !shownInName
      ? [
          {
            code: "header-reply-to",
            points: binding === "strong" ? 15 : 0,
            details: ["Replies go to " + replyTo.address + ", which differs from the From address."],
            external: Boolean(replyTo.external),
          },
        ]
      : [];
  const failurePoints = { spf: 8, dkim: 8, dmarc: 25 };
  const authFindings = gmailReported(headers)
    ? methods
        .filter(({ status }) => status === "fail")
        .map(({ method }) => ({
          code: "header-" + method,
          points: failurePoints[method],
          details: ["Gmail reported that " + method.toUpperCase() + " failed."],
        }))
    : [];
  // Zero points: it explains passing results, so it joins the authentication findings without scoring.
  const otherDomain = otherDomainFinding(headers, senderAddress);
  if (otherDomain) authFindings.push(otherDomain);
  const replyRelation = !replyTo ? null : replyTo.external ? "different-organization" : "same-organization";
  return {
    replyFindings,
    authFindings,
    report: { source, origin, binding, context, methods, replyTo: replyRelation },
  };
}
