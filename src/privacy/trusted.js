const BUDGET_BYTES = 7500;

export function fitsSyncBudget(list) {
  return new TextEncoder().encode(JSON.stringify(list)).length <= BUDGET_BYTES;
}

export function addEntry(list, value, normalize) {
  const entry = normalize(value);
  if (!entry) return { list, result: "invalid", entry: null };
  if (list.includes(entry)) return { list, result: "exists", entry };
  return { list: [...list, entry], result: "added", entry };
}

export function removeEntry(list, value, normalize) {
  const entry = normalize(value);
  if (!entry) return { list, result: "invalid", entry: null };
  if (!list.includes(entry)) return { list, result: "missing", entry };
  return { list: list.filter((item) => item !== entry), result: "removed", entry };
}

// An unreadable stored list (lost key or corrupt record) counts as empty so the user can re-enter it.
export function recoverTrusted(readResult) {
  if (readResult?.ok === true && Array.isArray(readResult.list)) {
    return { list: readResult.list.filter((entry) => typeof entry === "string"), reset: false };
  }
  return { list: [], reset: true };
}

// Only a record that cannot be decrypted or parsed is "unreadable". Any other error (key store, IndexedDB) is rethrown.
export async function readStored(record, unseal) {
  try {
    return { ok: true, list: await unseal(record) };
  } catch (error) {
    if (error?.name === "UnreadableRecordError") return { ok: false };
    throw error;
  }
}

// Older versions kept the list in sync.allowlist; the current one keeps it sealed in local.trustedSenders.
// `stored` is null (no local record), { ok: true, list } or { ok: false } (cannot decrypt), as readStored returns it.
// A key-store error is thrown by the unseal before this runs. The caller seals and stores `list` when `write` is true,
// and, only after that write succeeded, deletes the synced key when `dropSync` is true or sets it to `keepSync` when
// that is present.
//
// | State                  | sync.allowlist | local list | list                         | reset | partial | write          | dropSync          | keepSync              |
// | ---------------------- | -------------- | ---------- | ---------------------------- | ----- | ------- | -------------- | ----------------- | --------------------- |
// | Empty                  | absent / empty | absent     | []                           | no    | no      | no             | if the key exists | absent                |
// | Legacy                 | non-empty      | absent     | synced list                  | no    | no      | yes            | yes               | absent                |
// | Current                | absent         | readable   | local list                   | no    | no      | no             | no                | absent                |
// | Both                   | non-empty      | readable   | local, then synced it lacks  | no    | no      | if any added   | yes               | absent                |
// | Unreadable             | absent         | unreadable | []                           | yes   | no      | no             | no                | absent                |
// | Unreadable plus legacy | non-empty      | unreadable | synced list                  | no    | yes     | yes            | yes               | absent                |
//
// | Over budget            | non-empty      | any        | as above, without the entries| as    | as      | if any added   | no                | the entries left out, |
// |                        |                |            | that do not fit              | above | above   |                |                   | unless the copy holds |
// |                        |                |            |                              |       |         |                |                   | exactly those already |
//
// | Removed here           | holds an entry | any        | as above, without that entry | as    | as      | as above       | as above; it is   | never holds that      |
// |                        | in `removed`   |            |                              | above | above   |                | never left out    | entry                 |
//
// `partial` is present only when true; readPrivateSettings reports it as `trustedReset`, like `reset`, but unlike
// `reset` it does not make editTrusted answer "unreadable". The caller that writes a partial plan (a read or an edit)
// also leaves the TRUSTED_PARTIAL marker, so later reads keep reporting `trustedReset` until a Settings form save.
//
// `removed` is the record of entries the user removed here (recordRemoved); an empty array when that record is missing
// or cannot be read. A synced entry in it is never merged, in any row: like a merged entry, it leaves the synced copy
// (it never counts as left out, so it is never in `keepSync`). This keeps a removed sender out when an old-version
// device writes its full list to sync again.
//
// Synced entries are compared after `normalize`; one that does not normalize is dropped, and they are added in order
// only while the list still fits the budget. A valid synced entry that does not fit stays in the synced copy, and
// only such entries do: a merged entry the user later removes cannot return. A later read merges a left-out entry
// once it fits. If the rewrite fails the copy stays as it was and the next read tries again; changeTrusted
// (preferences.js) therefore also drops an entry it removes from the synced copy.
export function planTrustedRead({ stored, syncList, hasSyncKey, normalize, removed = [] }) {
  const local = stored ? recoverTrusted(stored) : { list: [], reset: false };
  const list = [...local.list];
  const present = new Set(list.map((entry) => normalize(entry) ?? entry));
  const gone = new Set(removed);
  let added = 0;
  const leftOut = [];
  for (const value of syncList) {
    const entry = typeof value === "string" ? normalize(value) : null;
    if (!entry || present.has(entry) || gone.has(entry) || leftOut.includes(entry)) continue;
    if (!fitsSyncBudget([...list, entry])) {
      leftOut.push(entry);
      continue;
    }
    list.push(entry);
    present.add(entry);
    added += 1;
  }
  // An unreadable local list is restored from the synced copy when that copy holds an entry. A valid synced entry
  // that did not fit stays in the synced copy, so it is not lost; the copy is cut down to those entries only, so an
  // entry merged here and later removed by the user cannot come back from it.
  // A restore cannot tell a full legacy list from the remainder an over-budget merge left in the synced copy, so every
  // restore of an unreadable list is `partial`: the user is told the list was reset. Not `reset`, which blocks edits.
  const plan = {
    list,
    reset: local.reset && added === 0,
    ...(local.reset && added > 0 && { partial: true }),
    write: added > 0,
    dropSync: hasSyncKey && !leftOut.length,
  };
  const unchanged = leftOut.length === syncList.length && leftOut.every((entry, index) => entry === syncList[index]);
  return leftOut.length && !unchanged ? { ...plan, keepSync: leftOut } : plan;
}

// The record of removed entries (tombstones), newest last: `removed` entries are added (or moved to the newest end),
// `added` entries leave it. It keeps the newest MAX_REMOVED entries and stays within the sync budget, dropping the
// oldest first. Entries are normalized by the caller.
export const MAX_REMOVED = 500;

export function recordRemoved(record, { removed = [], added = [] } = {}) {
  const leaving = new Set([...removed, ...added]);
  let next = [...record.filter((entry) => !leaving.has(entry)), ...new Set(removed)].slice(-MAX_REMOVED);
  while (next.length && !fitsSyncBudget(next)) next = next.slice(1);
  return next;
}

// Add or remove under the caller's lock. Never writes over an unreadable list.
export async function editTrusted({ read, write, edit }) {
  const { list, reset } = await read();
  if (reset) return "unreadable";
  const change = edit(list);
  if (change.result === "added" || change.result === "removed") {
    if (!fitsSyncBudget(change.list)) throw new Error("Trusted sender list is too large.");
    await write(change.list);
  }
  return change.result;
}
