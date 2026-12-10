import assert from "node:assert/strict";
import test from "node:test";
import { createTabRegistry, pruneDecision } from "../src/session/tabs.js";

function fakeArea() {
  const data = {};
  return {
    async get(key) {
      await Promise.resolve();
      return key in data ? { [key]: structuredClone(data[key]) } : {};
    },
    async set(values) {
      await Promise.resolve();
      Object.assign(data, structuredClone(values));
    },
  };
}

test("add keeps most recent last and ignores duplicates", async () => {
  const tabs = createTabRegistry(fakeArea());
  await tabs.add(1);
  await tabs.add(2);
  await tabs.add(1);
  assert.deepEqual(await tabs.list(), [2, 1]);
});

test("concurrent adds and removes never lose updates", async () => {
  const tabs = createTabRegistry(fakeArea());
  await Promise.all([tabs.add(1), tabs.add(2), tabs.add(3), tabs.remove(2)]);
  assert.deepEqual(await tabs.list(), [1, 3]);
});

test("invalid ids are ignored and the list is capped", async () => {
  const tabs = createTabRegistry(fakeArea());
  await tabs.add("7");
  await tabs.add(1.5);
  assert.deepEqual(await tabs.list(), []);
  const capped = createTabRegistry(fakeArea(), { limit: 3 });
  for (const id of [1, 2, 3, 4, 5]) await capped.add(id);
  assert.deepEqual(await capped.list(), [3, 4, 5]);
});

test("state survives a new registry over the same area", async () => {
  const area = fakeArea();
  await createTabRegistry(area).add(4);
  assert.deepEqual(await createTabRegistry(area).list(), [4]);
});

test("a timed-out ping keeps the tab and a rejected or wrong reply removes it", () => {
  assert.equal(pruneDecision("timeout"), "keep");
  assert.equal(pruneDecision(true), "keep");
  assert.equal(pruneDecision("rejected"), "remove");
  assert.equal(pruneDecision(undefined), "remove");
  assert.equal(pruneDecision(false), "remove");
});

test("the presence port is closed when the page enters the back/forward cache and reopened once on its restore", async () => {
  const { presenceStep } = await import("../src/session/tabs.js");
  assert.equal(presenceStep(true, { type: "pagehide", persisted: true }), "disconnect");
  assert.equal(presenceStep(false, { type: "pageshow", persisted: true }), "connect");
  // Never a second live port: a restore with the port still open, or a repeated restore, connects nothing.
  assert.equal(presenceStep(true, { type: "pageshow", persisted: true }), "none");
  // A port the worker already closed (onDisconnect) is reopened on the restore.
  assert.equal(presenceStep(false, { type: "pagehide", persisted: true }), "none");
  // An ordinary load or unload is not a cache visit: the port opened at startup stays as it is.
  assert.equal(presenceStep(true, { type: "pageshow", persisted: false }), "none");
  assert.equal(presenceStep(true, { type: "pagehide", persisted: false }), "none");
  assert.equal(presenceStep(false, { type: "pageshow", persisted: false }), "none");
});
