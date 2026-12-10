import assert from "node:assert/strict";
import test from "node:test";
import { openExtensionPage, withFixture } from "./harness.js";

const send = (page, message) => page.evaluate((m) => chrome.runtime.sendMessage(m), message);
const banner = (gmail) => gmail.getByRole("button", { name: "Check this message", exact: true }).waitFor();

async function stopWorker(context, page) {
  const session = await context.newCDPSession(page);
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  await worker.evaluate(() => {
    globalThis.beforeStop = true;
  });
  await session.send("ServiceWorker.enable");
  await session.send("ServiceWorker.stopAllWorkers");
  // Playwright keeps listing the worker, so confirm the stop by a lost in-memory marker, a rejected probe, or a probe that hangs on the dead worker.
  const deadline = Date.now() + 5000;
  let stopped = false;
  while (!stopped) {
    assert.ok(Date.now() < deadline, "the service worker did not stop");
    const probe =
      context
        .serviceWorkers()[0]
        ?.evaluate(() => globalThis.beforeStop !== true)
        .catch(() => true) ?? true;
    stopped = await Promise.race([probe, new Promise((resolve) => setTimeout(resolve, 500, true))]);
    if (!stopped) await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

test("the popup still finds Gmail after the service worker stops", async () => {
  await withFixture(async ({ gmail, context }) => {
    await banner(gmail);
    const popup = await openExtensionPage(context, gmail, "popup.html");
    assert.equal(await send(popup, { type: "gmail-available" }), true);
    await stopWorker(context, popup);
    assert.equal(await send(popup, { type: "gmail-available" }), true);
    assert.equal(await send(popup, { type: "focus-gmail" }), true);
  });
});

test("a closed Gmail tab is not reported", async () => {
  await withFixture(async ({ gmail, context }) => {
    await banner(gmail);
    const popup = await openExtensionPage(context, gmail, "popup.html");
    assert.equal(await send(popup, { type: "gmail-available" }), true);
    await gmail.close();
    await popup.bringToFront();
    assert.equal(await send(popup, { type: "gmail-available" }), false);
  });
});

test("a warning sets a symbol badge and a readable title", async () => {
  await withFixture(async ({ gmail, context }) => {
    await gmail.locator(".a3s a").evaluate((link) => {
      link.href = "https://different.example/login";
    });
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await gmail.getByText("Suspicious", { exact: true }).waitFor();
    await openExtensionPage(context, gmail, "popup.html");
    await gmail.bringToFront();
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const read = () =>
      worker.evaluate(async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        return {
          text: await chrome.action.getBadgeText({ tabId: tab.id }),
          title: await chrome.action.getTitle({ tabId: tab.id }),
        };
      });
    let result = await read();
    for (let attempt = 0; attempt < 20 && result.text !== "!"; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      result = await read();
    }
    assert.deepEqual(result, { text: "!", title: "Phishing Check: Suspicious" });
  });
});

test("a reloaded Gmail tab is still reported", async () => {
  await withFixture(async ({ gmail, context }) => {
    await banner(gmail);
    const popup = await openExtensionPage(context, gmail, "popup.html");
    await gmail.reload();
    await banner(gmail);
    assert.equal(await send(popup, { type: "gmail-available" }), true);
  });
});

test("a restarted worker removes the stored choices of the removed excerpt preview and keeps the others", async () => {
  await withFixture(async ({ gmail, context }) => {
    await banner(gmail);
    const popup = await openExtensionPage(context, gmail, "popup.html");
    await popup.evaluate(() =>
      chrome.storage.local.set({ aiExcerptPreview: true, aiExcerptSend: true, aiIncludeEmailByDefault: false }),
    );
    await stopWorker(context, popup);
    // Any message starts the worker again.
    assert.equal(await send(popup, { type: "gmail-available" }), true);
    await popup.waitForFunction(async () => {
      const stored = await chrome.storage.local.get(["aiExcerptPreview", "aiExcerptSend"]);
      return Object.keys(stored).length === 0;
    });
    assert.deepEqual(await popup.evaluate(() => chrome.storage.local.get("aiIncludeEmailByDefault")), {
      aiIncludeEmailByDefault: false,
    });
  });
});
