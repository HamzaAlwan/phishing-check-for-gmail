// Turns a real .eml file into a corpus entry with the identity removed and the evidence kept.
//   npm run anonymise -- mail-samples/phish/2026-11-invoice.eml --kind phish --id real-invoice-bank-change [options]
// Options: --note "<text>"  --name <word> (extra personal name to replace, repeatable)
//          --replace-domain old=new (repeatable)  --invent-domain <domain> (an invented .example look-alike)
//          --replace old=new (any text, also in the sender's address and link paths; repeatable)
//          --message <n> (message n of an .mbox file)  --accepted "<reason>" (a real miss or false alarm today)
//          --origin "<corpus and message>"  --preview (print only)  --yes (save without asking, for a reviewed batch)
// Kept exactly: the sender's domain, link hosts and paths, wording, attachment names. Replaced: the recipient's
// address and (non-free-mail) domain, personal names from To/Cc and --name, other people's addresses, and account
// numbers and codes (same-length dummies). The script prints a before/after diff and writes only after you type
// "save" in an interactive terminal, or with --yes. Input must sit in the gitignored mail-samples/ folder. It never
// uses the network.
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseEml, parseMailbox, recipientAddress, splitHeaders, splitMbox } from "./eml.mjs";
import { defaultCatalog } from "../src/detection/catalog.js";
import { describeHostname } from "../src/detection/domains.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const SAMPLES = join(ROOT, "mail-samples");
export const OUTPUT = join(ROOT, "tests", "fixtures", "corpus-real.js");
export const RECIPIENT_DOMAIN = "recipient.example";
const END_MARKER = "  // END OF ENTRIES (the anonymiser inserts above this line)";

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
const ADDRESS = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}/gu;
// Account numbers, IBANs, card numbers, codes: four or more digits, optionally grouped by spaces or dashes, and
// letter-digit tokens of six or more characters with at least two digits.
const NUMBER_RUN = /\d(?:[ -]?\d){3,}/gu;
const CODE_TOKEN = /\b(?=[A-Za-z0-9]{6,40}\b)(?=[0-9]*[A-Za-z])(?=(?:[A-Za-z]*\d){2})[A-Za-z0-9]{6,40}\b/gu;
const DUMMY_DIGITS = "1234567890";

function dummy(token) {
  let digit = 0;
  return token.replace(/[0-9A-Za-z]/gu, (character) => (/\d/u.test(character) ? DUMMY_DIGITS[digit++ % 10] : "X"));
}

// A structurally similar invented domain under the reserved .example ending: same label lengths, hyphens and digits.
export function inventDomain(domain) {
  const { domainWithoutSuffix } = describeHostname(domain);
  let letter = 0;
  const label = (domainWithoutSuffix || domain).replace(/[a-z]/giu, () => "qxzvmb"[letter++ % 6]);
  return label + ".example";
}

function recipients(fields) {
  const list = [];
  for (const name of ["to", "cc", "delivered-to", "x-original-to"]) {
    for (const field of fields.filter((item) => item.name === name)) {
      for (const part of field.value.split(",")) {
        const mailbox = parseMailbox(part);
        if (mailbox.address) list.push(mailbox);
      }
    }
  }
  return list;
}

function nameWords(names) {
  return [
    ...new Set(names.flatMap((name) => name.split(/[\s,."'()<>]+/u)).filter((word) => /^\p{Lu}\p{L}{1,}$/u.test(word))),
  ];
}

// Builds the replacement list, then applies it to every text field; link hosts and paths are protected, except for
// domains and words named with --replace-domain or --replace, which change everywhere, the sender's address included.
export function anonymise(source, { names = [], replaceDomains = {}, replaceWords = {} } = {}) {
  const { snapshot, headerSource } = parseEml(source);
  const { fields } = splitHeaders(String(headerSource));
  const to = recipients(fields);
  const senderAddress = snapshot.sender?.address ?? "";
  const patterns = (pairs) => Object.entries(pairs).map(([from, into]) => [new RegExp(escape(from), "giu"), into]);
  const replacements = patterns(replaceDomains);
  // Words are replaced after the recipient's address and domain, so a word inside them cannot hide either.
  const wordReplacements = patterns(replaceWords);
  const replaceAll = (text) =>
    [...replacements, ...wordReplacements].reduce((result, [pattern, into]) => result.replace(pattern, into), text);
  const placeholders = new Map();
  for (const word of nameWords([...to.map(({ name }) => name).filter((name) => !name.includes("@")), ...names])) {
    placeholders.set(word, "Person" + String.fromCharCode(65 + (placeholders.size % 26)));
  }
  const recipientDomains = new Set(
    to
      .map(({ address }) => address.split("@")[1])
      .filter(
        (domain) =>
          domain &&
          !defaultCatalog.freeMail?.has(describeHostname(domain).organization) &&
          describeHostname(domain).organization !== describeHostname(senderAddress.split("@")[1] ?? "").organization,
      ),
  );

  // What must not survive even inside an encoded token: the recipients' addresses, their domains and the names.
  const needles = [...to.map(({ address }) => address), ...recipientDomains, ...placeholders.keys()]
    .map((needle) => needle.toLowerCase())
    .filter((needle) => needle.length >= 3);
  // Phishing links often carry the recipient's address in base64 ("#am9zZUBleGFtcGxl..."), so a token that decodes
  // to text naming a recipient is decoded, cleaned and encoded again in the same alphabet.
  // The cleaned token is set aside until the end, so the number and code dummies below do not garble it.
  const cleanEncoded = (text, kept) =>
    text.replace(/[A-Za-z0-9+/_-]{12,}={0,2}/gu, (token) => {
      const decoded = Buffer.from(token.replace(/-/gu, "+").replace(/_/gu, "/"), "base64").toString("latin1");
      if (!needles.some((needle) => decoded.toLowerCase().includes(needle))) return token;
      let encoded = Buffer.from(cleanText(decoded), "latin1").toString("base64");
      if (/[-_]/u.test(token)) encoded = encoded.replace(/\+/gu, "-").replace(/\//gu, "_");
      return sentinel(kept, token.endsWith("=") ? encoded : encoded.replace(/=+$/u, ""));
    });
  // Link hosts are evidence wherever they appear: a host shown as a link's text must stay equal to the host it links
  // to, or the dummies below would invent a mismatch. Hosts that name a recipient are not protected.
  const hosts = [
    ...new Set(
      snapshot.links.flatMap(({ href }) => {
        try {
          const url = new URL(href);
          return /^https?:$/u.test(url.protocol) ? [url.hostname] : [];
        } catch {
          return [];
        }
      }),
    ),
  ]
    .filter((host) => host.length >= 4 && !needles.some((needle) => host.toLowerCase().includes(needle)))
    .sort((a, b) => b.length - a.length);
  const sentinel = (kept, value) =>
    "\u0000" + "ENC" + [...String(kept.push(value) - 1)].map((digit) => "abcdefghij"[digit]).join("") + "\u0000";
  const cleanText = (text) => {
    const kept = [];
    let result = cleanEncoded(String(text), kept);
    for (const host of hosts)
      result = result.replace(new RegExp(`(?<![\\w.-])${escape(host)}(?![\\w-])`, "giu"), () =>
        sentinel(kept, replaceAll(host)),
      );
    for (const [pattern, into] of replacements) result = result.replace(pattern, into);
    // An address written with %40 for "@" (inside a link fragment or path) is still an address.
    result = result.replace(/([A-Za-z0-9._+-]{1,64})%40([A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})+)/giu, "$1@$2");
    result = result.replace(ADDRESS, (address) => {
      const lower = address.toLowerCase();
      if (lower === senderAddress) return address;
      if (to.some((item) => item.address === lower)) return "recipient@" + RECIPIENT_DOMAIN;
      return "someone@" + address.split("@")[1];
    });
    for (const domain of recipientDomains) result = result.replace(new RegExp(escape(domain), "giu"), RECIPIENT_DOMAIN);
    for (const [pattern, into] of wordReplacements) result = result.replace(pattern, into);
    for (const [word, placeholder] of placeholders)
      result = result.replace(new RegExp(`(?<!\\p{L})${escape(word)}(?!\\p{L})`, "giu"), placeholder);
    return result
      .replace(NUMBER_RUN, dummy)
      .replace(CODE_TOKEN, dummy)
      .replace(
        /\u0000ENC([a-j]+)\u0000/gu,
        (_, index) => kept[Number([...index].map((letter) => letter.charCodeAt(0) - 97).join(""))],
      );
  };
  const cleanHref = (href) => {
    let url;
    try {
      url = new URL(href);
    } catch {
      return cleanText(href);
    }
    // mailto:, tel: and other non-web links carry the address or number itself, so all of it is cleaned.
    if (!/^https?:$/u.test(url.protocol)) return cleanText(href);
    // The recipient's own domain is private even as a link host (a fake webmail page under it, a real intranet link).
    const ownDomains = (text) =>
      [...recipientDomains].reduce(
        (result, domain) => result.replace(new RegExp(escape(domain), "giu"), RECIPIENT_DOMAIN),
        replaceAll(text),
      );
    url.hostname = ownDomains(url.hostname);
    url.pathname = ownDomains(url.pathname);
    // The host and path are evidence and stay; query values and the fragment can carry the recipient and codes.
    const params = new URLSearchParams();
    for (const [key, value] of url.searchParams) params.append(key, cleanText(value));
    url.search = params.toString();
    if (url.hash) url.hash = cleanText(url.hash.slice(1));
    url.username = "";
    url.password = "";
    return url.href;
  };
  const sender = snapshot.sender
    ? {
        name: cleanText(snapshot.sender.name),
        address: replaceAll(senderAddress),
      }
    : null;
  // The mailbox the message reached, anonymised like every other mention of it, so own-address rules still run.
  const own = recipientAddress(headerSource);
  const ownAddress = own
    ? defaultCatalog.freeMail?.has(describeHostname(own.split("@")[1]).organization)
      ? "recipient@" + own.split("@")[1]
      : "recipient@" + RECIPIENT_DOMAIN
    : undefined;
  return {
    ownAddress,
    before: snapshot,
    after: {
      sender,
      links: snapshot.links.map(({ text, href }) => ({ text: cleanText(text), href: cleanHref(href) })),
      text: cleanText(snapshot.text),
      attachments: snapshot.attachments.map(replaceAll),
      images: snapshot.images,
      hiddenText: snapshot.hiddenText,
    },
  };
}

function lines(snapshot) {
  return [
    "From: " + (snapshot.sender ? `${snapshot.sender.name} <${snapshot.sender.address}>` : "(none)"),
    ...String(snapshot.text ?? "")
      .split("\n")
      .map((line) => "Text: " + line),
    ...snapshot.links.map(({ text, href }) => `Link: ${text} -> ${href}`),
    ...snapshot.attachments.map((name) => "File: " + name),
  ];
}

// Side by side, changed lines only, plus a count of unchanged ones.
export function sideBySide(before, after, width = 70) {
  const left = lines(before);
  const right = lines(after);
  const cut = (text) => (text.length > width ? text.slice(0, width - 1) + "…" : text.padEnd(width));
  const out = [cut("BEFORE (real, not saved)") + " | AFTER (would be saved)"];
  let same = 0;
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    if (left[index] === right[index]) same++;
    else out.push(cut(left[index] ?? "") + " | " + (right[index] ?? ""));
  }
  out.push(
    `${same} line(s) unchanged. Check every AFTER line for names, addresses, numbers and anything else private.`,
  );
  return out.join("\n");
}

// `accepted` records a real miss or false alarm the rules make today: the expected label stays the truth, and the
// corpus test checks the entry still fails, so the note is removed once a rule change fixes it.
export function corpusEntry({ id, kind, note, accepted, origin }, snapshot, { ownAddress } = {}) {
  if (!/^real-[a-z0-9-]{3,80}$/u.test(id)) throw new Error("--id must look like real-<words-with-dashes>.");
  if (kind !== "phish" && kind !== "legit") throw new Error("--kind must be phish or legit.");
  const expect = kind === "phish" ? { atLeast: "Suspicious" } : { label: "Safe" };
  if (accepted) expect[kind === "phish" ? "acceptedMiss" : "acceptedFalseAlarm"] = accepted;
  return {
    id,
    kind,
    snapshot,
    ...(ownAddress && { ownAddress }),
    expect,
    note: note || "Anonymised from real mail.",
    source: "real",
    ...(origin && { origin }),
  };
}

export function insertEntry(fileText, entry) {
  if (!fileText.includes(END_MARKER)) throw new Error("The corpus file has no end marker; not writing.");
  if (fileText.includes(JSON.stringify(entry.id))) throw new Error(`An entry called ${entry.id} already exists.`);
  const block =
    JSON.stringify(entry, null, 2)
      .split("\n")
      .map((line) => "  " + line)
      .join("\n") + ",\n";
  return fileText.replace(END_MARKER, block + END_MARKER);
}

// Real mail may only be read from the gitignored mail-samples folder, so it can never be committed by accident.
export function checkInputPath(path, samples = SAMPLES) {
  const full = resolve(path);
  const inside = relative(samples, full);
  if (!inside || inside.startsWith("..") || inside.startsWith(sep) || resolve(samples, inside) !== full) {
    throw new Error(
      `Put the .eml file in ${relative(ROOT, samples)}/ (ignored by git) and run the script on it there.`,
    );
  }
  return full;
}

// Shows the diff, asks, and writes only on an exact "save". `ask` and `write` are injected so tests run without a terminal.
export async function confirmAndSave({ diff, entry, ask, read, write, print = console.log }) {
  print(diff);
  print("\nEntry to add:\n" + JSON.stringify(entry, null, 2));
  const answer = await ask(
    `\nType "save" to add ${entry.id} to tests/fixtures/corpus-real.js. Anything else cancels: `,
  );
  if (answer.trim() !== "save") {
    print("Cancelled. Nothing was written.");
    return false;
  }
  await write(insertEntry(await read(), entry));
  print(`Saved ${entry.id}. Run npm test, then commit tests/fixtures/corpus-real.js.`);
  return true;
}

export function parseCli(argv) {
  const options = { names: [], replaceDomains: {}, replaceWords: {}, inventDomains: [] };
  const pair = (flag, text) => {
    const at = String(text).indexOf("=");
    if (at < 1 || at === String(text).length - 1) throw new Error(`${flag} needs old=new.`);
    return [text.slice(0, at), text.slice(at + 1)];
  };
  for (let index = 0; index < argv.length; index++) {
    const value = argv[index];
    if (value === "--kind") options.kind = argv[++index];
    else if (value === "--id") options.id = argv[++index];
    else if (value === "--note") options.note = argv[++index];
    else if (value === "--name") options.names.push(argv[++index]);
    else if (value === "--replace-domain") {
      const [from, into] = pair(value, argv[++index]);
      options.replaceDomains[from] = into;
    } else if (value === "--replace") {
      const [from, into] = pair(value, argv[++index]);
      options.replaceWords[from] = into;
    } else if (value === "--invent-domain") options.inventDomains.push(argv[++index]);
    else if (value === "--message") options.message = Number(argv[++index]);
    else if (value === "--accepted") options.accepted = argv[++index];
    else if (value === "--origin") options.origin = argv[++index];
    else if (value === "--yes") options.yes = true;
    else if (value === "--preview") options.preview = true;
    else if (!value.startsWith("--") && !options.file) options.file = value;
    else throw new Error(`Unknown option ${value}.`);
  }
  for (const domain of options.inventDomains) options.replaceDomains[domain] = inventDomain(domain);
  if (!options.file || !options.kind || !options.id)
    throw new Error("Usage: npm run anonymise -- <mail-samples/...eml> --kind phish|legit --id real-<name> [options]");
  if (/\.mbox$/iu.test(options.file) !== Number.isInteger(options.message))
    throw new Error(
      "--message <n> (counting from 1) picks one message, and is needed exactly when the file is an .mbox.",
    );
  if (options.accepted !== undefined && String(options.accepted).trim().length < 20)
    throw new Error("--accepted needs a one-line reason of at least 20 characters.");
  return options;
}

// One message from the file: the whole .eml, or message n of an .mbox.
export function pickMessage(source, message) {
  if (message === undefined) return source;
  const messages = splitMbox(source);
  if (message < 1 || message > messages.length) throw new Error(`--message must be 1 to ${messages.length}.`);
  return messages[message - 1];
}

// The command line. --preview prints and writes nothing; --yes writes without asking, for a reviewed batch run
// (the diff is still printed); otherwise a person types "save" in a terminal, as before.
export async function run(argv, { read, write, readMail, ask, isTTY, print = console.log }) {
  const options = parseCli(argv);
  const file = checkInputPath(options.file);
  if (!options.yes && !options.preview && !isTTY)
    throw new Error("Saving needs an interactive terminal, so the diff is reviewed by a person (or --preview, --yes).");
  const { before, after, ownAddress } = anonymise(pickMessage(await readMail(file), options.message), options);
  const entry = corpusEntry(options, after, { ownAddress });
  const diff = sideBySide(before, after);
  if (options.preview) {
    print(diff + "\n\nEntry (preview, not saved):\n" + JSON.stringify(entry, null, 2));
    return false;
  }
  return confirmAndSave({ diff, entry, ask: options.yes ? async () => "save" : ask, read, write, print });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const terminal = process.stdin.isTTY ? createInterface({ input: process.stdin, output: process.stdout }) : null;
  try {
    await run(process.argv.slice(2), {
      read: () => readFile(OUTPUT, "utf8"),
      write: (text) => writeFile(OUTPUT, text),
      readMail: (file) => readFile(file, "latin1"),
      ask: (question) => terminal.question(question),
      isTTY: Boolean(process.stdin.isTTY),
    });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    terminal?.close();
  }
}
