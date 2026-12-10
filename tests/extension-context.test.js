import assert from "node:assert/strict";
import test from "node:test";
import { createExtensionContext, isContextLoss } from "../src/session/extension-context.js";

const LOST = () => {
  throw new Error("Extension context invalidated.");
};

// A stand-in for `chrome` with a runtime id that a test can take away, as Chrome does when the extension reloads.
function fakeChrome() {
  const calls = [];
  const chrome = {
    runtime: {
      id: "abcdefghijklmnopabcdefghijklmnop",
      sendMessage: async (message) => {
        calls.push(message);
        return true;
      },
    },
  };
  return { chrome, calls };
}

test("the context is alive while chrome.runtime.id is a string, and lost for good once it is not", () => {
  const { chrome } = fakeChrome();
  const context = createExtensionContext(() => chrome);
  assert.equal(context.alive(), true);
  assert.equal(context.lost, false);
  delete chrome.runtime.id;
  assert.equal(context.alive(), false);
  assert.equal(context.lost, true);
  chrome.runtime.id = "abcdefghijklmnopabcdefghijklmnop";
  assert.equal(context.alive(), false, "once lost, it stays lost for the page");
});

test("no chrome, no runtime or a runtime whose id throws counts as lost, without throwing", () => {
  for (const chrome of [undefined, {}, { runtime: null }, { runtime: { id: "" } }]) {
    assert.equal(createExtensionContext(() => chrome).alive(), false, JSON.stringify(chrome));
  }
  const throwing = {
    runtime: {
      get id() {
        throw new Error("Extension context invalidated.");
      },
    },
  };
  assert.equal(createExtensionContext(() => throwing).alive(), false);
});

test("a call that throws 'Extension context invalidated' flips the context to lost and gives the fallback", () => {
  const { chrome } = fakeChrome();
  const context = createExtensionContext(() => chrome);
  chrome.runtime.getManifest = LOST;
  assert.equal(
    context.call((api) => api.runtime.getManifest().version, ""),
    "",
  );
  assert.equal(context.lost, true);
  // Lost: the call is not made at all.
  let made = false;
  assert.equal(
    context.call(() => {
      made = true;
      return 1;
    }, 0),
    0,
  );
  assert.equal(made, false);
});

test("an unrelated error from a call is passed on and does not mark the context lost", () => {
  const { chrome } = fakeChrome();
  const context = createExtensionContext(() => chrome);
  assert.throws(
    () =>
      context.call(() => {
        throw new TypeError("bad argument");
      }, null),
    TypeError,
  );
  assert.equal(context.lost, false);
});

test("a request never throws: it rejects, and a lost context makes no extension call", async () => {
  const { chrome, calls } = fakeChrome();
  const context = createExtensionContext(() => chrome);
  assert.equal(await context.request((api) => api.runtime.sendMessage({ type: "a" })), true);
  assert.deepEqual(calls, [{ type: "a" }]);
  // A synchronous throw becomes a rejection and flips the context.
  chrome.runtime.sendMessage = LOST;
  let outcome;
  assert.doesNotThrow(() => {
    outcome = context.request((api) => api.runtime.sendMessage({ type: "b" }));
  });
  await assert.rejects(outcome, /Extension context invalidated/u);
  assert.equal(context.lost, true);
  chrome.runtime.sendMessage = async (message) => calls.push(message);
  await assert.rejects(
    context.request((api) => api.runtime.sendMessage({ type: "c" })),
    /Extension context invalidated/u,
  );
  assert.deepEqual(calls, [{ type: "a" }]);
});

test("a request that rejects with the loss also flips the context; another rejection does not", async () => {
  const { chrome } = fakeChrome();
  const context = createExtensionContext(() => chrome);
  chrome.runtime.sendMessage = async () => {
    throw new Error("Could not establish connection. Receiving end does not exist.");
  };
  await assert.rejects(context.request((api) => api.runtime.sendMessage({})));
  assert.equal(context.lost, false);
  chrome.runtime.sendMessage = async () => {
    throw new Error("Extension context invalidated.");
  };
  await assert.rejects(context.request((api) => api.runtime.sendMessage({})));
  assert.equal(context.lost, true);
});

test("onLost listeners hear the loss once, whichever way it is noticed", () => {
  const { chrome } = fakeChrome();
  const context = createExtensionContext(() => chrome);
  let heard = 0;
  context.onLost(() => heard++);
  context.alive();
  assert.equal(heard, 0);
  chrome.runtime.getURL = LOST;
  context.call((api) => api.runtime.getURL("x"), null);
  delete chrome.runtime.id;
  context.alive();
  context.alive();
  assert.equal(heard, 1);
});

test("the loss is recognised by Chrome's message only", () => {
  assert.equal(isContextLoss(new Error("Extension context invalidated.")), true);
  assert.equal(isContextLoss(new Error("Receiving end does not exist.")), false);
  assert.equal(isContextLoss(undefined), false);
});
