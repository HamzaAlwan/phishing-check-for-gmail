// Measures the local rules on the synthetic corpus: per-rule help and false alarms, and misses and false alarms
// per sensitivity, the evasion survival rate per disguise, and what the reader sees for each inbox shape. Run with
// `npm run measure`; add `--eml <folder>` to also read phish/ and legit/ .eml files.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { inspectHeaders } from "../src/detection/headers.js";
import { parseEml, recipientAddress, splitMbox } from "./eml.mjs";
import { readExportedNotes } from "../src/session/notes.js";
import { analyzeMessage } from "../src/detection/analyze.js";
import { defaultCatalog } from "../src/detection/catalog.js";
import { senderDomain } from "../src/detection/domains.js";
import { isFreeMail } from "../src/detection/unvouched.js";
import { sensitivities } from "../src/settings.js";
import { corpus, corpusOptions } from "../tests/fixtures/corpus.js";
import { ACCEPTED_MISSES, TRANSFORMS, variants } from "../tests/fixtures/evasions.js";
import { inboxCorpus } from "../tests/fixtures/corpus-inbox.js";

const unchecked = (expect) => (expect?.outOfScope ? "outOfScope" : expect?.arguable ? "arguable" : null);

// What an unflagged message would read if its sender were new to the reader: "warned" (a new sender strengthens some
// rules), "unvouched" ("Can't vouch for this sender") or "quiet". A sender on a brand's own domain is counted as known,
// because readers hear from brands.
export function outcomeIfNew(snapshot, options) {
  const domain = senderDomain(snapshot.sender?.address);
  if (!domain) return "quiet";
  const catalog = options.catalog ?? defaultCatalog;
  const isFree = isFreeMail(domain, catalog);
  if (!isFree && catalog.brands.some(({ domains }) => domains.includes(domain.organization))) return "quiet";
  const result = analyzeMessage(snapshot, { ...options, firstContact: !isFree, firstAddress: isFree });
  if (result.label !== "Safe") return "warned";
  return result.unvouched ? "unvouched" : "quiet";
}

const OUTCOMES = ["warned", "unvouched", "quiet"];

// What the reader sees for one corpus entry at Standard, with its sender known or new to them.
export function readerSees(entry, { isNewSender }) {
  const options = corpusOptions(entry);
  if (isNewSender) return outcomeIfNew(entry.snapshot, options);
  const result = analyzeMessage(entry.snapshot, options);
  if (result.label !== "Safe") return "warned";
  return result.unvouched ? "unvouched" : "quiet";
}

const noOutcomes = () => Object.fromEntries(OUTCOMES.map((outcome) => [outcome, 0]));
const noCases = () => ({ total: 0, known: noOutcomes(), whenNew: noOutcomes() });

// Entries that name an `attackClass` (tests/fixtures/corpus-inbox.js), counted per class and kind by what the reader
// sees. A written set shows which shapes the rules read; it is no catch rate.
export function classReport(entries) {
  const rows = new Map();
  for (const entry of entries) {
    if (!rows.has(entry.attackClass)) rows.set(entry.attackClass, { phish: noCases(), legit: noCases() });
    const cases = rows.get(entry.attackClass)[entry.kind];
    cases.total++;
    cases.known[readerSees(entry, { isNewSender: false })]++;
    cases.whenNew[readerSees(entry, { isNewSender: true })]++;
  }
  return rows;
}

const CLASS_COLUMN = 20;
const outcomeCells = (counts) => OUTCOMES.map((outcome) => String(counts[outcome]).padStart(7)).join("");

export function formatClassReport(rows) {
  const lines = [
    "Inbox shapes: what the reader sees (warned, “Can’t vouch for this sender”, quiet)",
    "Class".padEnd(CLASS_COLUMN) + "kind   cases  sender known:         sender new:",
    "".padEnd(CLASS_COLUMN) + "              warned  vouch  quiet   warned  vouch  quiet",
  ];
  const totals = { phish: noCases(), legit: noCases() };
  const line = (name, kind, cases) =>
    name.padEnd(CLASS_COLUMN) +
    kind.padEnd(7) +
    String(cases.total).padStart(5) +
    " " +
    outcomeCells(cases.known) +
    " " +
    outcomeCells(cases.whenNew);
  for (const [attackClass, row] of rows) {
    for (const kind of ["phish", "legit"]) {
      lines.push(line(attackClass, kind, row[kind]));
      totals[kind].total += row[kind].total;
      for (const outcome of OUTCOMES) {
        totals[kind].known[outcome] += row[kind].known[outcome];
        totals[kind].whenNew[outcome] += row[kind].whenNew[outcome];
      }
    }
  }
  for (const kind of ["phish", "legit"]) lines.push(line("all classes", kind, totals[kind]));
  return lines.join("\n");
}

export function measure(entries) {
  const levels = {};
  const rules = new Map();
  const rule = (code) => {
    if (!rules.has(code)) rules.set(code, { caught: 0, phishFired: 0, legitFired: 0 });
    return rules.get(code);
  };
  const skipped = entries
    .filter((entry) => unchecked(entry.expect))
    .map((entry) => ({
      id: entry.id,
      kind: unchecked(entry.expect),
      why: entry.expect.why ?? "",
      label: analyzeMessage(entry.snapshot, corpusOptions(entry)).label,
    }));
  const scored = entries.filter((entry) => !unchecked(entry.expect));
  for (const level of Object.keys(sensitivities)) {
    const totals = {
      phish: 0,
      legit: 0,
      misses: 0,
      falseAlarms: 0,
      missed: [],
      alarmed: [],
      ifNew: { warned: 0, unvouched: 0, quiet: 0 },
    };
    for (const entry of scored) {
      const result = analyzeMessage(entry.snapshot, corpusOptions(entry, level));
      const flagged = result.label === "Suspicious" || result.label === "Likely phishing";
      const codes = new Set(result.findings.map(({ code }) => code));
      if (entry.kind === "phish") {
        totals.phish++;
        if (!flagged) {
          totals.misses++;
          totals.missed.push(entry.id);
          totals.ifNew[outcomeIfNew(entry.snapshot, corpusOptions(entry, level))]++;
        }
      } else {
        totals.legit++;
        if (flagged) {
          totals.falseAlarms++;
          totals.alarmed.push(entry.id);
        }
      }
      if (level !== "standard") continue;
      for (const code of codes) {
        const counts = rule(code);
        if (entry.kind === "phish") {
          counts.phishFired++;
          if (flagged) counts.caught++;
        } else counts.legitFired++;
      }
    }
    levels[level] = totals;
  }
  return { levels, rules, unchecked: skipped };
}

export function formatReport({ levels, rules, unchecked: skipped }) {
  const lines = ["Rule                              caught  fired-on-phish  fired-on-legit"];
  for (const [code, { caught, phishFired, legitFired }] of [...rules].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(
      code.padEnd(34) + String(caught).padStart(6) + String(phishFired).padStart(16) + String(legitFired).padStart(16),
    );
  }
  lines.push("");
  for (const [level, totals] of Object.entries(levels)) {
    lines.push(
      `${level}: ${totals.misses}/${totals.phish} phish missed, ${totals.falseAlarms}/${totals.legit} legit flagged`,
    );
    lines.push(
      `  if the senders of the missed phish are new: ${totals.ifNew.warned} warned, ${totals.ifNew.unvouched} “Can’t vouch for this sender”, ${totals.ifNew.quiet} still quiet`,
    );
    if (totals.missed.length) lines.push("  missed: " + totals.missed.join(", "));
    if (totals.alarmed.length) lines.push("  flagged legit: " + totals.alarmed.join(", "));
  }
  if (skipped.length) {
    lines.push("", "Not scored:");
    for (const { id, kind, why, label } of skipped) lines.push(`  ${id} (${kind}): ${why} [now: ${label}]`);
  }
  return lines.join("\n");
}

// Evasion survival: per transformation and sensitivity, how many phishing variants keep at least the
// original's label ("kept") and how many are still flagged at all; harmless transformations of legitimate mail
// must stay unflagged.
export function evasionReport(entries) {
  const rows = new Map(Object.keys(TRANSFORMS).map((name) => [name, { phish: 0, legit: 0, accepted: 0, levels: {} }]));
  const rank = { Safe: 0, Suspicious: 1, "Likely phishing": 2 };
  for (const { entry, transform, key, snapshot } of variants(entries)) {
    const row = rows.get(transform);
    row[entry.kind]++;
    if (entry.kind === "phish" && ACCEPTED_MISSES[key]) row.accepted++;
    for (const level of Object.keys(sensitivities)) {
      const counts = (row.levels[level] ??= { kept: 0, flagged: 0, originalFlagged: 0, legitFlagged: 0 });
      const before = analyzeMessage(entry.snapshot, corpusOptions(entry, level)).label;
      const after = analyzeMessage(snapshot, corpusOptions(entry, level)).label;
      if (entry.kind === "legit") {
        if (after !== "Safe") counts.legitFlagged++;
        continue;
      }
      if (rank[after] >= rank[before]) counts.kept++;
      if (after !== "Safe") counts.flagged++;
      if (before !== "Safe") counts.originalFlagged++;
    }
  }
  return rows;
}

const percent = (part, whole) => (whole ? Math.round((100 * part) / whole) + "%" : "-");

export function formatEvasionReport(rows) {
  const levels = Object.keys(sensitivities);
  const lines = [
    "Evasion survival: phish kept at least the original label / still flagged (flagged before); legit flagged",
    "Transformation    " + levels.map((level) => level.padEnd(30)).join(""),
  ];
  for (const [name, row] of rows) {
    const cells = levels.map((level) => {
      const counts = row.levels[level];
      if (!counts) return "".padEnd(30);
      const phish = row.phish
        ? `${percent(counts.kept, row.phish)} kept, ${counts.flagged}/${row.phish} (${counts.originalFlagged})`
        : "phish -";
      return (phish + (row.legit ? `; ${counts.legitFlagged}/${row.legit}` : "")).padEnd(30);
    });
    lines.push(name.padEnd(18) + cells.join("") + (row.accepted ? ` accepted misses: ${row.accepted}` : ""));
  }
  return lines.join("\n");
}

// Feedback notes exported from Settings: how often each rule shows up in false alarms and in missed phishing.
export function notesReport(notes) {
  const rules = new Map();
  let falseAlarms = 0;
  let missed = 0;
  for (const { codes, verdict } of notes) {
    if (verdict === "false-alarm") falseAlarms++;
    else if (verdict === "missed") missed++;
    else continue;
    for (const code of new Set(codes)) {
      if (!rules.has(code)) rules.set(code, { falseAlarm: 0, missed: 0 });
      rules.get(code)[verdict === "false-alarm" ? "falseAlarm" : "missed"]++;
    }
  }
  return { rules, falseAlarms, missed };
}

export function formatNotesReport({ rules, falseAlarms, missed }) {
  const lines = [
    `Feedback notes: ${falseAlarms} false alarm, ${missed} missed phishing`,
    "Rule                              false-alarm  missed",
  ];
  for (const [code, counts] of [...rules].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(code.padEnd(34) + String(counts.falseAlarm).padStart(11) + String(counts.missed).padStart(8));
  }
  return lines.join("\n");
}

// Real mail sorted into <folder>/phish and <folder>/legit as .eml files, or .mbox files as public corpora ship them
// (each message in an mbox becomes "<name>.mbox#<n>", counting from 1). The folder is gitignored.
export async function loadEmlFolder(folder, { headers = false } = {}) {
  const entries = [];
  for (const kind of ["phish", "legit"]) {
    let names = [];
    try {
      names = (await readdir(join(folder, kind))).filter((name) => /\.(eml|mbox)$/iu.test(name)).sort();
    } catch {
      continue;
    }
    for (const name of names) {
      const source = await readFile(join(folder, kind, name), "latin1");
      const messages = /\.mbox$/iu.test(name)
        ? splitMbox(source).map((message, index) => [`${name}#${index + 1}`, message])
        : [[name, source]];
      for (const [label, message] of messages) {
        const { snapshot, headerSource } = parseEml(message);
        const inspected =
          headers && snapshot.sender
            ? inspectHeaders(headerSource, { address: snapshot.sender.address }, { fromGmail: true })
            : null;
        const ownAddress = recipientAddress(headerSource);
        entries.push({
          id: `eml:${kind}/${label}`,
          kind,
          snapshot,
          ...(ownAddress && { ownAddress }),
          expect: kind === "phish" ? { atLeast: "Suspicious" } : { label: "Safe" },
          ...(inspected?.headers && { headers: inspected.headers }),
        });
      }
    }
  }
  return entries;
}

function parseCli(argv) {
  const options = { eml: null, headers: false, notes: null };
  for (let index = 0; index < argv.length; index++) {
    if (argv[index] === "--eml") options.eml = argv[++index];
    else if (argv[index] === "--headers") options.headers = true;
    else if (argv[index] === "--notes") options.notes = argv[++index];
    else throw new Error("Usage: npm run measure -- [--eml <folder>] [--headers] [--notes <exported-notes.json>]");
  }
  return options;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const options = parseCli(process.argv.slice(2));
  const fromRealMail = corpus.filter((entry) => entry.source === "real").length;
  console.log(
    `Corpus (${corpus.length} cases, ${fromRealMail} anonymised from real mail)\n` + formatReport(measure(corpus)),
  );
  console.log("\n" + formatEvasionReport(evasionReport(corpus)));
  console.log("\n" + formatClassReport(classReport(inboxCorpus)));
  if (options.eml) {
    const real = await loadEmlFolder(options.eml, options);
    console.log(
      `\nLocal .eml files (${real.length}) from ${options.eml}\n` +
        (real.length ? formatReport(measure(real)) : "No .eml files found in phish/ or legit/."),
    );
  }
  if (options.notes)
    console.log("\n" + formatNotesReport(notesReport(readExportedNotes(await readFile(options.notes, "utf8")))));
}
