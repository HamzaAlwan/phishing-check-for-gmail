// A failed settings read or AI state read is tried again after 250 ms, 1 s and 4 s, then waits for the next change.
// A newer read cancels the retries of an older one.
import assert from "node:assert/strict";
import test from "node:test";
import { READ_RETRY_DELAYS, defaultSettings } from "../src/settings.js";
import { watchSettings } from "../src/browser.js";
import { watchAiState } from "../src/ai/settings.js";

// A stubbed `chrome` whose sendMessage answers from `answer(message)`; returns the sent messages and a way to fire
// a storage change.
function stubChrome(answer) {
  const sent = [];
  const changeListeners = [];
  globalThis.chrome = {
    runtime: {
      // A live extension context always has an id (src/session/extension-context.js).
      id: "abcdefghijklmnopabcdefghijklmnop",
      sendMessage: async (message) => {
        sent.push(message.type);
        return answer(message);
      },
    },
    storage: { onChanged: { addListener: (listener) => changeListeners.push(listener) } },
    permissions: { onAdded: { addListener() {} }, onRemoved: { addListener() {} } },
  };
  return { sent, change: (changes, area) => changeListeners.forEach((listener) => listener(changes, area)) };
}

// Lets the promise chains of the stubbed reads settle.
const settle = async () => {
  for (let index = 0; index < 10; index++) await Promise.resolve();
};

test("the retry delays are 250 ms, 1 s and 4 s", () => {
  assert.deepEqual(READ_RETRY_DELAYS, [250, 1000, 4000]);
});

for (const [name, watch, changeKey, area] of [
  ["watchSettings", () => watchSettings(() => {}), "mode", "sync"],
  ["watchAiState", () => watchAiState(() => {}), "aiConnection", "session"],
]) {
  test(`${name} retries a failing read three times, at 250 ms, 1 s and 4 s, then stops`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { sent } = stubChrome(async () => {
      throw new Error("worker gone");
    });
    watch(() => {});
    await settle();
    assert.equal(sent.length, 1);
    for (const [index, delay] of [250, 1000, 4000].entries()) {
      t.mock.timers.tick(delay - 1);
      await settle();
      assert.equal(sent.length, index + 1, `not before ${delay} ms`);
      t.mock.timers.tick(1);
      await settle();
      assert.equal(sent.length, index + 2, `again after ${delay} ms`);
    }
    t.mock.timers.tick(60000);
    await settle();
    assert.equal(sent.length, 4, "no fourth retry");
  });

  test(`${name}: a newer read cancels the retries of an older one`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let fail = true;
    const { sent, change } = stubChrome(async (message) => {
      if (fail) throw new Error("worker gone");
      return message.type === "read-settings" ? { settings: { mode: "manual" } } : { connectionId: null };
    });
    watch(() => {});
    await settle();
    // A storage change starts a newer read, which succeeds: the first read's pending retry is dropped.
    fail = false;
    change({ [changeKey]: { newValue: 1 } }, area);
    await settle();
    assert.equal(sent.length, 2);
    t.mock.timers.tick(10000);
    await settle();
    assert.equal(sent.length, 2, "no retry after the newer read succeeded");
  });
}

// A listener that throws is a bug in the page, not a failed read: no onError, no defaults, no re-reads.
for (const [name, watch, answer] of [
  ["watchSettings", (listener, onError) => watchSettings(listener, onError), { settings: { mode: "manual" } }],
  ["watchAiState", (listener, onError) => watchAiState(listener, onError), { connectionId: null }],
]) {
  test(`${name} does not treat a throwing listener as a failed read`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { sent } = stubChrome(async () => answer);
    const delivered = [];
    let errors = 0;
    // The listener's error is logged, not left as an unhandled rejection.
    const logged = t.mock.method(console, "error", () => {});
    watch(
      (value) => {
        delivered.push(value);
        throw new Error("listener bug");
      },
      () => errors++,
    );
    await settle();
    t.mock.timers.tick(60000);
    await settle();
    assert.equal(sent.length, 1, "read once");
    assert.equal(errors, 0, "onError not called");
    assert.equal(delivered.length, 1, "delivered once, never the defaults after it");
    assert.deepEqual(
      logged.mock.calls.map((call) => call.arguments[0]?.message),
      ["listener bug"],
    );
  });
}

// A Gmail tab that could not read its settings must not fetch headers on its own: the user may have turned that off.
test("watchSettings hands out the defaults without automatic header checks while the settings cannot be read", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let fail = true;
  stubChrome(async () => {
    if (fail) throw new Error("worker gone");
    return { settings: { ...defaultSettings } };
  });
  const delivered = [];
  watchSettings((value) => delivered.push(value));
  await settle();
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].autoHeaders, false);
  assert.equal(delivered[0].mode, "automatic");
  fail = false;
  t.mock.timers.tick(250);
  await settle();
  assert.equal(delivered.length, 2);
  assert.equal(delivered[1].autoHeaders, true, "the stored settings, once read, decide");
});
