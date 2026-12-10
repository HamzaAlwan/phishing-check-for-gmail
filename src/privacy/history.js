// Local record of which sender domains have written before. Kept only in chrome.storage.local (never synced),
// as salted SHA-256 hashes, bounded in size. It adds no points itself; analyze.js uses it only in combinations.
export const HISTORY_KEY = "senderHistory";
export const HISTORY_LIMIT = 2000;
// A new install has no history, so every sender would look new; first contact counts only after two weeks.
export const WARMUP_MS = 14 * 86400000;
// Phases: absent, warming up (no first contact for WARMUP_MS after `startedAt`), active. An invalid stored value is
// replaced by a new history, which starts the warm-up again. An entry is unseen, first (the message that first
// recorded it stays "first" when checked again) or known.
// Readers: the content script in each Gmail tab (src/content.js) reads the history, hashes with its salt and decides
// first contact. Writer: only the worker. The tab sends the entry (RECORD_CONTACT); the worker's one queue
// (createContactWriter) reads, merges and writes the whole object one entry at a time, so two tabs that record at
// the same moment both keep their entry. An entry hashed with another salt than the stored one is dropped.

// Gmail tab to worker: record one contact `{ salt, key, messageKey }`; the worker replies true once it is stored.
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

export function isFirstContact(history, key, messageKey, now) {
  if (!validHistory(history) || now - history.startedAt < WARMUP_MS) return false;
  const entry = history.entries[key];
  return !entry || entry.first === messageKey;
}

export function recordContact(history, key, messageKey, now) {
  const entries = { ...history.entries, [key]: { first: history.entries[key]?.first ?? messageKey, seen: now } };
  const keys = Object.keys(entries);
  if (keys.length > HISTORY_LIMIT) {
    keys.sort((a, b) => entries[a].seen - entries[b].seen);
    for (const old of keys.slice(0, keys.length - HISTORY_LIMIT)) delete entries[old];
  }
  return { ...history, entries };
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
  const history = validHistory(stored) ? stored : createHistory(now, entry.salt);
  if (history.salt !== entry.salt) return null;
  return recordContact(history, entry.key, entry.messageKey, now);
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
