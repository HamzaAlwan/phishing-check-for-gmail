import assert from "node:assert/strict";
import test from "node:test";
import { NO_BADGE, badgeAppearance, createBadgePublisher } from "../src/session/badge.js";

test("badge levels map to symbols and unknown levels get no badge", () => {
  assert.equal(badgeAppearance("likely").text, "!!");
  assert.equal(badgeAppearance("suspicious").title, "Phishing Check: Suspicious");
  for (const level of ["constructor", "__proto__", "toString", "", undefined, 3]) {
    assert.deepEqual(badgeAppearance(level), NO_BADGE);
  }
});

test("a badge send the worker refuses or fails is sent again", async () => {
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const sent = [];
  const replies = [false, Promise.reject(new Error("no receiver")), true];
  replies[1].catch(() => {});
  const publish = createBadgePublisher(async (message) => {
    sent.push(message);
    return replies.shift();
  });
  for (let round = 0; round < 4; round++) {
    publish("suspicious");
    await settle();
  }
  assert.deepEqual(sent, Array(3).fill({ type: "set-badge", level: "suspicious" }));
  publish("");
  await settle();
  assert.equal(sent.length, 4);
});

test("after a back/forward cache restore the confirmed level is sent again", async () => {
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const sent = [];
  const publish = createBadgePublisher(async (message) => {
    sent.push(message.level);
    return true;
  });
  publish("likely");
  await settle();
  publish("likely");
  await settle();
  assert.deepEqual(sent, ["likely"]);
  // Chrome cleared the tab's badge while the page was in the cache.
  publish.forget();
  publish("likely");
  await settle();
  assert.deepEqual(sent, ["likely", "likely"]);
  publish("likely");
  await settle();
  assert.equal(sent.length, 2);
});

// A content script whose extension was reloaded throws "Extension context invalidated" from sendMessage at once.
test("a send that throws at once is not passed on to the caller, and is tried again on the next publish", async () => {
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  let calls = 0;
  const publish = createBadgePublisher(() => {
    calls++;
    throw new Error("Extension context invalidated.");
  });
  assert.doesNotThrow(() => publish("likely"));
  await settle();
  assert.doesNotThrow(() => publish("likely"));
  assert.equal(calls, 2);
});
