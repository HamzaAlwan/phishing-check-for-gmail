import assert from "node:assert/strict";
import test from "node:test";
import { normalizeTrustedEntry } from "../src/detection/trust.js";
import {
  addEntry,
  editTrusted,
  MAX_REMOVED,
  fitsSyncBudget,
  planTrustedRead,
  readStored,
  recoverTrusted,
  recordRemoved,
  removeEntry,
} from "../src/privacy/trusted.js";
import { mergeExternal } from "../src/session/settings.js";

const n = normalizeTrustedEntry;

test("add normalizes, dedupes and reports", () => {
  const added = addEntry([], " Team@Example.COM ", n);
  assert.deepEqual(added, { list: ["Team@example.com"], result: "added", entry: "Team@example.com" });
  const again = addEntry(added.list, "Team@example.com", n);
  assert.equal(again.result, "exists");
  assert.deepEqual(again.list, ["Team@example.com"]);
  const bad = addEntry(["a.example"], "not a domain!", n);
  assert.equal(bad.result, "invalid");
  assert.deepEqual(bad.list, ["a.example"]);
});

test("remove reports missing and keeps order", () => {
  const list = ["a@x.example", "x.example", "b@x.example"];
  const removed = removeEntry(list, "x.example", n);
  assert.deepEqual(removed.list, ["a@x.example", "b@x.example"]);
  assert.equal(removed.result, "removed");
  assert.equal(removeEntry(removed.list, "x.example", n).result, "missing");
  assert.equal(removeEntry(list, "bad value!", n).result, "invalid");
  assert.deepEqual(list, ["a@x.example", "x.example", "b@x.example"]);
});

test("budget matches the existing 7500-byte rule", () => {
  assert.equal(fitsSyncBudget([]), true);
  const fits = ["a".repeat(7500 - 4)];
  assert.equal(new TextEncoder().encode(JSON.stringify(fits)).length, 7500);
  assert.equal(fitsSyncBudget(fits), true);
  assert.equal(fitsSyncBudget(["a".repeat(7500 - 3)]), false);
});

test("recoverTrusted treats an unreadable list as reset", () => {
  assert.deepEqual(recoverTrusted({ ok: true, list: ["a.example"] }), { list: ["a.example"], reset: false });
  assert.deepEqual(recoverTrusted({ ok: false }), { list: [], reset: true });
  assert.deepEqual(recoverTrusted({ ok: true, list: "nope" }), { list: [], reset: true });
});

test("mergeExternal keeps unsaved edits and external changes", () => {
  assert.deepEqual(
    mergeExternal(
      ["a.example", "b.example", "typed.example"],
      ["a.example", "b.example"],
      ["a.example", "b.example", "c.example"],
    ),
    ["a.example", "b.example", "typed.example", "c.example"],
  );
  assert.deepEqual(
    mergeExternal(["a.example", "b.example", "typed.example"], ["a.example", "b.example"], ["a.example"]),
    ["a.example", "typed.example"],
  );
  assert.deepEqual(mergeExternal(["a.example", "", "typed.example"], ["a.example"], ["a.example", "a.example"]), [
    "a.example",
    "",
    "typed.example",
  ]);
});

test("readStored separates unreadable records from key-store errors", async () => {
  const unreadable = Object.assign(new Error("x"), { name: "UnreadableRecordError" });
  assert.deepEqual(await readStored({}, async () => ["a.example"]), { ok: true, list: ["a.example"] });
  assert.deepEqual(
    await readStored({}, async () => {
      throw unreadable;
    }),
    { ok: false },
  );
  const idb = new Error("IndexedDB aborted");
  await assert.rejects(
    readStored({}, async () => {
      throw idb;
    }),
    idb,
  );
});

test("add and remove never write over an unreadable list", async () => {
  const writes = [];
  const unreadable = {
    read: async () => ({ list: [], reset: true }),
    write: async (list) => {
      writes.push(list);
    },
  };
  assert.equal(await editTrusted({ ...unreadable, edit: (list) => addEntry(list, "a.example", n) }), "unreadable");
  assert.equal(await editTrusted({ ...unreadable, edit: (list) => removeEntry(list, "a.example", n) }), "unreadable");
  assert.deepEqual(writes, []);
  const readable = {
    read: async () => ({ list: ["a.example"], reset: false }),
    write: async (list) => {
      writes.push(list);
    },
  };
  assert.equal(await editTrusted({ ...readable, edit: (list) => addEntry(list, "b.example", n) }), "added");
  assert.deepEqual(writes, [["a.example", "b.example"]]);
  const failing = {
    read: async () => {
      throw new Error("idb");
    },
    write: async () => {
      writes.push("bad");
    },
  };
  await assert.rejects(editTrusted({ ...failing, edit: (list) => addEntry(list, "c.example", n) }));
  assert.equal(writes.length, 1);
});

test("planTrustedRead decides every row of the legacy synced list table", () => {
  const plan = (stored, syncList, hasSyncKey) => planTrustedRead({ stored, syncList, hasSyncKey, normalize: n });
  // Empty
  assert.deepEqual(plan(null, [], false), { list: [], reset: false, write: false, dropSync: false });
  assert.deepEqual(plan(null, [], true), { list: [], reset: false, write: false, dropSync: true });
  // Legacy
  assert.deepEqual(plan(null, ["a.example"], true), {
    list: ["a.example"],
    reset: false,
    write: true,
    dropSync: true,
  });
  // Current
  assert.deepEqual(plan({ ok: true, list: ["a.example"] }, [], false), {
    list: ["a.example"],
    reset: false,
    write: false,
    dropSync: false,
  });
  // Both: local order first, then the synced entries it lacks, in their own order
  assert.deepEqual(plan({ ok: true, list: ["b.example", "a.example"] }, ["c.example", "a.example"], true), {
    list: ["b.example", "a.example", "c.example"],
    reset: false,
    write: true,
    dropSync: true,
  });
  assert.deepEqual(plan({ ok: true, list: ["a.example"] }, ["a.example"], true), {
    list: ["a.example"],
    reset: false,
    write: false,
    dropSync: true,
  });
  // Unreadable
  assert.deepEqual(plan({ ok: false }, [], false), { list: [], reset: true, write: false, dropSync: false });
  // Unreadable plus legacy: restored, and marked partial, since the synced copy may be only a remainder
  assert.deepEqual(plan({ ok: false }, ["a.example"], true), {
    list: ["a.example"],
    reset: false,
    partial: true,
    write: true,
    dropSync: true,
  });
});

test("planTrustedRead marks every restore of an unreadable list as partial, and only that", () => {
  const big = "a".repeat(7500 - 4 - 20 - 12) + ".example";
  const normalize = (value) => value.trim().toLowerCase();
  const plan = (stored, syncList) => planTrustedRead({ stored, syncList, hasSyncKey: true, normalize });
  // The synced copy after an over-budget merge holds only the entry left out; the restore is that one entry.
  const remainder = plan({ ok: false }, ["b".repeat(30) + ".example"]);
  assert.deepEqual([remainder.list.length, remainder.reset, remainder.partial], [1, false, true]);
  // Nothing to restore from: reset as before, not partial.
  assert.equal("partial" in plan({ ok: false }, []), false);
  // A readable or absent list is never partial.
  assert.equal("partial" in plan({ ok: true, list: [big] }, ["c.example"]), false);
  assert.equal("partial" in plan(null, ["c.example"]), false);
});

test("planTrustedRead drops synced entries that do not normalize and never adds one twice", () => {
  const plan = (stored, syncList) => planTrustedRead({ stored, syncList, hasSyncKey: true, normalize: n });
  assert.deepEqual(plan(null, ["not a domain!", "a.example"]).list, ["a.example"]);
  assert.deepEqual(plan(null, [" Team@Example.COM ", "Team@example.com"]).list, ["Team@example.com"]);
  const merged = plan({ ok: true, list: ["Team@example.com"] }, [" Team@Example.COM ", "not a domain!"]);
  assert.deepEqual(merged, { list: ["Team@example.com"], reset: false, write: false, dropSync: true });
});

test("planTrustedRead adds synced entries only while the list fits the budget", () => {
  // JSON of [x] is the length of x plus 4 bytes; leave room for exactly 20 more bytes.
  const big = "a".repeat(7500 - 4 - 20 - 12) + ".example";
  assert.equal(fitsSyncBudget([big]), true);
  const tooLong = "b".repeat(30) + ".example";
  const short = "c.example";
  const result = planTrustedRead({
    stored: { ok: true, list: [big] },
    syncList: [tooLong, short],
    hasSyncKey: true,
    normalize: (value) => value.trim().toLowerCase(),
  });
  assert.deepEqual(result.list, [big, short]);
  assert.equal(result.write, true);
  assert.equal(fitsSyncBudget(result.list), true);
});

test("planTrustedRead keeps the synced copy while a valid synced entry does not fit", () => {
  const big = "a".repeat(7500 - 4 - 20 - 12) + ".example";
  const normalize = (value) => value.trim().toLowerCase();
  const plan = (syncList, stored = { ok: true, list: [big] }) =>
    planTrustedRead({ stored, syncList, hasSyncKey: true, normalize });
  const tooLong = "b".repeat(30) + ".example";
  // One entry did not fit: the fitting one is merged, the synced copy stays, cut down to the entry left out.
  assert.deepEqual(plan([tooLong, "c.example"]), {
    list: [big, "c.example"],
    reset: false,
    write: true,
    dropSync: false,
    keepSync: [tooLong],
  });
  // Nothing fits at all: nothing to write, the synced copy stays.
  assert.deepEqual(plan([tooLong]), { list: [big], reset: false, write: false, dropSync: false });
  // An entry already present, or one that does not normalize, is not lost: the synced copy goes.
  assert.equal(plan([big, "c.example"]).dropSync, true);
  assert.equal(plan(["", "c.example"], { ok: true, list: [big] }).dropSync, true);
});

test("planTrustedRead rewrites the synced copy to only the entries left out, so merged entries cannot return", () => {
  const big = "a".repeat(7500 - 4 - 20 - 12) + ".example";
  const normalize = (value) => value.trim().toLowerCase();
  const tooLong = "b".repeat(30) + ".example";
  const plan = (syncList, stored = { ok: true, list: [big] }) =>
    planTrustedRead({ stored, syncList, hasSyncKey: true, normalize });
  // The merged entry leaves the synced copy; the one that did not fit stays in it.
  assert.deepEqual(plan([tooLong, "c.example"]).keepSync, [tooLong]);
  assert.deepEqual(plan(["C.example ", tooLong, tooLong]).keepSync, [tooLong]);
  // An entry already in the local list leaves the synced copy too.
  assert.deepEqual(plan([big, tooLong]).keepSync, [tooLong]);
  // A synced copy that already holds only the left-out entries is not written again.
  assert.equal("keepSync" in plan([tooLong]), false);
  // Once it fits (the local list got shorter), the left-out entry is merged and the synced copy goes.
  const later = plan([tooLong], { ok: true, list: ["c.example"] });
  assert.deepEqual(later.list, ["c.example", tooLong]);
  assert.equal(later.dropSync, true);
  assert.equal("keepSync" in later, false);
});

// Removed entries (tombstones): a synced entry the user removed here is never merged again, and leaves the synced copy
// like a merged one, even when an old-version device writes its full list to sync again.
test("planTrustedRead never merges a removed entry and drops it from the synced copy", () => {
  const plan = (stored, syncList, removed) =>
    planTrustedRead({ stored, syncList, hasSyncKey: true, normalize: n, removed });
  assert.deepEqual(plan({ ok: true, list: ["a.example"] }, ["a.example", "X.example "], ["x.example"]), {
    list: ["a.example"],
    reset: false,
    write: false,
    dropSync: true,
  });
  // Restoring an unreadable list skips it too.
  assert.deepEqual(plan({ ok: false }, ["x.example", "b.example"], ["x.example"]).list, ["b.example"]);
  // A removed entry is never kept in the synced copy, even beside an entry left out for the budget.
  const big = "a".repeat(7500 - 4 - 20 - 12) + ".example";
  const tooLong = "b".repeat(30) + ".example";
  const kept = plan({ ok: true, list: [big] }, ["x.example", tooLong], ["x.example"]);
  assert.deepEqual([kept.list, kept.keepSync], [[big], [tooLong]]);
  // Without a record, nothing changes.
  assert.deepEqual(plan({ ok: true, list: [] }, ["x.example"]).list, ["x.example"]);
});

test("recordRemoved adds removed entries, clears added ones, and stays bounded", () => {
  assert.deepEqual(recordRemoved([], { removed: ["x.example"] }), ["x.example"]);
  assert.deepEqual(recordRemoved(["x.example", "y.example"], { added: ["x.example"] }), ["y.example"]);
  // A removed entry moves to the newest end, once.
  assert.deepEqual(recordRemoved(["x.example", "y.example"], { removed: ["x.example"] }), ["y.example", "x.example"]);
  assert.equal(MAX_REMOVED, 500);
  const many = Array.from({ length: 600 }, (_, index) => `r${index}.example`);
  const bounded = recordRemoved(many, { removed: ["new.example"] });
  assert.equal(bounded.length, 500);
  assert.equal(bounded.at(-1), "new.example");
  assert.equal(bounded[0], "r101.example");
  // The byte budget holds too: the oldest go first.
  const long = Array.from({ length: 300 }, (_, index) => `${"l".repeat(40)}${index}.example`);
  const fitted = recordRemoved(long, {});
  assert.ok(fitsSyncBudget(fitted) && fitted.length < 300);
  assert.equal(fitted.at(-1), long.at(-1));
});
