import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

export const extension = fileURLToPath(new URL("../../extension", import.meta.url));
export const thread = await readFile(new URL("../fixtures/thread.html", import.meta.url), "utf8");
export const inbox = "https://mail.google.com/mail/u/0/";
export const conversation = inbox + "#inbox/fixture";

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Also printed by `npm run smoke:live` (scripts/smoke-checks.mjs) under each failed check.
export async function failureNotes(context) {
  const notes = [];
  for (const worker of context.serviceWorkers()) {
    const state = await worker
      .evaluate(() => ({
        fakeFetch: !String(globalThis.fetch).includes("[native code]"),
        requests: globalThis.requests?.length ?? null,
      }))
      .catch((error) => "unreadable: " + error.message.split("\n")[0]);
    notes.push("background worker: " + JSON.stringify(state));
  }
  for (const page of context.pages()) {
    const text = await page
      .evaluate(() =>
        [...document.querySelectorAll(".gpc-label, .gpc-ai-region, #ai-feedback")]
          .map((node) => (node.innerText ?? node.textContent).replace(/\s+/gu, " ").trim().slice(0, 400))
          .filter(Boolean)
          .join(" | "),
      )
      .catch(() => "");
    if (text) notes.push(new URL(page.url()).pathname + ": " + text);
  }
  return notes.length ? "At failure: " + notes.join("; ") : "At failure: nothing to report";
}

// Chrome for Testing sometimes dies on its own right after launch on macOS: its crash reports show it failing inside
// the system's accessibility code, about once in a thousand launches. A dead browser is not a test result, so the
// test starts again in a new browser, once. A failure in a browser that is still alive is never retried.
export async function withFixture(run, pageHtml = thread, options = {}) {
  const state = { died: false };
  try {
    return await runFixture(run, pageHtml, options, state);
  } catch (error) {
    if (!state.died) throw error;
    // Said out loud, so a run's output shows how often it happens.
    const note = "The browser died on its own (" + error.message.split("\n")[0] + "); started again.";
    (options.onRelaunch ?? ((text) => console.error("ℹ " + text)))(note);
    return await runFixture(run, pageHtml, options, { died: false });
  }
}

// `mode` is the stored scan mode (null stores none, as on a fresh install); `settings` holds other stored preferences,
// such as `{ autoHeaders: false }` for a test about the local check alone.
async function runFixture(
  run,
  pageHtml,
  {
    args = [],
    mode = "manual",
    settings = {},
    profile = "",
    aiMotion = false,
    allowLocalPorts = [],
    extensionPath = extension,
  },
  state,
) {
  await readFile(new URL("../../extension/manifest.json", import.meta.url));
  let closing = false;
  const context = await chromium
    .launchPersistentContext(profile, {
      channel: "chromium",
      headless: true,
      executablePath: process.env.PHISHING_TEST_CHROMIUM || undefined,
      args: ["--disable-extensions-except=" + extensionPath, "--load-extension=" + extensionPath, ...args],
    })
    .catch((error) => {
      // The browser can also die before the launch call returns.
      if (/has been closed|Target closed|disconnected/u.test(error.message)) state.died = true;
      throw error;
    });
  // A close the harness did not ask for means the browser process is gone.
  context.on("close", () => {
    if (!closing) state.died = true;
  });
  try {
    const unexpected = [];
    // Waits end as soon as their condition holds; the limit only decides how long a slow machine is given.
    context.setDefaultTimeout(Number(process.env.PHISHING_TEST_TIMEOUT) || 15000);
    // A port a test serves itself is not intercepted at all, so the browser's own rules (CORS, site access) apply to it.
    const isIntercepted = (url) => {
      const text = String(url);
      return (
        /^https?:\/\//u.test(text) && !allowLocalPorts.some((port) => text.startsWith("http://127.0.0.1:" + port + "/"))
      );
    };
    await context.route(isIntercepted, (route) => {
      if (route.request().url().split("#")[0] === inbox) {
        return route.fulfill({ contentType: "text/html; charset=utf-8", body: pageHtml });
      }
      unexpected.push(route.request().url());
      return route.abort();
    });
    const stored = { ...(mode && { mode }), ...settings };
    if (Object.keys(stored).length) {
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
      await worker.evaluate((value) => chrome.storage.sync.set(value), stored);
    }
    const [gmail] = context.pages();
    // While the AI panel's opening animation runs, a click on a button inside it can land on the banner behind it:
    // the page's own hit test already sees the button, but the browser's input hit test still uses the clipped
    // frame. Nobody clicks within 180 ms of opening a panel, but a test does, so the animation is off unless a test
    // asks for it (aiMotion) to measure it.
    if (!aiMotion)
      await gmail.addInitScript(() => {
        const add = () => {
          const style = document.createElement("style");
          style.textContent = ".gpc-ai-region, .gpc-ai-region .gpc-ai-inline { transition: none !important; }";
          document.head.append(style);
        };
        // The document may not have a head yet when this runs.
        if (document.head) add();
        else document.addEventListener("DOMContentLoaded", add, { once: true });
      });
    await gmail.goto(conversation);
    try {
      await run({ gmail, context, unexpected });
    } catch (error) {
      // A failing browser test says what was on screen and whether the background worker still holds the test's
      // fake AI responses: Chrome can restart that worker, which silently drops them.
      const notes = await failureNotes(context);
      error.message += "\n" + notes;
      // The test reporter prints the stack, which was fixed when the error was created.
      if (typeof error.stack === "string") error.stack += "\n" + notes;
      throw error;
    }
  } finally {
    closing = true;
    await context.close();
  }
}

export const QUIET_LABEL = "No strong warning signs";

// Waits for the quiet result in `banner`, which proves its check has finished, and states that none of it is on screen.
export async function assertSilent(banner) {
  await banner.locator(".gpc-label", { hasText: QUIET_LABEL }).waitFor({ state: "attached" });
  assert.equal(await banner.isVisible(), false, "a quiet result draws no banner");
}

// The keyboard shortcut: the message the worker sends the Gmail tab for it (src/background.js).
export async function askForCheck(context) {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  await worker.evaluate(async () => {
    // Only the Gmail tab listens; a test may have an extension page open beside it.
    for (const { id } of await chrome.tabs.query({})) {
      await chrome.tabs.sendMessage(id, { type: "check-message" }).catch(() => {});
    }
  });
}

// Gives the extension a month of sender history that holds nobody, so the open message's sender is new to the reader.
export async function forgetAllSenders(gmail, context) {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  // The first load records this sender; replacing the history before that write lands would let it win.
  await worker.evaluate(async () => {
    for (let attempt = 0; attempt < 250; attempt++) {
      const { senderHistory } = await chrome.storage.local.get("senderHistory");
      if (Object.keys(senderHistory?.entries ?? {}).length) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("the message was never recorded");
  });
  const since = Date.now() - 30 * 86400000;
  await worker.evaluate((senderHistory) => chrome.storage.local.set({ senderHistory }), {
    version: 1,
    salt: "fixture-salt",
    startedAt: since,
    addressesSince: since,
    entries: {},
  });
  await gmail.reload();
}

export async function openExtensionPage(context, gmail, path) {
  const page = await context.newPage();
  await page.goto("chrome://extensions/");
  const item = page.locator("extensions-item").filter({ hasText: "Phishing Check for Gmail" });
  const extensionId = await item.getAttribute("id", { timeout: 5000 });
  assert.match(extensionId, /^[a-p]{32}$/u);
  await gmail.bringToFront();
  await page.goto("chrome-extension://" + extensionId + "/" + path);
  return page;
}
