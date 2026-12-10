import assert from "node:assert/strict";
import test from "node:test";
import { createPreferences } from "../src/privacy/preferences.js";

const SEALED = { v: 1, iv: Array(12).fill(0), ciphertext: Array(16).fill(0) };

// An in-memory chrome.storage area that records every write and removal, in order, into a shared log.
function fakeArea(name, initial = {}, log = []) {
  const data = structuredClone(initial);
  return {
    data,
    log,
    async get(keys) {
      await Promise.resolve();
      const wanted = keys == null ? Object.keys(data) : typeof keys === "string" ? [keys] : keys;
      return Object.fromEntries(wanted.filter((key) => key in data).map((key) => [key, structuredClone(data[key])]));
    },
    async set(values) {
      await Promise.resolve();
      log.push([name + ".set", Object.keys(values)]);
      Object.assign(data, structuredClone(values));
    },
    async remove(keys) {
      await Promise.resolve();
      log.push([name + ".remove", keys]);
      for (const key of typeof keys === "string" ? [keys] : keys) delete data[key];
    },
  };
}

// The trusted list's vault purpose. Changing it makes every stored list unreadable, so it is pinned here as a literal.
const TRUSTED_PURPOSE = "trustedSenders";
// The removed entries' record (tombstones) has its own purpose, pinned the same way.
const REMOVED_PURPOSE = "trustedRemoved";

// The fake vault "seals" a list as a sealed-shaped record that remembers the list and its purpose, so unseal can
// return it, and, like the real vault, cannot open it under another purpose. Every purpose used is recorded.
function fakeVault() {
  const sealed = new Map();
  const purposes = [];
  return {
    purposes,
    seal: async (value, purpose) => {
      purposes.push(purpose);
      assert.ok([TRUSTED_PURPOSE, REMOVED_PURPOSE].includes(purpose), "sealed under a pinned purpose: " + purpose);
      const record = { ...SEALED, iv: Array(12).fill(sealed.size + 1) };
      sealed.set(JSON.stringify(record), { purpose, value: structuredClone(value) });
      return record;
    },
    unseal: async (record, purpose) => {
      purposes.push(purpose);
      const entry = sealed.get(JSON.stringify(record));
      if (!entry || entry.purpose !== purpose)
        throw Object.assign(new Error("unreadable"), { name: "UnreadableRecordError" });
      return structuredClone(entry.value);
    },
  };
}

function setup({ sync = {}, local = {}, seal, unseal } = {}) {
  const log = [];
  const vault = fakeVault();
  const areas = { sync: fakeArea("sync", sync, log), local: fakeArea("local", local, log) };
  const preferences = createPreferences({
    ...areas,
    seal: seal ?? vault.seal,
    unseal: unseal ?? vault.unseal,
  });
  return { ...areas, log, vault, preferences };
}

const keyStoreDown = async () => {
  throw new Error("IndexedDB down");
};

test("preferences survive a key-store error", async () => {
  const { preferences, log } = setup({
    sync: { mode: "manual", sensitivity: "high" },
    local: { trustedSenders: SEALED },
    unseal: keyStoreDown,
  });
  const settings = await preferences.readPrivateSettings();
  assert.equal(settings.mode, "manual");
  assert.equal(settings.sensitivity, "high");
  assert.deepEqual(settings.allowlist, []);
  assert.equal(settings.trustedUnavailable, true);
  assert.equal(settings.trustedReset, undefined);
  assert.deepEqual(log, []);
});

test("a key-store error keeps the legacy synced list too", async () => {
  const { preferences, log, sync } = setup({
    sync: { mode: "manual", allowlist: ["a.example"] },
    local: { trustedSenders: SEALED },
    unseal: keyStoreDown,
  });
  const settings = await preferences.readPrivateSettings();
  assert.equal(settings.trustedUnavailable, true);
  assert.deepEqual(settings.allowlist, []);
  assert.deepEqual(log, []);
  assert.deepEqual(sync.data.allowlist, ["a.example"]);
});

test("an unreadable record still reports trustedReset", async () => {
  const { preferences } = setup({
    sync: { mode: "manual" },
    local: { trustedSenders: SEALED },
    unseal: async () => {
      throw Object.assign(new Error("bad record"), { name: "UnreadableRecordError" });
    },
  });
  const settings = await preferences.readPrivateSettings();
  assert.equal(settings.trustedReset, true);
  assert.equal(settings.trustedUnavailable, undefined);
  assert.deepEqual(settings.allowlist, []);
  assert.equal(settings.mode, "manual");
});

test("a failed migration write returns the list and keeps the synced copy", async () => {
  const { preferences, sync, log } = setup({
    sync: { mode: "manual", allowlist: ["a.example"] },
    seal: keyStoreDown,
  });
  const settings = await preferences.readPrivateSettings();
  assert.deepEqual(settings.allowlist, ["a.example"]);
  assert.equal(settings.mode, "manual");
  assert.equal(settings.trustedUnavailable, undefined);
  assert.equal(
    log.some(([call]) => call === "sync.remove"),
    false,
  );
  assert.deepEqual(sync.data.allowlist, ["a.example"]);
});

test("add reports failure while the key store is down", async () => {
  const { preferences, log } = setup({
    local: { trustedSenders: SEALED },
    unseal: keyStoreDown,
  });
  await assert.rejects(preferences.addTrustedSender("b.example"), /IndexedDB down/u);
  assert.deepEqual(log, []);
});

test("a stored list is read back after it was saved", async () => {
  const { preferences } = setup({ sync: { sensitivity: "high" } });
  await preferences.saveTrustedSenders(["a.example"]);
  assert.equal(await preferences.addTrustedSender("b.example"), "added");
  const settings = await preferences.readPrivateSettings();
  assert.deepEqual(settings.allowlist, ["a.example", "b.example"]);
  assert.equal(settings.sensitivity, "high");
});

test("both lists are merged, stored, and the synced copy is removed after the write", async () => {
  const { preferences, vault, local, sync, log } = setup({ sync: { allowlist: ["c.example", "a.example"] } });
  local.data.trustedSenders = await vault.seal(["b.example", "a.example"], TRUSTED_PURPOSE);
  const settings = await preferences.readPrivateSettings();
  assert.deepEqual(settings.allowlist, ["b.example", "a.example", "c.example"]);
  assert.deepEqual(await vault.unseal(local.data.trustedSenders, TRUSTED_PURPOSE), [
    "b.example",
    "a.example",
    "c.example",
  ]);
  assert.deepEqual(log, [
    ["local.set", ["trustedSenders"]],
    ["sync.remove", "allowlist"],
  ]);
  assert.equal(Object.hasOwn(sync.data, "allowlist"), false);
});

// The synced copy may hold only the entries an over-budget merge left out, so a restore from it shows the reset
// notice (trustedReset), while the list stays editable.
test("an unreadable local list is restored from the synced copy and the reset notice shows", async () => {
  const { preferences, vault, local, sync } = setup({
    sync: { allowlist: ["a.example"] },
    local: { trustedSenders: SEALED },
  });
  const settings = await preferences.readPrivateSettings();
  assert.deepEqual(settings.allowlist, ["a.example"]);
  assert.equal(settings.trustedReset, true);
  assert.deepEqual(await vault.unseal(local.data.trustedSenders, TRUSTED_PURPOSE), ["a.example"]);
  assert.equal(Object.hasOwn(sync.data, "allowlist"), false);
});

test("an unreadable local list with no synced copy keeps the synced key untouched", async () => {
  const { preferences, log } = setup({ local: { trustedSenders: SEALED } });
  const settings = await preferences.readPrivateSettings();
  assert.equal(settings.trustedReset, true);
  assert.deepEqual(log, []);
});

test("the trusted list is sealed and opened under its fixed purpose", async () => {
  const { preferences, vault } = setup({ sync: { allowlist: ["a.example"] } });
  await preferences.readPrivateSettings();
  assert.equal(await preferences.addTrustedSender("b.example"), "added");
  assert.ok(vault.purposes.length >= 2, "the vault was used");
  assert.deepEqual([...new Set(vault.purposes)], ["trustedSenders"]);
});

test("a legacy synced list that does not fit keeps its synced copy; the entries that fit are merged", async () => {
  const big = "a".repeat(7500 - 4 - 20 - 12) + ".example";
  const tooLong = "b".repeat(30) + ".example";
  const { preferences, vault, local, sync } = setup({ sync: { allowlist: [tooLong, "c.example"] } });
  local.data.trustedSenders = await vault.seal([big], TRUSTED_PURPOSE);
  const settings = await preferences.readPrivateSettings();
  assert.deepEqual(settings.allowlist, [big, "c.example"]);
  assert.deepEqual(await vault.unseal(local.data.trustedSenders, TRUSTED_PURPOSE), [big, "c.example"]);
  // The synced copy keeps only the entry left out; the merged one leaves it (it would return after a remove).
  assert.deepEqual(sync.data.allowlist, [tooLong]);
});

test("add applies the same plan", async () => {
  const { preferences, vault, local, sync } = setup({ sync: { allowlist: ["c.example"] } });
  local.data.trustedSenders = await vault.seal(["a.example"], TRUSTED_PURPOSE);
  assert.equal(await preferences.addTrustedSender("b.example"), "added");
  assert.deepEqual(await vault.unseal(local.data.trustedSenders, TRUSTED_PURPOSE), [
    "a.example",
    "c.example",
    "b.example",
  ]);
  assert.equal(Object.hasOwn(sync.data, "allowlist"), false);
});

test("add reports failure when the migration write fails and keeps the synced copy", async () => {
  const { preferences, sync } = setup({ sync: { allowlist: ["a.example"] }, seal: keyStoreDown });
  await assert.rejects(preferences.addTrustedSender("b.example"), /IndexedDB down/u);
  assert.deepEqual(sync.data.allowlist, ["a.example"]);
});

test("add still works when the synced copy cannot be deleted, and the copy stays for the next read", async () => {
  const { preferences, sync, local } = setup({ sync: { allowlist: ["a.example"] } });
  sync.remove = async () => {
    throw new Error("sync write limit");
  };
  assert.equal(await preferences.addTrustedSender("b.example"), "added");
  assert.ok(local.data.trustedSenders, "the merged list is stored");
  assert.deepEqual(sync.data.allowlist, ["a.example"]);
  const settings = await preferences.readPrivateSettings();
  assert.deepEqual(settings.allowlist, ["a.example", "b.example"]);
});

// Sync holds e1..eN and one entry that does not fit: the first read merges e1..eN; removing e1 must stick.
test("an entry removed after a partial merge stays removed on the next read", async () => {
  const big = "a".repeat(7500 - 4 - 20 - 12 - 24) + ".example";
  const tooLong = "b".repeat(30) + ".example";
  const { preferences, vault, local, sync } = setup({ sync: { allowlist: ["e1.example", "e2.example", tooLong] } });
  local.data.trustedSenders = await vault.seal([big], TRUSTED_PURPOSE);
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, [big, "e1.example", "e2.example"]);
  assert.deepEqual(sync.data.allowlist, [tooLong]);
  assert.equal(await preferences.removeTrustedSender("e1.example"), "removed");
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, [big, "e2.example"]);
  assert.deepEqual(await vault.unseal(local.data.trustedSenders, TRUSTED_PURPOSE), [big, "e2.example"]);
});

test("a left-out synced entry is merged once it fits, and then leaves the synced copy", async () => {
  const { fitsSyncBudget } = await import("../src/privacy/trusted.js");
  const tooLong = "b".repeat(40) + "." + "b".repeat(31) + ".example";
  // Real entries filling the budget until one more of 10 bytes still fits but tooLong does not.
  const filler = [];
  while (fitsSyncBudget([...filler, "x".repeat(40) + ".example", "c.example"]))
    filler.push(`f${filler.length}-${"x".repeat(30)}.example`);
  const { preferences, vault, local, sync } = setup({ sync: { allowlist: [tooLong, "c.example"] } });
  local.data.trustedSenders = await vault.seal(filler, TRUSTED_PURPOSE);
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, [...filler, "c.example"]);
  assert.deepEqual(sync.data.allowlist, [tooLong]);
  assert.equal(await preferences.removeTrustedSender(filler[0]), "removed");
  assert.equal(await preferences.removeTrustedSender(filler[1]), "removed");
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, [...filler.slice(2), "c.example", tooLong]);
  assert.equal(Object.hasOwn(sync.data, "allowlist"), false);
});

test("remove reports failure and keeps the local list when the synced copy that holds the entry cannot be rewritten", async () => {
  const { preferences, vault, local, sync } = setup({ sync: { allowlist: ["a.example", "b.example"] } });
  // The merge's own rewrite of the synced copy failed earlier, so the copy still holds merged entries.
  local.data.trustedSenders = await vault.seal(["a.example", "b.example"], TRUSTED_PURPOSE);
  const failing = async () => {
    throw new Error("sync write limit");
  };
  sync.remove = failing;
  sync.set = failing;
  const before = local.data.trustedSenders;
  await assert.rejects(preferences.removeTrustedSender("a.example"), /sync write limit/u);
  assert.equal(local.data.trustedSenders, before);
  assert.deepEqual(await vault.unseal(local.data.trustedSenders, TRUSTED_PURPOSE), ["a.example", "b.example"]);
});

// The Settings form saves the whole list. An entry it drops must not return from a synced copy that still holds it
// (its rewrite failed on an earlier read); a left-out entry the form never showed stays in that copy.
test("an entry the Settings form drops stays dropped when the synced copy still held it", async () => {
  const tooLong = "b".repeat(40) + "." + "b".repeat(31) + ".example";
  // The stored list fills the budget, so tooLong is left out of the plan, as the form would have shown it.
  const { fitsSyncBudget } = await import("../src/privacy/trusted.js");
  const filler = [];
  while (fitsSyncBudget([...filler, "a.example", "b.example", "x".repeat(60) + ".example"]))
    filler.push(`f${filler.length}-${"x".repeat(30)}.example`);
  const stored = [...filler, "a.example", "b.example"];
  assert.ok(fitsSyncBudget(stored) && !fitsSyncBudget([...stored, tooLong]));
  const { preferences, vault, local, sync } = setup({ sync: { allowlist: ["a.example", "b.example", tooLong] } });
  local.data.trustedSenders = await vault.seal(stored, TRUSTED_PURPOSE);
  await preferences.saveTrustedSenders(["b.example"]);
  assert.deepEqual(sync.data.allowlist, ["b.example", tooLong]);
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, ["b.example", tooLong]);
});

// The form shows the planned list, which a read returns even when its local write failed. An entry the user drops
// there must leave the synced copy, though the stored local list never held it.
test("an entry the Settings form drops stays dropped when the read that showed it could not store it", async () => {
  const vault = fakeVault();
  let failNext = false;
  const { preferences, local, sync } = setup({
    sync: { allowlist: ["x.example"] },
    seal: async (value, purpose) => {
      if (failNext) {
        failNext = false;
        throw new Error("write failed once");
      }
      return vault.seal(value, purpose);
    },
    unseal: vault.unseal,
  });
  local.data.trustedSenders = await vault.seal(["a.example"], TRUSTED_PURPOSE);
  failNext = true;
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, ["a.example", "x.example"]);
  assert.deepEqual(await vault.unseal(local.data.trustedSenders, TRUSTED_PURPOSE), ["a.example"]);
  assert.deepEqual(sync.data.allowlist, ["x.example"]);
  await preferences.saveTrustedSenders(["a.example"]);
  assert.equal(Object.hasOwn(sync.data, "allowlist"), false);
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, ["a.example"]);
});

test("an unreadable list restored from a remainder shows the reset notice and stays editable", async () => {
  const tooLong = "b".repeat(40) + "." + "b".repeat(31) + ".example";
  const { preferences, vault, local } = setup({ sync: { allowlist: [tooLong] }, local: { trustedSenders: SEALED } });
  const settings = await preferences.readPrivateSettings();
  assert.deepEqual([settings.allowlist, settings.trustedReset], [[tooLong], true]);
  assert.equal(await preferences.addTrustedSender("c.example"), "added");
  assert.deepEqual(await vault.unseal(local.data.trustedSenders, TRUSTED_PURPOSE), [tooLong, "c.example"]);
  assert.equal((await preferences.readPrivateSettings()).trustedReset, true);
});

// The first reader after a restore is usually a Gmail tab, the popup or the worker; only Settings shows the notice,
// so a marker keeps `trustedReset` on every read until the list is saved from Settings.
test("a restored list keeps reporting trustedReset on later reads until a form save", async () => {
  const { preferences, local } = setup({ sync: { allowlist: ["a.example"] }, local: { trustedSenders: SEALED } });
  assert.equal((await preferences.readPrivateSettings()).trustedReset, true);
  assert.equal(local.data.trustedPartial, true, "a plain, unsealed marker");
  const second = await preferences.readPrivateSettings();
  assert.deepEqual([second.allowlist, second.trustedReset], [["a.example"], true]);
  await preferences.saveTrustedSenders(["a.example"], ["a.example"]);
  assert.equal(Object.hasOwn(local.data, "trustedPartial"), false);
  assert.equal((await preferences.readPrivateSettings()).trustedReset, undefined);
});

test("a restore during an add reports trustedReset on the next read", async () => {
  const { preferences, vault, local } = setup({
    sync: { allowlist: ["a.example"] },
    local: { trustedSenders: SEALED },
  });
  assert.equal(await preferences.addTrustedSender("b.example"), "added");
  assert.deepEqual(await vault.unseal(local.data.trustedSenders, TRUSTED_PURPOSE), ["a.example", "b.example"]);
  const settings = await preferences.readPrivateSettings();
  assert.deepEqual([settings.allowlist, settings.trustedReset], [["a.example", "b.example"], true]);
});

test("a failed form save keeps the marker; a successful one clears it", async () => {
  const vault = fakeVault();
  let failSeal = false;
  const { preferences, local } = setup({
    sync: { allowlist: ["a.example"] },
    local: { trustedSenders: SEALED },
    seal: async (value, purpose) => {
      if (failSeal) throw new Error("IndexedDB down");
      return vault.seal(value, purpose);
    },
    unseal: vault.unseal,
  });
  await preferences.readPrivateSettings();
  failSeal = true;
  await assert.rejects(preferences.saveTrustedSenders(["b.example"], ["a.example"]), /IndexedDB down/u);
  assert.equal((await preferences.readPrivateSettings()).trustedReset, true);
  failSeal = false;
  await preferences.saveTrustedSenders(["b.example"], ["a.example"]);
  assert.equal((await preferences.readPrivateSettings()).trustedReset, undefined);
});

test("a marker that cannot be written or removed never blocks a read, an edit or a save", async () => {
  const { preferences, vault, local } = setup({
    sync: { allowlist: ["a.example"] },
    local: { trustedSenders: SEALED },
  });
  const set = local.set;
  local.set = async (values) => {
    if (Object.hasOwn(values, "trustedPartial")) throw new Error("quota");
    return set(values);
  };
  const settings = await preferences.readPrivateSettings();
  assert.deepEqual([settings.allowlist, settings.trustedReset], [["a.example"], true]);
  assert.deepEqual(await vault.unseal(local.data.trustedSenders, TRUSTED_PURPOSE), ["a.example"]);

  const edit = setup({ sync: { allowlist: ["a.example"] }, local: { trustedSenders: SEALED } });
  const editSet = edit.local.set;
  edit.local.set = async (values) => {
    if (Object.hasOwn(values, "trustedPartial")) throw new Error("quota");
    return editSet(values);
  };
  assert.equal(await edit.preferences.addTrustedSender("b.example"), "added");

  const save = setup({ sync: { allowlist: ["a.example"] }, local: { trustedSenders: SEALED } });
  await save.preferences.readPrivateSettings();
  save.local.remove = async () => {
    throw new Error("quota");
  };
  await save.preferences.saveTrustedSenders(["a.example"], ["a.example"]);
  assert.deepEqual(await save.vault.unseal(save.local.data.trustedSenders, TRUSTED_PURPOSE), ["a.example"]);
});

// An old-version device keeps writing its full list to sync.allowlist. A sender removed here must stay removed.
test("an entry removed here stays removed when an old device writes its full list to sync again", async () => {
  const { preferences, vault, local, sync, log } = setup({ sync: { allowlist: ["a.example", "x.example"] } });
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, ["a.example", "x.example"]);
  assert.equal(Object.hasOwn(sync.data, "allowlist"), false);
  log.length = 0;
  assert.equal(await preferences.removeTrustedSender("x.example"), "removed");
  // The record of removed entries is written first, then the local list.
  assert.deepEqual(log, [
    ["local.set", ["trustedRemoved"]],
    ["local.set", ["trustedSenders"]],
  ]);
  assert.deepEqual(await vault.unseal(local.data.trustedRemoved, REMOVED_PURPOSE), ["x.example"]);
  sync.data.allowlist = ["a.example", "X.example"];
  const settings = await preferences.readPrivateSettings();
  assert.deepEqual(settings.allowlist, ["a.example"]);
  assert.equal(Object.hasOwn(sync.data, "allowlist"), false);
  assert.deepEqual(await vault.unseal(local.data.trustedSenders, TRUSTED_PURPOSE), ["a.example"]);
  // The Settings form save records what it drops the same way.
  assert.equal(await preferences.addTrustedSender("b.example"), "added");
  await preferences.saveTrustedSenders(["b.example"]);
  sync.data.allowlist = ["a.example", "x.example", "b.example"];
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, ["b.example"]);
});

test("remove writes the removed record first, then the synced copy, then the local list; a failed step is not saved", async () => {
  const { preferences, vault, local, sync, log } = setup({ sync: { allowlist: ["a.example", "x.example"] } });
  local.data.trustedSenders = await vault.seal(["a.example", "x.example"], TRUSTED_PURPOSE);
  sync.remove = async () => {
    throw new Error("sync write limit");
  };
  await preferences.readPrivateSettings();
  log.length = 0;
  assert.equal(await preferences.removeTrustedSender("x.example"), "removed");
  assert.deepEqual(log, [
    ["local.set", ["trustedRemoved"]],
    ["sync.set", ["allowlist"]],
    ["local.set", ["trustedSenders"]],
  ]);
  // A failing record write fails the remove before anything else changes.
  const before = local.data.trustedSenders;
  const set = local.set;
  local.set = async (values) => {
    if (Object.hasOwn(values, "trustedRemoved")) throw new Error("quota");
    return set(values);
  };
  await assert.rejects(preferences.removeTrustedSender("a.example"), /quota/u);
  assert.equal(local.data.trustedSenders, before);
  assert.deepEqual(sync.data.allowlist, ["a.example"]);
});

test("adding an entry again clears it from the removed record, so a synced copy can hold it again", async () => {
  const { preferences, vault, local, sync } = setup({ sync: { allowlist: ["x.example"] } });
  await preferences.readPrivateSettings();
  assert.equal(await preferences.removeTrustedSender("x.example"), "removed");
  assert.equal(await preferences.addTrustedSender("x.example"), "added");
  assert.deepEqual(await vault.unseal(local.data.trustedRemoved, REMOVED_PURPOSE), []);
  assert.equal(await preferences.removeTrustedSender("x.example"), "removed");
  await preferences.saveTrustedSenders(["x.example"]);
  assert.deepEqual(await vault.unseal(local.data.trustedRemoved, REMOVED_PURPOSE), []);
  sync.data.allowlist = ["x.example", "y.example"];
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, ["x.example", "y.example"]);
});

// The form sends the list it showed. A synced entry an old device added after that read was never shown, so the save
// neither records it as removed nor cuts it from the synced copy; the next read merges it.
test("a Settings form save keeps a synced entry the form never showed", async () => {
  const { preferences, vault, local, sync } = setup();
  local.data.trustedSenders = await vault.seal(["a.example"], TRUSTED_PURPOSE);
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, ["a.example"]);
  sync.data.allowlist = ["a.example", "x.example"];
  await preferences.saveTrustedSenders(["a.example", "y.example"], ["a.example"]);
  assert.deepEqual(sync.data.allowlist, ["a.example", "x.example"]);
  assert.equal(Object.hasOwn(local.data, "trustedRemoved"), false);
  assert.deepEqual(await vault.unseal(local.data.trustedSenders, TRUSTED_PURPOSE), ["a.example", "y.example"]);
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, ["a.example", "y.example", "x.example"]);
});

test("a Settings form save drops and records an entry the form showed and the user deleted", async () => {
  const { preferences, vault, local, sync } = setup();
  local.data.trustedSenders = await vault.seal(["a.example", "x.example"], TRUSTED_PURPOSE);
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, ["a.example", "x.example"]);
  await preferences.saveTrustedSenders(["a.example"], ["a.example", "x.example"]);
  assert.deepEqual(await vault.unseal(local.data.trustedRemoved, REMOVED_PURPOSE), ["x.example"]);
  assert.deepEqual(await vault.unseal(local.data.trustedSenders, TRUSTED_PURPOSE), ["a.example"]);
  sync.data.allowlist = ["a.example", "x.example"];
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, ["a.example"]);
});

test("a Settings form save with an invalid shown list is refused and writes nothing", async () => {
  for (const shown of ["a.example", [1], ["a".repeat(8000) + ".example"]]) {
    const { preferences, log } = setup();
    await assert.rejects(preferences.saveTrustedSenders(["a.example"], shown));
    assert.deepEqual(log, [], JSON.stringify(shown).slice(0, 40));
  }
});

// A key-store error while the save plans would hide which entries the user deleted, so the save fails ("not saved")
// and writes nothing; an unreadable list (not a key-store error) can still be replaced by a fresh one.
test("a Settings form save fails on a key-store error while planning, and an unreadable list can still be replaced", async () => {
  const vault = fakeVault();
  let failNext = false;
  const { preferences, local, sync, log } = setup({
    seal: vault.seal,
    unseal: async (record, purpose) => {
      if (failNext && purpose === TRUSTED_PURPOSE) {
        failNext = false;
        throw new Error("IndexedDB down");
      }
      return vault.unseal(record, purpose);
    },
  });
  local.data.trustedSenders = await vault.seal(["a.example", "x.example"], TRUSTED_PURPOSE);
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, ["a.example", "x.example"]);
  sync.data.allowlist = ["x.example"];
  const before = local.data.trustedSenders;
  log.length = 0;
  failNext = true;
  await assert.rejects(preferences.saveTrustedSenders(["a.example"], ["a.example", "x.example"]), /IndexedDB down/u);
  assert.deepEqual(log, []);
  assert.equal(local.data.trustedSenders, before);
  await preferences.saveTrustedSenders(["a.example"], ["a.example", "x.example"]);
  assert.deepEqual(await vault.unseal(local.data.trustedRemoved, REMOVED_PURPOSE), ["x.example"]);
  assert.equal(Object.hasOwn(sync.data, "allowlist"), false);
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, ["a.example"]);

  const unreadable = setup({ local: { trustedSenders: SEALED } });
  assert.equal((await unreadable.preferences.readPrivateSettings()).trustedReset, true);
  await unreadable.preferences.saveTrustedSenders(["b.example"], []);
  assert.deepEqual(await unreadable.vault.unseal(unreadable.local.data.trustedSenders, TRUSTED_PURPOSE), ["b.example"]);
  assert.equal((await unreadable.preferences.readPrivateSettings()).trustedReset, undefined);
});

test("an unreadable or unopenable removed record never blocks a read or an edit", async () => {
  const { preferences, vault, local, sync } = setup({ sync: { allowlist: ["x.example"] } });
  local.data.trustedSenders = await vault.seal(["a.example"], TRUSTED_PURPOSE);
  local.data.trustedRemoved = SEALED;
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, ["a.example", "x.example"]);
  assert.equal(await preferences.addTrustedSender("b.example"), "added");
  assert.equal(await preferences.removeTrustedSender("x.example"), "removed");
  // The unreadable record was replaced by a readable one holding the new removal.
  assert.deepEqual(await vault.unseal(local.data.trustedRemoved, REMOVED_PURPOSE), ["x.example"]);
  sync.data.allowlist = ["x.example"];
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, ["a.example", "b.example"]);

  // A key-store error on the record alone: the list still reads and edits; the record is left as it is.
  const second = setup({
    local: { trustedRemoved: SEALED },
    unseal: async (record, purpose) => {
      if (purpose === REMOVED_PURPOSE) throw new Error("IndexedDB down");
      return second.vault.unseal(record, purpose);
    },
  });
  second.local.data.trustedSenders = await second.vault.seal(["a.example"], TRUSTED_PURPOSE);
  const settings = await second.preferences.readPrivateSettings();
  assert.deepEqual([settings.allowlist, settings.trustedUnavailable], [["a.example"], undefined]);
  assert.equal(await second.preferences.addTrustedSender("b.example"), "added");
  assert.equal(await second.preferences.removeTrustedSender("a.example"), "removed");
  assert.deepEqual(second.local.data.trustedRemoved, SEALED);
});

// The worker merged a newly synced entry and deleted the synced copy just before the form saved; the form never
// showed that entry, so the save must not lose it from every copy.
test("a Settings form save keeps an entry the worker merged after the form's read", async () => {
  const { preferences, vault, local, sync } = setup();
  local.data.trustedSenders = await vault.seal(["a.example"], TRUSTED_PURPOSE);
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, ["a.example"]);
  sync.data.allowlist = ["a.example", "x.example"];
  assert.deepEqual((await preferences.readPrivateSettings()).allowlist, ["a.example", "x.example"]);
  assert.equal(Object.hasOwn(sync.data, "allowlist"), false);
  await preferences.saveTrustedSenders(["a.example", "b.example"], ["a.example"]);
  assert.deepEqual(await vault.unseal(local.data.trustedSenders, TRUSTED_PURPOSE), [
    "a.example",
    "b.example",
    "x.example",
  ]);
  assert.equal(
    Object.hasOwn(local.data, "trustedRemoved") &&
      (await vault.unseal(local.data.trustedRemoved, REMOVED_PURPOSE)).includes("x.example"),
    false,
  );
});
