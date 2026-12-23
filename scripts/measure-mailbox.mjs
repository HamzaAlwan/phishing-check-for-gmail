// Measures the local rules on the owner's own Gmail mail (ROADMAP 2.16): reads a Google Takeout .mbox export as a
// stream, one message at a time, and writes a report that holds only counts, rule codes, Gmail categories and sender
// domains, never a subject, a name, an address, a link path or any text. Run with `npm run measure:mailbox -- <file>`.
// Local files only; nothing is fetched or sent.
import { createReadStream, realpathSync } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { analyzeMessage } from "../src/detection/analyze.js";
import { defaultCatalog } from "../src/detection/catalog.js";
import { senderDomain } from "../src/detection/domains.js";
import { inspectHeaders } from "../src/detection/headers.js";
import { inspectLink } from "../src/detection/links.js";
import { WARMUP_MS } from "../src/privacy/history.js";
import { isFreeMail } from "../src/detection/unvouched.js";
import { parseEml, recipientAddress, splitHeaders } from "./eml.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

// A message larger than this is counted as too large and skipped without being kept in memory.
export const MAX_MESSAGE = 25 * 1024 * 1024;

// The same envelope rule as splitMbox in eml.mjs: only a line shaped like "From sender Mon Jan  6 ..." starts a new
// message, so an unquoted "From " in a body does not split it.
const ENVELOPE_LINE = /^From \S+\s+[A-Z][a-z]{2} [A-Z][a-z]{2}\s+\d/u;

// Yields { source } for each message of an mbox stream (chunks of bytes, read as Latin-1 like the .eml reader does),
// or { tooLarge: true } for a message over the limit. The result matches splitMbox(wholeFile) message for message:
// the envelope line is removed, ">From " loses one ">", blank messages are left out, and a file that does not start
// with "From " is a single message.
export async function* readMbox(chunks, { maxMessage = MAX_MESSAGE } = {}) {
  let mode = null; // "mbox" or "single", decided by the first five characters, as splitMbox decides it.
  let carry = ""; // the start of a line whose end has not arrived yet
  let dropping = false; // the rest of the current line belongs to a message that is already too large
  let message = null;

  const start = () => ({ pieces: [], size: 0, tooLarge: false });
  const add = (text) => {
    if (message.tooLarge) return;
    message.size += text.length;
    if (message.size > maxMessage) {
      message.tooLarge = true;
      message.pieces = [];
    } else message.pieces.push(text);
  };
  // followed: the message ends because another envelope line follows, which takes the line break before it.
  const finish = (followed) => {
    const done = message;
    message = null;
    if (!done) return null;
    if (done.tooLarge) return { tooLarge: true };
    let text = done.pieces.join("");
    if (mode === "single") return text.trim() ? { source: text } : null;
    if (followed) text = text.replace(/\r?\n$/u, "");
    text = text.replace(/^From [^\n]*\n/u, "").replace(/^>(>*From )/gmu, "$1");
    return text.trim() ? { source: text } : null;
  };
  // One whole line, with its line break (none only for the file's last line).
  function* line(text) {
    if (mode === "mbox" && (!message || ENVELOPE_LINE.test(text))) {
      const done = finish(true);
      if (done) yield done;
      message = start();
    }
    add(text);
  }

  for await (const chunk of chunks) {
    let data = typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("latin1");
    if (!mode) {
      carry += data;
      if (carry.length < 5 && !carry.includes("\n")) continue;
      mode = carry.startsWith("From ") ? "mbox" : "single";
      if (mode === "single") message = start();
      data = carry;
      carry = "";
    }
    let from = 0;
    for (let at = data.indexOf("\n"); at >= 0; at = data.indexOf("\n", from)) {
      const piece = data.slice(from, at + 1);
      from = at + 1;
      if (dropping) {
        dropping = false;
        continue;
      }
      yield* line(carry + piece);
      carry = "";
    }
    const rest = data.slice(from);
    if (dropping) continue;
    carry += rest;
    // A line longer than the limit cannot be an envelope line; it marks its message as too large.
    if (carry.length > maxMessage) {
      message ??= start();
      message.tooLarge = true;
      message.pieces = [];
      carry = "";
      dropping = true;
    }
  }
  if (!mode && carry) {
    mode = carry.startsWith("From ") ? "mbox" : "single";
    if (mode === "single") message = start();
  }
  if (carry && !dropping) yield* line(carry);
  const done = finish(false);
  if (done) yield done;
}

const USAGE =
  "Usage: npm run measure:mailbox -- <file.mbox> [more files] [--since YYYY-MM-DD] [--limit N] [--out <file>] [--own <domain>]...";

const isoDay = (date) => date.toISOString().slice(0, 10);

function validDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value ?? "")) return false;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && isoDay(new Date(time)) === value;
}

// A folder and the real folder behind it: macOS gives the temporary folder as /var/..., which is /private/var/....
function places(folder) {
  const found = [resolve(folder)];
  try {
    found.push(realpathSync(folder));
  } catch {
    // The folder does not exist yet; its plain path is all there is.
  }
  return found;
}

const inside = (folder, target) => {
  const path = relative(folder, target);
  return Boolean(path) && !path.startsWith("..") && !isAbsolute(path);
};

// The report holds no mail text, but it still describes the owner's mailbox: it may only go where git never looks
// (reports/, which is ignored) or to the system temporary folder.
export function allowedOutput(out, { root = ROOT } = {}) {
  const target = resolve(out);
  let real = target;
  try {
    real = join(realpathSync(dirname(target)), basename(target));
  } catch {
    // The folder does not exist yet; it will be made inside the place checked here.
  }
  return [...places(join(root, "reports")), ...places(tmpdir())].some((folder) => inside(folder, real));
}

export function parseOptions(argv, { today = new Date(), root = ROOT } = {}) {
  const twoYearsBack = new Date(Date.UTC(today.getUTCFullYear() - 2, today.getUTCMonth(), today.getUTCDate()));
  const options = {
    files: [],
    since: isoDay(twoYearsBack),
    limit: Infinity,
    out: join(root, "reports", `mailbox-${isoDay(today)}.md`),
    own: [],
  };
  const value = (index, name) => {
    const next = argv[index + 1];
    if (next === undefined || next.startsWith("--")) throw new Error(`${name} needs a value.\n${USAGE}`);
    return next;
  };
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    if (argument === "--since") {
      options.since = value(index++, argument);
      if (!validDay(options.since)) throw new Error(`--since takes a date as YYYY-MM-DD.\n${USAGE}`);
    } else if (argument === "--limit") {
      const text = value(index++, argument);
      if (!/^[1-9]\d*$/u.test(text)) throw new Error(`--limit takes a whole number above 0.\n${USAGE}`);
      options.limit = Number(text);
    } else if (argument === "--out") options.out = resolve(value(index++, argument));
    else if (argument === "--own") {
      const domain = value(index++, argument).toLowerCase().replace(/^@/u, "");
      if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/u.test(domain))
        throw new Error(`--own takes a domain such as example.org.\n${USAGE}`);
      options.own.push(domain);
    } else if (argument.startsWith("-")) throw new Error(`Unknown option ${argument}.\n${USAGE}`);
    else options.files.push(argument);
  }
  if (!options.files.length) throw new Error(`Name at least one .mbox file.\n${USAGE}`);
  if (!allowedOutput(options.out, { root }))
    throw new Error(
      "--out must be a file inside reports/ or the system temporary folder, so a report never lands where git tracks it.",
    );
  return options;
}

// Gmail's labels as Takeout writes them: "X-Gmail-Labels: Inbox,Category Promotions,Unread".
export function gmailLabels(fields) {
  const value = fields.find(({ name }) => name === "x-gmail-labels")?.value ?? "";
  return value
    .split(",")
    .map((label) => label.trim().replace(/^"|"$/gu, ""))
    .filter(Boolean);
}

export const GROUPS = ["Spam", "Trash", "Promotions", "Updates", "Social", "Forums", "Primary", "Other"];

// One group per message, first match wins. Gmail's categories, not the owner's own labels, so no label name the owner
// chose ever reaches the report.
export function groupOf(labels) {
  const has = (name) => labels.some((label) => label.toLowerCase() === name.toLowerCase());
  if (has("Spam")) return "Spam";
  if (has("Trash")) return "Trash";
  for (const category of ["Promotions", "Updates", "Social", "Forums"])
    if (has("Category " + category)) return category;
  if (has("Category Personal") || has("Inbox")) return "Primary";
  return "Other";
}

export const SKIP_REASONS = {
  tooLarge: "larger than 25 MB",
  unreadable: "could not be read",
  ownWriting: "the owner's own writing (Sent, Drafts or Chat)",
  noSender: "no readable From address",
  ownDomain: "sent from an --own domain",
  noDate: "no readable date",
  beforeSince: "older than --since",
};

const OWN_WRITING = new Set(["sent", "drafts", "chat"]);

const onDomain = (host, domains) => domains.some((domain) => host === domain || host.endsWith("." + domain));

// One message from the mbox, read and sorted: either { skip: reason } or what the analysis needs.
export function prepareMessage(source, { since, own = [] }) {
  let parsed;
  try {
    parsed = parseEml(source);
  } catch {
    return { skip: "unreadable" };
  }
  const { snapshot, headerSource } = parsed;
  const { fields } = splitHeaders(headerSource);
  const labels = gmailLabels(fields);
  if (labels.some((label) => OWN_WRITING.has(label.toLowerCase()))) return { skip: "ownWriting" };
  const domain = snapshot.sender && senderDomain(snapshot.sender.address);
  if (!domain) return { skip: "noSender" };
  if (onDomain(domain.host, own)) return { skip: "ownDomain" };
  const date = Date.parse(fields.find(({ name }) => name === "date")?.value ?? "");
  if (!Number.isFinite(date)) return { skip: "noDate" };
  if (date < Date.parse(since + "T00:00:00Z")) return { skip: "beforeSince" };
  return { snapshot, headerSource, labels, group: groupOf(labels), date, domain: domain.organization };
}

const FLAGGED = new Set(["Suspicious", "Likely phishing"]);
// Question 2's companions. A brand claim as the brief names it; every finding that asks the reader for something
// (credentials, payment, a phone call), alone or in a combination; any link finding that scores.
export const BRAND_CLAIM_CODES = ["sender-brand-mismatch", "combo-brand-opening-link"];
export const REQUEST_CODES = [
  "content-sensitive-request",
  "content-callback",
  "combo-brand-credential-link",
  "combo-callback-identity",
  "combo-credential-signin",
  "combo-payment-context",
  "combo-relayed-request",
  "combo-thread-lookalike-payment",
];
const isLinkFinding = ({ code, points }) => code.startsWith("link-") && points > 0;
const LIST_STANDARD = 200;
const LIST_HIGH_ONLY = 100;

export function createTally() {
  return {
    files: [],
    measured: 0,
    skipped: Object.fromEntries(Object.keys(SKIP_REASONS).map((reason) => [reason, 0])),
    firstDate: Infinity,
    lastDate: -Infinity,
    groups: new Map(),
    rules: new Map(),
    flagged: { standard: [], standardCount: 0, highOnly: [], highOnlyCount: 0 },
    linkText: new Map(),
    otherDomain: new Map(),
    signing: new Map(),
    // One { date, sender, isUnflagged, isUnvouched } per message, kept in memory only: `sender` can be an address.
    contacts: [],
  };
}

const row = (map, key, make) => {
  if (!map.has(key)) map.set(key, make());
  return map.get(key);
};
const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

const isBrandDomain = (organization, catalog) =>
  (catalog.brands ?? []).some(({ domains }) => domains.includes(organization));

// Question 1 at link level, as ROADMAP 3.17 candidate C split it: a mismatching link that leads to the sender's own
// registrable domain (a newsletter's own tracker under another site's name), and one whose text shows a catalog brand.
function linkTextFacts(links, senderOrganization, catalog) {
  const mismatching = (links ?? [])
    .map((link) => inspectLink(link, catalog, { senderOrganization }))
    .filter(({ mismatch }) => mismatch);
  return {
    ownDestination:
      mismatching.length > 0 &&
      mismatching.every(({ destination }) => destination?.organization === senderOrganization),
    brandShown: mismatching.some(({ shown }) => shown.some(({ organization }) => isBrandDomain(organization, catalog))),
  };
}

const describeFindings = (findings) => findings.map(({ code, points }) => `${code} ${points}`).join(", ");

// Analyses one prepared message at Standard and at High, with Gmail's own headers read, and adds it to the tally.
// Returns false when the analysis itself fails; the caller counts that as unreadable.
// How often an unflagged message would read "Can't vouch for this sender", had the extension been installed on the
// first message's day and every message been opened, in date order. Nothing counts during the history's first two weeks.
export function newSenderCounts(contacts) {
  const ordered = [...contacts].sort((a, b) => a.date - b.date);
  const countedFrom = (ordered[0]?.date ?? 0) + WARMUP_MS;
  const seen = new Set();
  let unflagged = 0;
  let unvouched = 0;
  for (const { date, sender, isUnflagged, isUnvouched } of ordered) {
    const isNew = !seen.has(sender);
    seen.add(sender);
    if (date < countedFrom || !isUnflagged) continue;
    unflagged++;
    if (isNew && isUnvouched) unvouched++;
  }
  return { unflagged, unvouched };
}

function formatNewSenders(contacts) {
  const { unflagged, unvouched } = newSenderCounts(contacts);
  const percent = unflagged ? ((100 * unvouched) / unflagged).toFixed(1) : "0.0";
  return `Can’t vouch for this sender: ${unvouched} of ${unflagged} unflagged messages (${percent}%), after two weeks of history.`;
}

export function measureMessage(tally, message, { own = [], catalog = defaultCatalog } = {}) {
  const { snapshot, headerSource, group, date, domain } = message;
  const isFree = isFreeMail({ organization: domain }, catalog);
  let standard;
  let high;
  let asNew;
  let headers;
  try {
    headers = inspectHeaders(headerSource, { address: snapshot.sender.address }, { fromGmail: true }).headers;
    const ownAddress = recipientAddress(headerSource) ?? (own[0] ? `owner@${own[0]}` : undefined);
    const options = { headers, ownAddress, allowlist: [], catalog };
    standard = analyzeMessage(snapshot, { ...options, sensitivity: "standard" });
    high = analyzeMessage(snapshot, { ...options, sensitivity: "high" });
    asNew = analyzeMessage(snapshot, {
      ...options,
      sensitivity: "standard",
      firstContact: !isFree,
      firstAddress: isFree,
    });
  } catch {
    return false;
  }
  tally.measured++;
  tally.firstDate = Math.min(tally.firstDate, date);
  tally.lastDate = Math.max(tally.lastDate, date);
  const flaggedStandard = FLAGGED.has(standard.label);
  const flaggedHigh = FLAGGED.has(high.label);
  tally.contacts.push({
    date,
    sender: isFree ? snapshot.sender.address.trim().toLowerCase() : domain,
    isUnflagged: !flaggedStandard,
    isUnvouched: Boolean(asNew.unvouched),
  });
  const counts = row(tally.groups, group, () => ({ messages: 0, standard: 0, high: 0, likely: 0 }));
  counts.messages++;
  if (flaggedStandard) counts.standard++;
  if (flaggedHigh) counts.high++;
  if (standard.label === "Likely phishing") counts.likely++;

  const findings = standard.findings ?? [];
  const codes = new Set(findings.map(({ code }) => code));
  for (const code of codes) {
    const cell = row(
      row(tally.rules, code, () => new Map()),
      group,
      () => ({ fired: 0, flagged: 0 }),
    );
    cell.fired++;
    if (flaggedStandard) cell.flagged++;
  }

  const line = (result) => ({
    group,
    domain,
    score: result.score,
    label: result.label,
    rules: describeFindings(result.findings ?? []),
  });
  if (flaggedStandard) {
    if (tally.flagged.standardCount++ < LIST_STANDARD) tally.flagged.standard.push(line(standard));
  } else if (flaggedHigh && tally.flagged.highOnlyCount++ < LIST_HIGH_ONLY) tally.flagged.highOnly.push(line(high));

  if (codes.has("link-domain-mismatch")) {
    const facts = linkTextFacts(snapshot.links, domain, catalog);
    const counts = row(tally.linkText, group, () => ({ fired: 0, ownDestination: 0, brandShown: 0, only: 0 }));
    counts.fired++;
    if (facts.ownDestination) counts.ownDestination++;
    if (facts.brandShown) counts.brandShown++;
    const scoring = findings.filter(({ points }) => points > 0);
    if (scoring.length === 1 && scoring[0].code === "link-domain-mismatch") counts.only++;
  }

  const auth = row(tally.otherDomain, group, () => ({
    messages: 0,
    report: 0,
    finding: 0,
    brand: 0,
    request: 0,
    link: 0,
  }));
  auth.messages++;
  if (headers?.context === "gmail") auth.report++;
  const other = findings.find(({ code }) => code === "header-other-domain");
  if (other) {
    auth.finding++;
    for (const signer of other.domains ?? []) bump(tally.signing, signer);
    if (BRAND_CLAIM_CODES.some((code) => codes.has(code))) auth.brand++;
    if (REQUEST_CODES.some((code) => codes.has(code))) auth.request++;
    if (findings.some(isLinkFinding)) auth.link++;
  }
  return true;
}

// Reads one mbox stream into the tally. Returns false once --limit measured messages are reached, so the caller stops.
export async function measureStream(tally, chunks, options) {
  for await (const item of readMbox(chunks, options)) {
    if (tally.measured >= options.limit) return false;
    if (item.tooLarge) {
      tally.skipped.tooLarge++;
      continue;
    }
    const message = prepareMessage(item.source, options);
    if (message.skip) tally.skipped[message.skip]++;
    else if (!measureMessage(tally, message, options)) tally.skipped.unreadable++;
  }
  return tally.measured < options.limit;
}

// ---------------------------------------------------------------- the report

const day = (time) => (Number.isFinite(time) ? isoDay(new Date(time)) : "-");
const table = (head, rows) =>
  [
    `| ${head.join(" | ")} |`,
    `| ${head.map(() => "---").join(" | ")} |`,
    ...rows.map((cells) => `| ${cells.join(" | ")} |`),
  ].join("\n");
const share = (part, whole) => (whole ? `${((100 * part) / whole).toFixed(1)}%` : "-");

export function formatMailboxReport(tally, { since, generated = new Date() } = {}) {
  const groups = GROUPS.filter((group) => tally.groups.has(group));
  const skipped = Object.entries(tally.skipped).filter(([, count]) => count);
  const skippedTotal = skipped.reduce((sum, [, count]) => sum + count, 0);
  const out = [
    "# Rules measured on your own mail (ROADMAP 2.16)",
    "",
    `Generated ${isoDay(generated)}. Files read: ${tally.files.join(", ") || "none"}.`,
    "",
    `Measured ${tally.measured} messages dated ${day(tally.firstDate)} to ${day(tally.lastDate)} (from ${since} on). ` +
      `Skipped ${skippedTotal}` +
      (skipped.length ? ": " + skipped.map(([reason, count]) => `${count} ${SKIP_REASONS[reason]}`).join("; ") : "") +
      ".",
    "",
    "**Privacy.** This report holds no subject, no text, no name and no address, and no link beyond its domain: only " +
      "counts, Gmail categories, sender and signing domains, scores and rule codes. It stays on this computer.",
    "",
    "One mailbox is one person's mail: its numbers are a hint, not a benchmark. Gmail's Spam label is not ground " +
      "truth either, and a flagged message in Promotions needs a look before it is called a false alarm.",
    "",
    "## Flags per group",
    "",
    table(
      ["Group", "Messages", "Flagged at Standard", "Flagged at High", "Likely phishing at Standard"],
      groups.map((group) => {
        const { messages, standard, high, likely } = tally.groups.get(group);
        return [group, messages, standard, high, likely];
      }),
    ),
    "",
    "## New senders",
    "",
    formatNewSenders(tally.contacts),
    "",
    "## Rules per group",
    "",
    "Each cell: messages the rule fired on, then in brackets how many of those were flagged at Standard.",
    "",
    table(
      ["Rule", ...groups],
      [...tally.rules]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([code, cells]) => [
          "`" + code + "`",
          ...groups.map((group) => {
            const cell = cells.get(group);
            return cell ? `${cell.fired} (${cell.flagged})` : "0";
          }),
        ]),
    ),
    "",
    "## Flagged messages",
    "",
  ];
  const flaggedList = (title, lines, count, limit) => {
    out.push(`### ${title}: ${count}` + (count > limit ? ` (the first ${limit} listed)` : ""), "");
    if (lines.length)
      out.push(
        table(
          ["Group", "Sender domain", "Score", "Label", "Rules and points"],
          lines.map(({ group, domain, score, label, rules }) => [group, domain, score, label, rules]),
        ),
        "",
      );
  };
  flaggedList("Flagged at Standard", tally.flagged.standard, tally.flagged.standardCount, LIST_STANDARD);
  flaggedList("Flagged only at High", tally.flagged.highOnly, tally.flagged.highOnlyCount, LIST_HIGH_ONLY);

  const linkGroups = groups.filter((group) => tally.linkText.has(group));
  out.push(
    "## Question 1: link text naming another site (`link-domain-mismatch`)",
    "",
    "Own destination: every mismatching link leads to the sender's own registrable domain (a newsletter's tracker " +
      "under another site's name). Catalog brand: a mismatching link's text names a brand in the catalog. Only " +
      "finding: the rule is the only finding with points.",
    "",
    linkGroups.length
      ? table(
          ["Group", "Fired", "Own destination", "Catalog brand shown", "Only finding"],
          linkGroups.map((group) => {
            const { fired, ownDestination, brandShown, only } = tally.linkText.get(group);
            return [group, fired, ownDestination, brandShown, only];
          }),
        )
      : "The rule fired on no measured message.",
    "",
    "## Question 2: authentication passed only for another domain (`header-other-domain`)",
    "",
    "Gmail report: the message carries one Gmail authentication report the extension can read. Brand claim: " +
      BRAND_CLAIM_CODES.map((code) => "`" + code + "`").join(", ") +
      ". Request: " +
      REQUEST_CODES.map((code) => "`" + code + "`").join(", ") +
      ". Link finding: any `link-` finding with points.",
    "",
    table(
      [
        "Group",
        "Messages",
        "Gmail report",
        "With the finding",
        "And a brand claim",
        "And a request",
        "And a link finding",
      ],
      groups.map((group) => {
        const { messages, report, finding, brand, request, link } = tally.otherDomain.get(group);
        return [group, messages, report, finding, brand, request, link];
      }),
    ),
    "",
    "Most frequent signing domains (the domains SPF or DKIM passed for instead of the sender's):",
    "",
    tally.signing.size
      ? table(
          ["Signing domain", "Messages"],
          [...tally.signing].sort(([a, x], [b, y]) => y - x || a.localeCompare(b)).slice(0, 10),
        )
      : "None.",
    "",
    "## Question 3: the weights against Gmail's Spam label",
    "",
    "Gmail's Spam label is not ground truth: Gmail misfiles some mail both ways, and the rules see much of what " +
      "Gmail sees. Share: the rule's messages in that part as a share of all measured messages in that part. Ratio: " +
      "the Spam share divided by the share elsewhere; above 1 the rule fires more often on mail Gmail called spam.",
    "",
  );
  const spam = tally.groups.get("Spam")?.messages ?? 0;
  const elsewhere = tally.measured - spam;
  out.push(
    table(
      ["Rule", "In Spam", "Spam share", "Elsewhere", "Elsewhere share", "Ratio"],
      [...tally.rules]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([code, cells]) => {
          const inSpam = cells.get("Spam")?.fired ?? 0;
          const other = [...cells].filter(([group]) => group !== "Spam").reduce((sum, [, { fired }]) => sum + fired, 0);
          const ratio =
            spam && elsewhere && other
              ? (inSpam / spam / (other / elsewhere)).toFixed(2)
              : inSpam
                ? "only in Spam"
                : "-";
          return ["`" + code + "`", inSpam, share(inSpam, spam), other, share(other, elsewhere), ratio];
        }),
    ),
    "",
  );
  return out.join("\n");
}

// The three lines printed to the terminal.
export function formatSummary(tally, out) {
  const skipped = Object.values(tally.skipped).reduce((sum, count) => sum + count, 0);
  const flaggedHigh = [...tally.groups.values()].reduce((sum, { high }) => sum + high, 0);
  const likely = [...tally.groups.values()].reduce((sum, { likely: count }) => sum + count, 0);
  return [
    `Measured ${tally.measured} messages from ${tally.files.length} file(s); skipped ${skipped}.`,
    `Flagged at Standard: ${tally.flagged.standardCount} (${likely} Likely phishing); at High: ${flaggedHigh}.`,
    formatNewSenders(tally.contacts),
    `Report: ${out}`,
  ].join("\n");
}

// ---------------------------------------------------------------- the command

export async function runMailbox(argv, { today = new Date(), log = console.log } = {}) {
  const options = parseOptions(argv, { today });
  for (const file of options.files) {
    const found = await stat(file).catch(() => null);
    if (!found?.isFile()) throw new Error(`No such file: ${file}`);
  }
  const tally = createTally();
  for (const file of options.files) {
    tally.files.push(basename(file));
    const more = await measureStream(tally, createReadStream(file, { highWaterMark: 1024 * 1024 }), options);
    if (!more) break;
  }
  const report = formatMailboxReport(tally, { since: options.since, generated: today });
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, report);
  const summary = formatSummary(tally, options.out);
  log(summary);
  return { tally, report, summary };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  runMailbox(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
