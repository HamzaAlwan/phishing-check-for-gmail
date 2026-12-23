// Local record of which sender domains, and which addresses on free mail services, have written before.
// Kept only in chrome.storage.local (never synced), as salted SHA-256 hashes, bounded in size. It adds no points itself;
// analyze.js uses it in combinations and to decide whether an unflagged sender can be vouched for.
export const HISTORY_KEY = "senderHistory";
export const HISTORY_LIMIT = 2000;
// Free-mail addresses have a limit of their own, so they never push out a domain, which would then look new again.
export const ADDRESS_LIMIT = 500;
// A new install has no history, so every sender would look new; first contact counts only after two weeks.
export const WARMUP_MS = 14 * 86400000;
// Phases: absent, warming up (no first contact for WARMUP_MS after `startedAt`), active. An invalid stored value is
// replaced by a new history, which starts the warm-up again. An entry is unseen, first (the message that first
// recorded it stays "first" when checked again) or known. On a free mail service everyone shares the domain, so
// `addresses` keeps the same kind of entry per address. Its two weeks start at `addressesSince`, set by the first write
// that knows addresses: a history from an older version would otherwise make every known contact look new.
// Readers: the content script in each Gmail tab (src/content.js) reads the history, hashes with its salt and decides
// first contact. Writer: only the worker. The tab sends the entry (RECORD_CONTACT); the worker's one queue
// (createContactWriter) reads, merges and writes the whole object one entry at a time, so two tabs that record at
// the same moment both keep their entry. An entry hashed with another salt than the stored one is dropped.

// Gmail tab to worker: record one contact `{ salt, key, messageKey, addressKey? }`; the worker replies true once it is stored.
export const RECORD_CONTACT = "record-contact";

export async function contactKey(salt, value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + ":" + value));
  return Array.from(new Uint8Array(digest).slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function createHistory(now, salt) {
  return { version: 1, salt, startedAt: now, entries: {} };
}

export function validHistory(value) {
  return (
    Boolean(value) &&
    value.version === 1 &&
    typeof value.salt === "string" &&
    Number.isFinite(value.startedAt) &&
    Boolean(value.entries) &&
    typeof value.entries === "object" &&
    !Array.isArray(value.entries)
  );
}

function isFirst(entries, key, messageKey) {
  const entry = entries?.[key];
  return !entry || entry.first === messageKey;
}

export function isFirstContact(history, key, messageKey, now) {
  if (!validHistory(history) || now - history.startedAt < WARMUP_MS) return false;
  return isFirst(history.entries, key, messageKey);
}

export function isFirstAddress(history, key, messageKey, now) {
  if (!validHistory(history) || !Number.isFinite(history.addressesSince)) return false;
  if (now - history.addressesSince < WARMUP_MS) return false;
  return isFirst(history.addresses, key, messageKey);
}

// The entries with one contact added, without the least recently seen ones over `limit`.
function withEntry(entries, { key, messageKey, now, limit }) {
  const next = { ...entries, [key]: { first: entries?.[key]?.first ?? messageKey, seen: now } };
  const keys = Object.keys(next);
  if (keys.length > limit) {
    keys.sort((a, b) => next[a].seen - next[b].seen);
    for (const old of keys.slice(0, keys.length - limit)) delete next[old];
  }
  return next;
}

export function recordContact(history, key, messageKey, now) {
  return { ...history, entries: withEntry(history.entries, { key, messageKey, now, limit: HISTORY_LIMIT }) };
}

const HASH = /^[0-9a-f]{32}$/u;
// The Gmail tab makes the salt with crypto.randomUUID() (36 characters); anything longer or of other characters is
// not one of ours.
const SALT = /^[\w-]{1,64}$/u;
const isHash = (value) => typeof value === "string" && HASH.test(value);

// The stored history with one sent entry recorded, or null when the entry is malformed or was hashed with another
// salt than the stored history's (it was replaced after the tab read it). No valid history yet: a new one starts with
// the entry's salt.
export function mergeContact(stored, entry, now) {
  if (typeof entry?.salt !== "string" || !SALT.test(entry.salt) || !isHash(entry.key) || !isHash(entry.messageKey))
    return null;
  if (entry.addressKey !== undefined && !isHash(entry.addressKey)) return null;
  const history = validHistory(stored) ? stored : createHistory(now, entry.salt);
  if (history.salt !== entry.salt) return null;
  const { key, messageKey, addressKey } = entry;
  const addressesSince = Number.isFinite(history.addressesSince) ? history.addressesSince : now;
  const next = { ...recordContact(history, key, messageKey, now), addressesSince };
  if (!addressKey) return next;
  return {
    ...next,
    addresses: withEntry(history.addresses, { key: addressKey, messageKey, now, limit: ADDRESS_LIMIT }),
  };
}

// The worker's queue of history writes, of the same form as its notes queue: one at a time, and a failed write does
// not block the next. Each call resolves true when the entry was stored, false when it was dropped.
export function createContactWriter(area, clock = Date.now) {
  let previous = Promise.resolve();
  return (entry) => {
    const operation = previous.then(async () => {
      const { [HISTORY_KEY]: stored } = await area.get(HISTORY_KEY);
      const next = mergeContact(stored, entry, clock());
      if (!next) return false;
      await area.set({ [HISTORY_KEY]: next });
      return true;
    });
    previous = operation.catch(() => {});
    return operation;
  };
}
