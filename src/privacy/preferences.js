import { normalizeSettings, preferenceKeys, TRUSTED_PARTIAL, TRUSTED_REMOVED, TRUSTED_SENDERS } from "../settings.js";
import { normalizeTrustedEntry } from "../detection/trust.js";
import { seal as vaultSeal, unseal as vaultUnseal } from "./vault.js";
import {
  addEntry,
  editTrusted,
  fitsSyncBudget,
  planTrustedRead,
  readStored,
  recordRemoved,
  removeEntry,
} from "./trusted.js";

const SYNC_KEYS = [
  "mode",
  "autoHeaders",
  "autoHeadersTargeted",
  "sensitivity",
  "allowlist",
  "warnLinks",
  "listMarkers",
];

// `sync` and `local` have the chrome.storage area shape; `seal` and `unseal` the vault's. All reads and writes of
// one instance run through its own queue, and a rejected task does not block the next one.
export function createPreferences({ sync, local, seal, unseal }) {
  let previous = Promise.resolve();

  function serialize(task) {
    const result = previous.then(task);
    previous = result.catch(() => {});
    return result;
  }

  async function writeTrustedSenders(allowlist) {
    const encrypted = await seal(allowlist, TRUSTED_SENDERS);
    await local.set({ [TRUSTED_SENDERS]: encrypted });
  }

  // The record of entries removed here (recordRemoved in ./trusted.js). Missing or unreadable, it counts as empty and
  // a later edit may replace it. Any other error (the key store) also counts as empty, so it never blocks a read or an
  // edit, but `writable` is then false: an edit leaves the record as it is rather than replace entries it could not read.
  async function readRemoved(stored) {
    const record = stored[TRUSTED_REMOVED];
    if (!record) return { list: [], writable: true };
    try {
      const list = await unseal(record, TRUSTED_REMOVED);
      return { list: Array.isArray(list) ? list.filter((entry) => typeof entry === "string") : [], writable: true };
    } catch (error) {
      return { list: [], writable: error?.name === "UnreadableRecordError" };
    }
  }

  // Entries removed join the record and entries added leave it. Written before the synced copy and the local list, so
  // a failure in between cannot bring a removed entry back; a failed write fails the edit.
  async function updateRemoved(removedRecord, { removed, added }) {
    if (!removedRecord.writable) return;
    const normalize = (entries) => entries.map((entry) => normalizeTrustedEntry(entry) ?? entry);
    const next = recordRemoved(removedRecord.list, { removed: normalize(removed), added: normalize(added) });
    if (JSON.stringify(next) === JSON.stringify(removedRecord.list)) return;
    await local.set({ [TRUSTED_REMOVED]: await seal(next, TRUSTED_REMOVED) });
  }

  // Read, then plan (planTrustedRead in ./trusted.js holds the state table). A key-store error from unseal is thrown
  // before the plan; an unreadable record is planned as `reset` or restored from the synced copy.
  async function planTrusted(stored, synced, removed = []) {
    const record = stored[TRUSTED_SENDERS];
    return planTrustedRead({
      stored: record ? await readStored(record, (value) => unseal(value, TRUSTED_SENDERS)) : null,
      syncList: Array.isArray(synced.allowlist) ? synced.allowlist.filter((entry) => typeof entry === "string") : [],
      hasSyncKey: Object.hasOwn(synced, "allowlist"),
      normalize: normalizeTrustedEntry,
      removed,
    });
  }

  // A `partial` plan (an unreadable list restored from the synced copy) leaves the TRUSTED_PARTIAL marker before its
  // list is written, so every later read reports `trustedReset` until a form save (saveTrustedSenders) clears it. The
  // marker is a convenience: a failure to write or remove it never fails a read, an edit or a save.
  async function markPartial(plan) {
    if (plan.partial) await local.set({ [TRUSTED_PARTIAL]: true }).catch(() => {});
  }

  // Apply the plan. Delete or cut down the old synced value only after preserving the local copy.
  async function applyTrusted(plan) {
    await markPartial(plan);
    if (plan.write) await writeTrustedSenders(plan.list);
    await applySync(plan);
  }

  async function applySync(plan) {
    if (plan.dropSync) await sync.remove("allowlist");
    else if (plan.keepSync) await sync.set({ allowlist: plan.keepSync });
  }

  // On remove: a synced copy that still holds a removed entry (its rewrite failed on an earlier read) would bring it
  // back on the next read, so that entry leaves the synced copy first. A failure there fails the edit before the
  // local list changes.
  async function dropFromSync(removed) {
    if (!removed.length) return;
    const { allowlist } = await sync.get("allowlist");
    if (!Array.isArray(allowlist)) return;
    const rest = allowlist.filter(
      (value) => typeof value !== "string" || !removed.includes(normalizeTrustedEntry(value)),
    );
    if (rest.length === allowlist.length) return;
    if (rest.length) await sync.set({ allowlist: rest });
    else await sync.remove("allowlist");
  }

  // Settings load states for the trusted list:
  // - planned: the list the plan gives, with `trustedReset` when the record cannot be decrypted (`reset` when nothing
  //   restores it, `partial` when the synced copy does, as that copy may be only a remainder), and also while the
  //   TRUSTED_PARTIAL marker an earlier partial restore left is there (until a form save);
  // - key store down: the preferences with an empty list and `trustedUnavailable`; nothing is written or deleted;
  // - plan applied with an error: a failed write is not a failed read, so the planned list is returned without a flag
  //   and the synced copy stays for the next read to try again.
  function readPrivateSettings() {
    return serialize(async () => {
      const [synced, stored] = await Promise.all([
        sync.get(SYNC_KEYS),
        local.get([TRUSTED_SENDERS, TRUSTED_REMOVED, TRUSTED_PARTIAL]),
      ]);
      const removed = await readRemoved(stored);
      let plan;
      try {
        plan = await planTrusted(stored, synced, removed.list);
      } catch {
        return { ...normalizeSettings({ ...synced, allowlist: [] }), trustedUnavailable: true };
      }
      try {
        await applyTrusted(plan);
      } catch {
        // Kept for the next read; the list itself was read.
      }
      const settings = normalizeSettings({ ...synced, allowlist: plan.list });
      return plan.reset || plan.partial || stored[TRUSTED_PARTIAL] === true
        ? { ...settings, trustedReset: true }
        : settings;
    });
  }

  function savePreferences(preferences = {}) {
    return serialize(async () => {
      const normalized = normalizeSettings(preferences);
      const entries = preferenceKeys
        .filter((key) => Object.hasOwn(preferences, key))
        .map((key) => [key, normalized[key]]);
      if (entries.length) await sync.set(Object.fromEntries(entries));
    });
  }

  // `shown` is the list the form showed (absent from an older page): an array of strings within the same budget.
  function saveTrustedSenders(list, shown) {
    return serialize(async () => {
      if (!Array.isArray(list)) throw new Error("Trusted sender list is invalid.");
      const entries = list.map(normalizeTrustedEntry);
      if (entries.some((entry) => !entry)) throw new Error("Trusted sender list has an invalid entry.");
      const unique = [...new Set(entries)];
      if (!fitsSyncBudget(unique)) throw new Error("Trusted sender list is too large.");
      if (
        shown !== undefined &&
        (!Array.isArray(shown) || shown.some((entry) => typeof entry !== "string") || !fitsSyncBudget(shown))
      )
        throw new Error("Trusted sender list is invalid.");
      // The form showed the planned list (readPrivateSettings returns it even when its write failed), so the entries
      // of that plan the form dropped leave the synced copy first, as on remove (dropFromSync). Entries the plan left
      // out (over budget) were never shown and stay. A list that cannot be read plans as empty, so a fresh list can
      // replace it; a key-store error fails the save before anything is written, as it would hide what was deleted.
      // With `shown`, only entries the form showed count as dropped: a synced entry an old device added after the
      // form's read is in the plan but was never shown, so it stays in the synced copy for the next read to merge.
      // What it drops joins the record of removed entries and what it keeps leaves it, before anything else is written.
      // A successful save is the user acting on the list from Settings, so it clears the TRUSTED_PARTIAL marker.
      const stored = await local.get([TRUSTED_SENDERS, TRUSTED_REMOVED, TRUSTED_PARTIAL]);
      const removed = await readRemoved(stored);
      const synced = await sync.get("allowlist");
      const plan = await planTrusted(stored, synced, removed.list);
      const candidates = shown === undefined ? plan.list : shown.map((entry) => normalizeTrustedEntry(entry));
      const dropped = [...new Set(candidates)].filter(
        (entry) => entry && !unique.includes(entry) && plan.list.includes(entry),
      );
      // An entry that reached the stored list after the form's read (the worker merged a newly synced one and deleted
      // the synced copy) was never shown, so the user did not delete it: it is kept, after the saved entries, when
      // the list still fits. An entry still in the synced copy needs nothing here; the next read merges it.
      const seen = new Set(candidates);
      const waiting = new Set((Array.isArray(synced.allowlist) ? synced.allowlist : []).map(normalizeTrustedEntry));
      const unseen =
        shown === undefined
          ? []
          : plan.list.filter((entry) => !seen.has(entry) && !unique.includes(entry) && !waiting.has(entry));
      const next = unseen.length && fitsSyncBudget([...unique, ...unseen]) ? [...unique, ...unseen] : unique;
      await updateRemoved(removed, { removed: dropped, added: next });
      await dropFromSync(dropped);
      await writeTrustedSenders(next);
      if (Object.hasOwn(stored, TRUSTED_PARTIAL)) await local.remove(TRUSTED_PARTIAL).catch(() => {});
    });
  }

  function changeTrusted(edit) {
    let before = [];
    let removed = { list: [], writable: false };
    return serialize(() =>
      editTrusted({
        // Unlike a settings read, a failed write here is reported, so add and remove say "not saved". A synced copy
        // that cannot be deleted or cut down right now (the sync write limit, for example) must not block the edit:
        // the list is already stored, the next read tries again, and dropFromSync keeps a removed entry out of it.
        read: async () => {
          const stored = await local.get([TRUSTED_SENDERS, TRUSTED_REMOVED]);
          removed = await readRemoved(stored);
          const plan = await planTrusted(stored, await sync.get("allowlist"), removed.list);
          await markPartial(plan);
          if (plan.write) await writeTrustedSenders(plan.list);
          await applySync(plan).catch(() => {});
          before = plan.list;
          return plan;
        },
        // The record of removed entries first, then the synced copy, then the local list.
        write: async (list) => {
          const dropped = before.filter((entry) => !list.includes(entry));
          await updateRemoved(removed, { removed: dropped, added: list.filter((entry) => !before.includes(entry)) });
          await dropFromSync(dropped);
          await writeTrustedSenders(list);
        },
        edit,
      }),
    );
  }

  return {
    readPrivateSettings,
    savePreferences,
    saveTrustedSenders,
    addTrustedSender: (value) => changeTrusted((list) => addEntry(list, value, normalizeTrustedEntry)),
    removeTrustedSender: (value) => changeTrusted((list) => removeEntry(list, value, normalizeTrustedEntry)),
  };
}

// Built on first use, because `chrome` does not exist when node imports this module for tests.
let shared;
function preferences() {
  shared ??= createPreferences({
    sync: chrome.storage.sync,
    local: chrome.storage.local,
    seal: vaultSeal,
    unseal: vaultUnseal,
  });
  return shared;
}

export function readPrivateSettings() {
  return preferences().readPrivateSettings();
}

export function savePreferences(preferenceValues) {
  return preferences().savePreferences(preferenceValues);
}

export function saveTrustedSenders(list, shown) {
  return preferences().saveTrustedSenders(list, shown);
}

export function addTrustedSender(value) {
  return preferences().addTrustedSender(value);
}

export function removeTrustedSender(value) {
  return preferences().removeTrustedSender(value);
}
