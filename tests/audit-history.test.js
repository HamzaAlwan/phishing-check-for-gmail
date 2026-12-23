import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import {
  ADDRESS_LIMIT,
  HISTORY_KEY,
  HISTORY_LIMIT,
  WARMUP_MS,
  contactKey,
  createContactWriter,
  createHistory,
  isFirstAddress,
  isFirstContact,
  mergeContact,
  recordContact,
  validHistory,
} from "../src/privacy/history.js";

const DAY = 86400000;
const start = Date.UTC(2026, 0, 1);

test("history stores salted hashes, never readable domains", async () => {
  const history = createHistory(start, "salt-1");
  const key = await contactKey(history.salt, "vendor.example");
  assert.match(key, /^[0-9a-f]{32}$/u);
  assert.notEqual(key, await contactKey("salt-2", "vendor.example"));
  const next = recordContact(history, key, await contactKey(history.salt, "msg:abc"), start);
  assert.ok(!JSON.stringify(next).includes("vendor.example"));
  assert.ok(!JSON.stringify(next).includes("abc"));
});

test("a domain is first-time only on its first message, and not during the warm-up", () => {
  let history = createHistory(start, "s");
  const later = start + WARMUP_MS + DAY;
  assert.equal(isFirstContact(history, "d1", "m1", start + DAY), false, "warm-up");
  assert.equal(isFirstContact(history, "d1", "m1", later), true);
  history = recordContact(history, "d1", "m1", later);
  assert.equal(isFirstContact(history, "d1", "m1", later + DAY), true, "the same first message stays first-time");
  assert.equal(isFirstContact(history, "d1", "m2", later + DAY), false);
  assert.equal(isFirstContact(null, "d1", "m1", later), false);
});

test("history is bounded and drops the least recently seen", () => {
  let history = createHistory(start, "s");
  for (let index = 0; index < HISTORY_LIMIT + 50; index++)
    history = recordContact(history, "d" + index, "m" + index, start + index * 1000);
  assert.equal(Object.keys(history.entries).length, HISTORY_LIMIT);
  assert.ok(!Object.hasOwn(history.entries, "d0"));
  assert.ok(Object.hasOwn(history.entries, "d" + (HISTORY_LIMIT + 49)));
});

test("first contact adds nothing alone and strengthens payment and brand combinations", () => {
  const base = { sender: { name: "Accounts", address: "ar@vendor.example" }, links: [], attachments: [] };
  const alone = analyzeMessage({ ...base, text: "Hello, nice to meet you." }, { firstContact: true });
  assert.equal(alone.score, 0);
  assert.ok(alone.findings.some(({ code, points }) => code === "sender-first-contact" && points === 0));
  const bank = analyzeMessage(
    { ...base, text: "Please update our bank details for the next invoice payment." },
    { firstContact: true },
  );
  assert.ok(bank.findings.some(({ code }) => code === "combo-payment-context"));
  assert.ok(
    bank.score >
      analyzeMessage({ ...base, text: "Please update our bank details for the next invoice payment." }).score,
  );
  const brand = analyzeMessage(
    { ...base, sender: { name: "PayPal", address: "x@pp-notice.example" }, text: "Hi" },
    { firstContact: true },
  );
  assert.ok(brand.findings.some(({ code }) => code === "combo-new-sender-brand"));
});

test("a display name with the user's own organisation or address from outside is flagged", () => {
  const own = "me@acme-corp.com";
  const check = (name, address) =>
    analyzeMessage({ sender: { name, address }, links: [], text: "Hi", attachments: [] }, { ownAddress: own });
  const codes = (result) => result.findings.map(({ code }) => code);
  assert.ok(codes(check("Acme Corp IT Support", "helpdesk@gmail.com")).includes("sender-own-organization"));
  assert.ok(codes(check("me@acme-corp.com", "x@evil.example")).includes("sender-own-address"));
  assert.notEqual(check("me@acme-corp.com", "x@evil.example").label, "Safe");
  // Colleagues, and outside senders with unrelated names, stay quiet.
  assert.deepEqual(codes(check("Acme Corp IT Support", "it@acme-corp.com")), []);
  assert.deepEqual(codes(check("Jane Doe", "jane@partner.example")), []);
  // A free-mail user has no organisation name to protect.
  assert.deepEqual(
    codes(
      analyzeMessage(
        { sender: { name: "Hiking fan club", address: "x@club.example" }, links: [], text: "Hi", attachments: [] },
        { ownAddress: "me@gmail.com" },
      ),
    ),
    [],
  );
});

test("the worker merges one sent entry into the stored history, and drops one hashed with another salt", async () => {
  const key = await contactKey("s", "vendor.example");
  const messageKey = await contactKey("s", "msg:abc");
  const other = await contactKey("s", "other.example");
  const entry = { salt: "s", key, messageKey };
  // No history yet: one starts with the entry's salt, in the stored format.
  assert.deepEqual(mergeContact(undefined, entry, start), {
    version: 1,
    salt: "s",
    startedAt: start,
    entries: { [key]: { first: messageKey, seen: start } },
    addressesSince: start,
  });
  const stored = recordContact(createHistory(start, "s"), other, messageKey, start);
  assert.deepEqual(mergeContact(stored, entry, start + DAY), {
    ...recordContact(stored, key, messageKey, start + DAY),
    addressesSince: start + DAY,
  });
  assert.equal(mergeContact(stored, { ...entry, salt: "replaced" }, start), null);
  for (const broken of [null, { ...entry, salt: "" }, { ...entry, key: "vendor.example" }, { ...entry, messageKey: 1 }])
    assert.equal(mergeContact(stored, broken, start), null);
});

test("two entries recorded at the same moment are both stored by the worker's queue", async () => {
  let value = { [HISTORY_KEY]: createHistory(start, "s") };
  // Every read and write takes a turn of the event loop, as chrome.storage does.
  const area = {
    get: async (name) => {
      await new Promise((resolve) => setTimeout(resolve));
      return { [name]: value[name] };
    },
    set: async (items) => {
      await new Promise((resolve) => setTimeout(resolve));
      value = { ...value, ...items };
    },
  };
  const record = createContactWriter(area, () => start);
  const keys = await Promise.all(["a.example", "b.example", "msg:1"].map((text) => contactKey("s", text)));
  const results = await Promise.all([
    record({ salt: "s", key: keys[0], messageKey: keys[2] }),
    record({ salt: "s", key: keys[1], messageKey: keys[2] }),
    record({ salt: "other", key: keys[1], messageKey: keys[2] }),
  ]);
  assert.deepEqual(results, [true, true, false]);
  assert.deepEqual(Object.keys(value[HISTORY_KEY].entries).sort(), [keys[0], keys[1]].sort());
  // A failed write does not block the next.
  const failing = createContactWriter({ ...area, set: async () => Promise.reject(new Error("quota")) });
  await assert.rejects(failing({ salt: "s", key: keys[0], messageKey: keys[2] }));
  assert.equal(await createContactWriter(area)({ salt: "s", key: keys[0], messageKey: keys[2] }), true);
});

test("the worker refuses an entry whose keys are not strings or whose salt is not one the extension makes", async () => {
  const key = await contactKey("s", "vendor.example");
  const messageKey = await contactKey("s", "msg:abc");
  const salt = crypto.randomUUID();
  const entry = { salt, key, messageKey };
  // The form the Gmail tab sends (a crypto.randomUUID() salt) is accepted.
  assert.ok(mergeContact(undefined, entry, start));
  for (const broken of [
    { ...entry, key: [key] },
    { ...entry, messageKey: [messageKey] },
    { ...entry, salt: "x".repeat(10000) },
    { ...entry, salt: [salt] },
    { ...entry, salt: "with space" },
  ]) {
    assert.equal(mergeContact(undefined, broken, start), null);
    let value = {};
    const area = {
      get: async () => ({ ...value }),
      set: async (items) => {
        value = { ...value, ...items };
      },
    };
    assert.equal(await createContactWriter(area, () => start)(broken), false);
    assert.deepEqual(value, {}, "nothing is stored");
  }
});

const HASH = (letter) => letter.repeat(32);
const contact = (fields) => ({ salt: "s", key: HASH("a"), messageKey: HASH("b"), ...fields });

test("an install with a domain history waits two weeks before a free-mail address counts as new", () => {
  const old = { version: 1, salt: "s", startedAt: start, entries: {} };
  const updated = start + 60 * DAY;
  assert.equal(validHistory(old), true);
  assert.equal(isFirstAddress(old, HASH("c"), HASH("b"), updated), false, "addresses not counted yet");
  const history = mergeContact(old, contact(), updated);
  assert.equal(history.addressesSince, updated);
  assert.equal(isFirstAddress(history, HASH("c"), HASH("b"), updated + 13 * DAY), false);
  assert.equal(isFirstAddress(history, HASH("c"), HASH("b"), updated + 14 * DAY), true);
  assert.equal(mergeContact(history, contact(), updated + DAY).addressesSince, updated, "set once");
});

test("the first message from a free-mail address stays first and the next one is not", () => {
  const later = start + 20 * DAY;
  let history = mergeContact(null, contact(), start);
  history = mergeContact(history, contact({ addressKey: HASH("c") }), later);
  assert.equal(isFirstAddress(history, HASH("c"), HASH("b"), later + DAY), true);
  assert.equal(isFirstAddress(history, HASH("c"), HASH("d"), later + DAY), false);
});

test("addresses have their own limit and push out no domain", () => {
  let history = mergeContact(null, contact(), start);
  for (let index = 0; index < ADDRESS_LIMIT + 50; index++)
    history = mergeContact(history, contact({ addressKey: index.toString(16).padStart(32, "0") }), start + index);
  assert.equal(Object.keys(history.addresses).length, ADDRESS_LIMIT);
  assert.ok(!Object.hasOwn(history.addresses, "0".repeat(32)));
  assert.ok(Object.hasOwn(history.entries, HASH("a")));
});

test("an entry with a malformed address hash is dropped", () => {
  assert.equal(mergeContact(null, contact({ addressKey: "me@gmail.com" }), start), null);
});

test("a damaged start date for addresses is replaced by the next write", () => {
  const damaged = { ...createHistory(start, "s"), addressesSince: "x" };
  assert.equal(mergeContact(damaged, contact(), start + DAY).addressesSince, start + DAY);
});
