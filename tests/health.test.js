import assert from "node:assert/strict";
import test from "node:test";
import {
  FAILED_THREADS,
  LOAD_GRACE_MS,
  SETTLE_MS,
  createHealth,
  isThreadView,
  observeHealth,
} from "../src/session/health.js";
import { HEALTH_COPY, copyDiagnostics } from "../src/ui/health-notice.js";

const T0 = 1_000_000;
const AFTER_LOAD = T0 + LOAD_GRACE_MS;
const threadA = "#inbox/FMfcgzQXJWDsKmzNlqVbbbbbbbbbbbbb";
const threadB = "#inbox/FMfcgzQXJWDsKmzNlqVccccccccccccc";

// Observe the same unreadable thread at `start` and again once it has had time to settle.
function failThread(health, route, start) {
  let next = observeHealth(health, { now: start, route, readable: false }).health;
  next = observeHealth(next, { now: start + SETTLE_MS, route, readable: false }).health;
  return next;
}

test("thread views are told apart from lists, drafts, chat and compose", () => {
  assert.equal(isThreadView(threadA), true);
  assert.equal(isThreadView("#label/Work%2FClients/FMfcgzQXJWDsKmzNlqVbbbbbbbbbbbbb"), true);
  assert.equal(isThreadView("#inbox/17c2e3f4a5b6c7d8"), true);
  assert.equal(isThreadView("#inbox"), false);
  assert.equal(isThreadView("#inbox/p2"), false);
  assert.equal(isThreadView("#drafts/FMfcgzQXJWDsKmzNlqVbbbbbbbbbbbbb"), false);
  assert.equal(isThreadView("#chat/dm/abcdefghijklmnopqrst"), false);
  assert.equal(isThreadView("#inbox?compose=FMfcgzQXJWDsKmzNlqVbbbbbbbbbbbbb"), false);
  assert.equal(isThreadView(""), false);
});

test("repeated unreadable threads after page load mark the page as unreadable", () => {
  assert.equal(FAILED_THREADS, 2);
  let health = createHealth(T0);
  health = failThread(health, threadA, AFTER_LOAD);
  assert.equal(health.broken, false, "one thread is not enough");
  health = failThread(health, threadB, AFTER_LOAD + 10_000);
  assert.equal(health.broken, true);
});

test("a thread that is still loading asks to be checked again and does not count yet", () => {
  const first = observeHealth(createHealth(T0), { now: AFTER_LOAD, route: threadA, readable: false });
  assert.equal(first.recheckIn, SETTLE_MS);
  assert.equal(first.health.failures.length, 0);
  const loaded = observeHealth(first.health, { now: AFTER_LOAD + 500, route: threadA, readable: true });
  assert.equal(loaded.health.failures.length, 0);
  assert.equal(loaded.recheckIn, undefined);
});

test("nothing counts during page load", () => {
  let health = createHealth(T0);
  health = failThread(health, threadA, T0);
  health = failThread(health, threadB, T0 + 4000);
  assert.equal(health.broken, false);
  const waiting = observeHealth(health, { now: T0 + 8000, route: threadB, readable: false });
  assert.equal(waiting.recheckIn, LOAD_GRACE_MS - 8000);
});

test("a readable thread clears the count and the unreadable state", () => {
  let health = createHealth(T0);
  health = failThread(health, threadA, AFTER_LOAD);
  health = failThread(health, threadB, AFTER_LOAD + 10_000);
  assert.equal(health.broken, true);
  health = observeHealth(health, { now: AFTER_LOAD + 20_000, route: threadA, readable: true }).health;
  assert.equal(health.broken, false);
  assert.equal(health.failures.length, 0);
});

test("the same thread failing twice counts once, and list views change nothing", () => {
  let health = createHealth(T0);
  health = failThread(health, threadA, AFTER_LOAD);
  health = observeHealth(health, { now: AFTER_LOAD + 6000, route: "#inbox", readable: false }).health;
  health = failThread(health, threadA, AFTER_LOAD + 7000);
  assert.equal(health.failures.length, 1);
  assert.equal(health.broken, false);
});

test("a copy that finishes after the notice was hidden or shown again leaves the status alone", async () => {
  const { promise: written, resolve: finishWrite } = Promise.withResolvers();
  Object.defineProperty(navigator, "clipboard", { value: { writeText: () => written }, configurable: true });
  try {
    const status = { textContent: "" };
    const output = { textContent: "", hidden: true };
    let current = true;
    copyDiagnostics("counts", { status, output, current: () => current });
    assert.equal(output.textContent, "counts");
    current = false;
    finishWrite();
    await written;
    await new Promise((resolve) => setTimeout(resolve));
    assert.equal(status.textContent, "");
    // The notice still shown: the copy reports itself as before.
    const shown = { textContent: "" };
    copyDiagnostics("counts", { status: shown, output, current: () => true });
    await new Promise((resolve) => setTimeout(resolve));
    assert.equal(shown.textContent, HEALTH_COPY.copied);
  } finally {
    delete navigator.clipboard;
  }
});

test("a check that threw is counted for the diagnostics, apart from unreadable threads", async () => {
  const { recordCheckFailure } = await import("../src/session/health.js");
  const { gmailDiagnostics } = await import("../src/providers/gmail-diagnostics.js");
  const counting = { querySelectorAll: () => ({ length: 0 }) };
  let health = createHealth(T0);
  health = recordCheckFailure(recordCheckFailure(health));
  assert.equal(health.failedChecks, 2);
  assert.equal(health.broken, false, "a rule crash is not the page being unreadable");
  assert.equal(health.failures.length, 0);
  // Reading a thread later keeps the count.
  health = observeHealth(health, {
    now: AFTER_LOAD,
    route: "#inbox/FMfcgzQZTMqQdHhNkbFwXbnPKZ",
    readable: true,
  }).health;
  assert.equal(health.failedChecks, 2);
  const report = (failedChecks) =>
    JSON.parse(gmailDiagnostics(counting, { version: "1.0.0", threadView: true, unreadableThreads: 0, failedChecks }));
  assert.equal(report(2).failedChecks, 2);
  assert.equal("failedChecks" in report(0), false);
});

test("failedChecks keeps at most 100 failing messages, the oldest leaving first", async () => {
  const { recordCheckOutcome } = await import("../src/session/health.js");
  let health = createHealth(T0);
  for (let index = 0; index < 105; index += 1) health = recordCheckOutcome(health, "k" + index, true);
  assert.equal(health.failedChecks, 100);
  assert.equal(health.failingChecks.length, 100);
  // k0..k4 left: they no longer count, so a success for them changes nothing; k5 is still kept.
  assert.equal(recordCheckOutcome(health, "k0", false), health);
  assert.equal(recordCheckOutcome(health, "k5", false).failedChecks, 99);
  assert.equal(recordCheckOutcome(health, "k104", false).failedChecks, 99);
});

test("a released message no longer counts, under either of its keys", async () => {
  const { forgetChecks, recordCheckOutcome } = await import("../src/session/health.js");
  let health = recordCheckOutcome(recordCheckOutcome(createHealth(T0), "banner-1", true), "m2", true);
  assert.equal(forgetChecks(health, ["banner-9", ""]), health, "nothing to forget changes nothing");
  health = forgetChecks(health, ["banner-1", ""]);
  assert.deepEqual([health.failedChecks, health.failingChecks], [1, ["m2"]]);
  health = forgetChecks(health, ["banner-2", "m2"]);
  assert.deepEqual([health.failedChecks, health.failingChecks], [0, []]);
});

// Scored before Gmail set its id, a message is keyed by its banner's id; once the id appears the banner is released
// (messageRemains) and the new one is keyed by the Gmail id. Its entry moves to the new key: still one message.
test("a message that gains its Gmail id while failing counts once", async () => {
  const { forgetChecks, recordCheckOutcome } = await import("../src/session/health.js");
  const { messageRemains } = await import("../src/session/check.js");
  const host = {};
  assert.equal(
    messageRemains({ id: "", legacyId: "", body: host }, { id: "g1", legacyId: "", body: host }, true),
    false,
  );
  let health = recordCheckOutcome(createHealth(T0), "banner-1", true);
  health = forgetChecks(health, ["banner-1", ""]);
  health = recordCheckOutcome(health, "g1", true);
  assert.deepEqual([health.failedChecks, health.failingChecks], [1, ["g1"]]);
});

// Beside the current count, the total since the page loaded: each message key once, the first time it fails. A rescore,
// a success then a new failure, or a release does not change it.
test("failedChecksSinceLoad counts each message key once, the first time it fails, and is kept after a release", async () => {
  const { forgetChecks, recordCheckOutcome } = await import("../src/session/health.js");
  const { gmailDiagnostics } = await import("../src/providers/gmail-diagnostics.js");
  let health = createHealth(T0);
  assert.equal(health.failedChecksSinceLoad ?? 0, 0);
  health = recordCheckOutcome(health, "m1", false);
  assert.equal(health.failedChecksSinceLoad ?? 0, 0, "a success adds nothing");
  health = recordCheckOutcome(health, "m1", true);
  health = recordCheckOutcome(health, "m1", true);
  assert.equal(health.failedChecksSinceLoad, 1);
  health = recordCheckOutcome(recordCheckOutcome(health, "m1", false), "m1", true);
  assert.equal(health.failedChecksSinceLoad, 1, "the same message failing again is not a new failure");
  health = recordCheckOutcome(health, "m2", true);
  health = forgetChecks(health, ["m1", "m2"]);
  assert.deepEqual([health.failedChecks, health.failedChecksSinceLoad], [0, 2]);
  health = recordCheckOutcome(health, "m1", true);
  assert.deepEqual([health.failedChecks, health.failedChecksSinceLoad], [1, 2]);
  const counting = { querySelectorAll: () => ({ length: 0 }) };
  const report = (counts) =>
    JSON.parse(gmailDiagnostics(counting, { version: "1.0.0", threadView: true, unreadableThreads: 0, ...counts }));
  assert.deepEqual(
    [
      report({ failedChecks: 0, failedChecksSinceLoad: 2 }).failedChecks,
      report({ failedChecksSinceLoad: 2 }).failedChecksSinceLoad,
    ],
    [undefined, 2],
  );
  assert.equal("failedChecksSinceLoad" in report({ failedChecksSinceLoad: 0 }), false);
});

test("failedChecks counts each message once while its check keeps failing, and not after it succeeds", async () => {
  const { recordCheckOutcome } = await import("../src/session/health.js");
  let health = createHealth(T0);
  assert.equal(recordCheckOutcome(health, "m1", false), health, "a success with nothing failing changes nothing");
  health = recordCheckOutcome(health, "m1", true);
  // Re-scored after a settings or header change, and failing again: still one.
  health = recordCheckOutcome(health, "m1", true);
  health = recordCheckOutcome(health, "m1", true);
  assert.equal(health.failedChecks, 1);
  health = recordCheckOutcome(health, "m2", true);
  assert.equal(health.failedChecks, 2);
  // m1 now succeeds: no longer counted; failing again later counts it once more.
  health = recordCheckOutcome(health, "m1", false);
  assert.equal(health.failedChecks, 1);
  health = recordCheckOutcome(health, "m1", true);
  assert.equal(health.failedChecks, 2);
  health = recordCheckOutcome(recordCheckOutcome(health, "m1", false), "m2", false);
  assert.equal(health.failedChecks, 0);
  assert.equal(health.broken, false);
});

// The notice has two states: the page can't be read ("unreadable"), or this tab runs a copy of the extension whose
// context is gone ("reload"). The second wins anywhere, also outside a thread, and has its own wording.
test("a lost extension context asks for a reload, everywhere, before any other notice", async () => {
  const { noticeKind } = await import("../src/session/health.js");
  const { RELOAD_COPY } = await import("../src/ui/health-notice.js");
  const broken = { ...createHealth(T0), broken: true };
  assert.equal(noticeKind(createHealth(T0), { threadView: true, contextLost: false }), null);
  assert.equal(noticeKind(broken, { threadView: true, contextLost: false }), "unreadable");
  assert.equal(noticeKind(broken, { threadView: false, contextLost: false }), null);
  assert.equal(noticeKind(createHealth(T0), { threadView: false, contextLost: true }), "reload");
  assert.equal(noticeKind(broken, { threadView: true, contextLost: true }), "reload");
  assert.deepEqual(RELOAD_COPY, {
    title: "Reload this tab",
    text: "Phishing Check was updated, so this tab is running the old copy. Reload to keep header checks and AI review working.",
    button: "Reload tab",
  });
});
