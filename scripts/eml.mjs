// Minimal .eml reader for the measurement script: only what the detector uses (From, visible text, links with
// their text, attachment names, image counts, headers). Local files only; nothing is fetched or sent.
import { readFileSync } from "node:fs";
import { summarizeImages } from "../src/providers/gmail.js";

const MAX_SOURCE = 5 * 1024 * 1024;

function decodeBytes(bytes, charset = "utf-8") {
  try {
    return new TextDecoder(charset.toLowerCase().replace(/^"|"$/gu, "")).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

const latin1Bytes = (text) => Uint8Array.from(text, (character) => character.charCodeAt(0) & 0xff);

function quotedPrintable(text) {
  const joined = text.replace(/=\r?\n/gu, "");
  const bytes = [];
  for (let index = 0; index < joined.length; index++) {
    const hex = joined[index] === "=" ? joined.slice(index + 1, index + 3) : "";
    if (/^[0-9a-f]{2}$/iu.test(hex)) {
      bytes.push(parseInt(hex, 16));
      index += 2;
    } else bytes.push(joined.charCodeAt(index) & 0xff);
  }
  return Uint8Array.from(bytes);
}

// A header written in raw UTF-8 (common in spam and in some mailers) and read from disk byte by byte.
function rawUtf8(value) {
  if (!/[\x80-\xff]/u.test(value) || /[^\x00-\xff]/u.test(value)) return value;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(latin1Bytes(value));
  } catch {
    return value;
  }
}

function encodedWords(value) {
  return rawUtf8(value)
    .replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/giu, (_, charset, kind, text) =>
      kind.toLowerCase() === "b"
        ? decodeBytes(Buffer.from(text, "base64"), charset)
        : decodeBytes(quotedPrintable(text.replaceAll("_", " ")), charset),
    )
    .replace(/\?=\s+=\?/gu, "?==?");
}

export function splitHeaders(source) {
  const at = source.search(/\r?\n\r?\n/u);
  const head = at < 0 ? source : source.slice(0, at);
  const body = at < 0 ? "" : source.slice(at).replace(/^\r?\n\r?\n/u, "");
  const fields = [];
  for (const line of head.split(/\r?\n/u)) {
    if (/^[ \t]/u.test(line) && fields.length) fields[fields.length - 1].value += " " + line.trim();
    else {
      const colon = line.indexOf(":");
      if (colon > 0)
        fields.push({ name: line.slice(0, colon).trim().toLowerCase(), value: line.slice(colon + 1).trim() });
    }
  }
  return { head, fields, body };
}

const field = (fields, name) => fields.find((item) => item.name === name)?.value ?? "";

function parameter(value, name) {
  const extended = new RegExp(`;\\s*${name}\\*=([^;]+)`, "iu").exec(value)?.[1];
  if (extended) {
    const text = extended.trim().replace(/^"|"$/gu, "").split("'")[2] ?? "";
    try {
      return decodeURIComponent(text);
    } catch {
      return text;
    }
  }
  const plain = new RegExp(`;\\s*${name}=("([^"]*)"|[^;\\s]+)`, "iu").exec(value);
  return plain ? encodedWords(plain[2] ?? plain[1]) : "";
}

export function parseMailbox(value) {
  const decoded = encodedWords(value);
  const angle = /<([^<>@\s]+@[^<>\s]+)>/u.exec(decoded);
  const address = angle?.[1] ?? /[^\s<>"]+@[^\s<>"]+/u.exec(decoded)?.[0] ?? "";
  const name = angle ? decoded.slice(0, angle.index).trim().replace(/^"|"$/gu, "").trim() : "";
  return { name: name || address, address: address.toLowerCase() };
}

// The mailbox the message was delivered to, which Gmail always knows (the extension reads it from the page title):
// Delivered-To, else a To line naming exactly one address. Rules about the user's own address and domain need it.
export function recipientAddress(headerSource) {
  const { fields } = splitHeaders(String(headerSource));
  const valid = (address) => (/^[^@\s]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}$/u.test(address) ? address : "");
  const delivered = fields.find(({ name }) => name === "delivered-to");
  if (delivered) return valid(parseMailbox(delivered.value).address) || undefined;
  const to = fields.filter(({ name }) => name === "to").flatMap(({ value }) => value.split(","));
  return (to.length === 1 && valid(parseMailbox(to[0]).address)) || undefined;
}

function partBody({ fields, body }) {
  const type = field(fields, "content-type");
  const encoding = field(fields, "content-transfer-encoding").toLowerCase();
  const charset = parameter(type, "charset") || "utf-8";
  const bytes =
    encoding === "base64"
      ? Buffer.from(body.replace(/\s+/gu, ""), "base64")
      : encoding === "quoted-printable"
        ? quotedPrintable(body)
        : latin1Bytes(body);
  // An 8bit or unmarked body read from disk holds the raw bytes one per character, so it is decoded with its
  // charset too; text with characters above 0xff was already decoded by whoever built the string.
  return encoding === "base64" ||
    encoding === "quoted-printable" ||
    (/[\x80-\xff]/u.test(body) && !/[^\x00-\xff]/u.test(body))
    ? decodeBytes(bytes, charset)
    : body;
}

function walk(part, found) {
  const type = field(part.fields, "content-type").toLowerCase() || "text/plain";
  const disposition = field(part.fields, "content-disposition");
  const name = parameter(disposition, "filename") || parameter(field(part.fields, "content-type"), "name");
  if (type.startsWith("multipart/")) {
    const boundary = parameter(field(part.fields, "content-type"), "boundary");
    if (!boundary) return;
    const pieces = part.body.split("--" + boundary);
    for (const piece of pieces.slice(1)) {
      if (piece.startsWith("--")) break;
      walk(splitHeaders(piece.replace(/^\r?\n/u, "")), found);
    }
    return;
  }
  if (name && (/^attachment/iu.test(disposition) || !type.startsWith("text/"))) {
    if (!type.startsWith("image/") || /^attachment/iu.test(disposition)) found.attachments.push(name);
    return;
  }
  if (type.startsWith("text/html") && !found.html) found.html = partBody(part);
  else if (type.startsWith("text/plain") && !found.plain) found.plain = partBody(part);
}

// Every named character reference of the HTML standard ("Kappa" to "Κ"), from https://html.spec.whatwg.org/entities.json
// (WHATWG, CC BY 4.0). Phishing writes look-alike letters this way ("&Kappa;eep the same &rho;assword"), and a browser
// shows the letters, so the measurement must read them too.
const ENTITIES = JSON.parse(readFileSync(new URL("./html-entities.json", import.meta.url), "utf8"));
const NO_BREAK_SPACE = "\u00a0";

// Names are case-sensitive, as in a browser; an unknown name stays as written. A no-break space becomes a plain one.
export function decodeEntities(text) {
  return text
    .replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,30});/giu, (match, code) => {
      if (code[0] === "#") {
        const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : match;
      }
      return Object.hasOwn(ENTITIES, code) ? ENTITIES[code] : match;
    })
    .replaceAll(NO_BREAK_SPACE, " ");
}

function htmlText(html) {
  return decodeEntities(
    html
      .replace(/<(script|style|head|title)\b[\s\S]*?<\/\1\s*>/giu, " ")
      .replace(/<!--[\s\S]*?-->/gu, " ")
      .replace(/<[^>]*\bstyle\s*=\s*["'][^"']*display\s*:\s*none[^"']*["'][^>]*>[\s\S]*?<\/[a-z0-9]+\s*>/giu, " ")
      .replace(/<(br|\/p|\/div|\/tr|\/li|\/h[1-6]|\/table)\b[^>]*>/giu, "\n")
      .replace(/<[^>]*>/gu, " "),
  )
    .replace(/[ \t\f\v ]+/gu, " ")
    .replace(/ *\n */gu, "\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}

function htmlLinks(html) {
  const links = [];
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]{0,4000}?)<\/a\s*>/giu)) {
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/iu.exec(match[1]);
    if (!href) continue;
    const text = htmlText(match[2]) || (/\balt\s*=\s*"([^"]*)"/iu.exec(match[2])?.[1] ?? "");
    links.push({ text: text.slice(0, 512), href: decodeEntities(href[1] ?? href[2] ?? href[3]) });
  }
  return links;
}

function htmlImages(html) {
  const sizes = [];
  for (const match of html.matchAll(/<img\b([^>]*)>/giu)) {
    const size = (name) =>
      Number(
        new RegExp(`\\b${name}\\s*=\\s*["']?(\\d{1,5})`, "iu").exec(match[1])?.[1] ??
          new RegExp(`${name}\\s*:\\s*(\\d{1,5})px`, "iu").exec(match[1])?.[1] ??
          600,
      );
    sizes.push({ width: size("width"), height: size("height") });
  }
  return sizes;
}

// Styling that hides text from the reader: an approximation of the extension's in-page check.
const HIDDEN_STYLE =
  /style\s*=\s*["'][^"']*(?:font-size\s*:\s*0(?:px)?\s*[;"']|opacity\s*:\s*0(?:\.0+)?\s*[;"']|max-height\s*:\s*0(?:px)?\s*[;"'][^"']*overflow\s*:\s*hidden|color\s*:\s*transparent)/iu;

// An mbox file (one "From " envelope line before each message, as public corpora ship them) split into messages.
// Only a line shaped like an envelope ("From sender Mon Jan  6 ...") starts a message, so an unquoted "From " in a
// body does not split it. Lines quoted as ">From " (mboxrd) lose one ">"; a file with no envelope line is one message.
const ENVELOPE = /\r?\n(?=From \S+\s+[A-Z][a-z]{2} [A-Z][a-z]{2}\s+\d)/u;
export function splitMbox(source) {
  const text = String(source);
  if (!text.startsWith("From ")) return text.trim() ? [text] : [];
  return text
    .split(ENVELOPE)
    .map((message) => message.replace(/^From [^\n]*\n/u, "").replace(/^>(>*From )/gmu, "$1"))
    .filter((message) => message.trim());
}

export function parseEml(source) {
  // A saved message can start with its mbox envelope line ("From sender date"), which is not a header.
  const text = String(source)
    .replace(/^From [^\n]*\n/u, "")
    .slice(0, MAX_SOURCE);
  const root = splitHeaders(text);
  const found = { attachments: [], html: "", plain: "" };
  walk(root, found);
  const from = parseMailbox(field(root.fields, "from"));
  const visible = found.html ? htmlText(found.html) : found.plain;
  const links = found.html
    ? htmlLinks(found.html)
    : // Like mail clients' linkifiers, a sentence's closing punctuation after an address is not part of it.
      Array.from(found.plain.matchAll(/https?:\/\/[^\s<>"')]+/gu), ([match]) => {
        const href = match.replace(/[.,;:!?]+$/u, "");
        return { text: href, href };
      });
  return {
    snapshot: {
      sender: from.address ? from : null,
      links,
      text: visible,
      attachments: [...new Set(found.attachments)],
      images: summarizeImages(found.html ? htmlImages(found.html) : [], visible.replace(/\s+/gu, "").length),
      hiddenText: Boolean(found.html) && HIDDEN_STYLE.test(found.html),
    },
    subject: encodedWords(field(root.fields, "subject")),
    headerSource: root.head,
  };
}
