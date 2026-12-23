const MAX_RESPONSE_PREFIX = 512 * 1024;
const END_OF_HEADERS = /\r\n\r\n|\n\n|\r\r/u;
const GMAIL_ORIGIN = "https://mail.google.com";
const MAIL_PATH = /^\/mail\/(?:u\/\d+\/?)?$/u;
const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeText(encoded) {
  return encoded.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/giu, (match, value) => {
    const entity = value.toLowerCase();
    if (!entity.startsWith("#")) return entities[entity];
    const code = entity.startsWith("#x") ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

function headerBlock(candidate) {
  const source = candidate.trimStart();
  const end = source.search(END_OF_HEADERS);
  if (end === -1) return null;
  const block = source.slice(0, end);
  return /^[-\w]+:/u.test(block) && /^from:/imu.test(block) ? block : null;
}

const decodeHtml = (encoded) => decodeText(encoded.replace(/<br\s*\/?>/giu, "\n"));
const OPEN_NAME = /<(pre|textarea)\b/giuy;
const CLOSE_TAG = { pre: /<\/pre\s*>/iuy, textarea: /<\/textarea\s*>/iuy };

function newScan() {
  return { from: 0, open: null };
}

// Reads HTML incrementally. `scan` remembers how far earlier chunks were
// checked, so each call only looks at new text (plus an unfinished tag).
// Every search jumps between "<" characters and tests one position, so no
// pattern can restart from each of many positions. Returns the first block of
// headers, or null when more data is needed.
function scanHtml(text, scan) {
  for (;;) {
    if (!scan.open) {
      let found = null;
      for (let at = text.indexOf("<", scan.from); at !== -1 && !found; at = text.indexOf("<", at + 1)) {
        OPEN_NAME.lastIndex = at;
        const name = OPEN_NAME.exec(text);
        if (!name) continue;
        const gt = text.indexOf(">", at);
        if (gt === -1) {
          scan.from = at;
          return null;
        }
        found = { tag: name[1].toLowerCase(), start: gt + 1 };
      }
      if (!found) {
        // Keep a trailing "<…" that may be the start of a tag split by a chunk
        // boundary (`</textarea` is the longest, 10 characters).
        const tail = text.lastIndexOf("<");
        scan.from = tail >= text.length - 10 && !text.includes(">", tail) ? Math.max(scan.from, tail) : text.length;
        return null;
      }
      scan.open = { ...found, searchFrom: found.start };
      scan.from = found.start;
    }
    const { tag, start } = scan.open;
    let end = null;
    for (let at = text.indexOf("</", scan.open.searchFrom); at !== -1 && !end; at = text.indexOf("</", at + 1)) {
      CLOSE_TAG[tag].lastIndex = at;
      const match = CLOSE_TAG[tag].exec(text);
      if (match) end = { index: at, next: at + match[0].length };
      else if (text.indexOf(">", at) === -1) {
        scan.open.searchFrom = at;
        break;
      }
    }
    if (!end) {
      if (scan.open.searchFrom === start) scan.open.searchFrom = Math.max(start, text.length - 1);
      return headerBlock(decodeHtml(text.slice(start)));
    }
    const block = headerBlock(decodeHtml(text.slice(start, end.index)));
    if (block) return block;
    scan.open = null;
    scan.from = end.next;
  }
}

function accountContext() {
  for (const script of document.querySelectorAll("head > script:not([src]), body > script:not([src])")) {
    const prefix = script.text.slice(0, 16 * 1024);
    const start = /(?:^|[;\n])\s*(?:(?:var|let|const)\s+|window\.)?GLOBALS\s*=\s*\[/u.exec(prefix);
    if (!start) continue;
    // Gmail keeps the account context at index 9. Only tokenize the prefix
    // of the array, which can contain quotes, nested values, or empty slots.
    const fields = prefix.slice(start.index + start[0].length);
    const tokens = /"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*'|[()[\]{},]|[^"'()[\]{},]+/guy;
    let depth = 0;
    let index = 0;
    let fieldStart = 0;
    for (let entry; (entry = tokens.exec(fields));) {
      const [token] = entry;
      if (depth === 0 && (token === "," || token === "]")) {
        if (index === 9) {
          const key = /^(['"])([a-f\d]{10,32})\1$/iu.exec(fields.slice(fieldStart, entry.index).trim());
          if (key) return key[2];
          break;
        }
        if (token === "]") break;
        index++;
        fieldStart = tokens.lastIndex;
      } else if (token === "[" || token === "(" || token === "{") depth++;
      else if (token === "]" || token === ")" || token === "}") depth--;
    }
  }
  return null;
}

function* originalUrls(message, { origin, pathname }) {
  if (origin !== GMAIL_ORIGIN || !MAIL_PATH.test(pathname)) return;
  const id = message.id?.replace(/^#/u, "") ?? "";
  const legacyId = message.legacyId || id;
  const identifiers = [];
  if (/^msg-(?:f:\d{1,24}|a:[rs]:?-?\d{1,24})$/u.test(id)) identifiers.push(["permmsgid", id]);
  if (/^[a-f\d]{12,16}$/iu.test(legacyId)) identifiers.push(["th", legacyId]);
  if (!identifiers.length) return;
  const context = accountContext();
  for (const [parameter, value] of identifiers) {
    const url = new URL(pathname, GMAIL_ORIGIN);
    url.searchParams.set(parameter, value);
    if (context) url.searchParams.set("ik", context);
    if (!context || parameter === "th") url.searchParams.set("ui", "2");
    url.searchParams.set("view", "om");
    yield url.href;

    // Gmail’s original download also supports an exact message identifier.
    url.searchParams.delete("ik");
    url.searchParams.delete("ui");
    for (const [key, entry] of [
      ["view", "att"],
      ["attid", "0"],
      ["disp", "comp"],
      ["safe", "1"],
    ]) {
      url.searchParams.set(key, entry);
    }
    yield url.href + "&zw";
  }
}

function sameOriginal(request, destination) {
  const target = new URL(destination);
  const expected = new URL(request);
  const account = (url) => url.pathname.replace(/\/$/u, "");
  return (
    target.origin === GMAIL_ORIGIN &&
    account(target) === account(expected) &&
    ["permmsgid", "th", "view", "attid", "disp", "safe"].every(
      (key) =>
        target.searchParams.get(key) === expected.searchParams.get(key) && target.searchParams.getAll(key).length <= 1,
    )
  );
}

async function readOriginal(url, signal) {
  const response = await fetch(url, {
    signal,
    mode: "same-origin",
    credentials: "same-origin",
    redirect: "follow",
    cache: "no-store",
    referrerPolicy: "no-referrer",
  });
  if (response.redirected && !sameOriginal(url, response.url)) return { status: "unreadable" };
  if (response.status === 401 || response.status === 403) return { status: "refused" };
  if (response.status === 429 || response.status >= 500) return { status: "unreachable" };
  if (!response.ok || !response.body) return { status: "unreadable" };
  const type = response.headers.get("content-type") ?? "";
  const html = /^text\/html(?:;|$)/iu.test(type);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let prefix = "";
  let size = 0;
  const scan = newScan();
  const extract = (text) => (html ? scanHtml(text, scan) : headerBlock(text));
  try {
    while (size < MAX_RESPONSE_PREFIX) {
      const { done, value } = await reader.read();
      if (done) {
        const source = extract(prefix + decoder.decode());
        return source ? { status: "loaded", source } : { status: "unreadable" };
      }
      const part = value.subarray(0, MAX_RESPONSE_PREFIX - size);
      size += part.byteLength;
      prefix += decoder.decode(part, { stream: true });
      const block = extract(prefix);
      if (block) return { status: "loaded", source: block };
    }
    return { status: "unreadable" };
  } finally {
    void reader.cancel().catch(() => {});
  }
}

// How much a failed request says, the most telling first: Gmail refused, Gmail answered without headers, no answer.
const TELLING = ["refused", "unreadable", "unreachable", "missing-message"];
const moreTelling = (first, second) => (TELLING.indexOf(second) < TELLING.indexOf(first) ? second : first);

export async function loadGmailHeaders(message, location, signal) {
  let status = "missing-message";
  for (const url of originalUrls(message, location)) {
    const result = await readOriginal(url, signal).catch(() => ({ status: "unreachable" }));
    signal.throwIfAborted();
    if (result.status === "loaded") return result;
    status = moreTelling(status, result.status);
  }
  return { status };
}
