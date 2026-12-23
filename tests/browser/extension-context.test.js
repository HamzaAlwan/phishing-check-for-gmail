// A Gmail tab that outlives its extension: after a reload or update Chrome keeps the old content script running, but
// its `chrome.runtime.id` is undefined and every extension call throws "Extension context invalidated".
import assert from "node:assert/strict";
import test from "node:test";
import { withFixture } from "./harness.js";
import { connectProvider, fakeProviderSettings } from "./ai-helpers.js";

const UNREAD = /provide readable headers/u;

// The content script's isolated world in the Gmail tab.
async function contentWorld({ contexts }, gmail) {
  const deadline = Date.now() + 5000;
  let world;
  while (
    !(world = contexts.find(
      ({ origin, auxData }) => auxData?.type === "isolated" && origin.startsWith("chrome-extension://"),
    ))
  ) {
    assert.ok(Date.now() < deadline, "the content script world was not found");
    await gmail.waitForTimeout(50);
  }
  return world;
}

// Every uncaught error and unhandled rejection in the Gmail tab, in any of its worlds (the content script's included).
// A control error and rejection thrown in the content script's world first prove that both are heard.
async function collectErrors(context, gmail) {
  const errors = [];
  gmail.on("pageerror", (error) => errors.push("pageerror: " + error.message));
  const cdp = await context.newCDPSession(gmail);
  const contexts = [];
  cdp.on("Runtime.executionContextCreated", ({ context: created }) => contexts.push(created));
  cdp.on("Runtime.exceptionThrown", ({ exceptionDetails }) =>
    errors.push(
      "exception: " +
        (exceptionDetails.exception?.description ?? exceptionDetails.text).split("\n").slice(0, 4).join(" | "),
    ),
  );
  await cdp.send("Runtime.enable");
  const watch = { errors, cdp, contexts };
  await cdp.send("Runtime.evaluate", {
    contextId: (await contentWorld(watch, gmail)).id,
    expression: `setTimeout(() => { throw new Error("control-throw"); }); Promise.reject(new Error("control-reject")); 0`,
  });
  const deadline = Date.now() + 5000;
  while (!(
    errors.some((text) => text.includes("control-throw")) && errors.some((text) => text.includes("control-reject"))
  )) {
    assert.ok(Date.now() < deadline, "the control errors were not heard: " + JSON.stringify(errors));
    await gmail.waitForTimeout(50);
  }
  errors.length = 0;
  return watch;
}

// Takes the content script's extension context away, as Chrome does: the runtime id goes and every call throws.
async function invalidate(watch, gmail) {
  const world = await contentWorld(watch, gmail);
  const { result } = await watch.cdp.send("Runtime.evaluate", {
    contextId: world.id,
    returnByValue: true,
    expression: `(() => {
      const lost = () => { throw new Error("Extension context invalidated."); };
      Object.defineProperty(chrome.runtime, "id", { configurable: true, get: () => undefined });
      for (const name of ["sendMessage", "connect", "getManifest", "getURL", "openOptionsPage"]) chrome.runtime[name] = lost;
      for (const area of [chrome.storage.local, chrome.storage.sync]) {
        area.get = lost;
        area.set = lost;
      }
      try {
        chrome.runtime.sendMessage({});
        return "sendMessage still works";
      } catch {
        return chrome.runtime.id === undefined ? "lost" : "id still set";
      }
    })()`,
  });
  assert.equal(result.value, "lost");
}

const focusedText = (gmail) => gmail.evaluate(() => document.activeElement?.textContent ?? "");

async function assertReloadNotice(gmail) {
  const notice = gmail.locator(".gpc-health");
  await notice.getByText("Reload this tab", { exact: true }).waitFor();
  assert.match(
    await notice.innerText(),
    /Phishing Check was updated, so this tab is running the old copy\. Reload to keep header checks and AI review working\./u,
  );
  assert.equal(await notice.getByRole("button", { name: "Reload tab", exact: true }).count(), 1);
  assert.equal(await notice.getByRole("button", { name: "Copy diagnostics" }).count(), 0);
  assert.equal(await gmail.getByText("Checks are not running").count(), 0);
}

test("after the extension context is lost, Check headers and Review with AI point at a reload notice and nothing throws", async () => {
  await withFixture(async (fixture) => {
    const { gmail, context } = fixture;
    const { options } = await fakeProviderSettings(fixture);
    await connectProvider(options);
    await gmail.bringToFront();
    const headers = gmail.getByRole("button", { name: "Check headers", exact: true });
    const ai = gmail.getByRole("button", { name: "Review with AI", exact: true });
    await ai.waitFor();
    await headers.waitFor();
    const watch = await collectErrors(context, gmail);
    await invalidate(watch, gmail);

    await headers.click();
    await assertReloadNotice(gmail);
    // A click on a disabled control leads to the notice's button.
    assert.equal(await focusedText(gmail), "Reload tab");
    await gmail.evaluate(() => document.body.focus());
    // Disabled with aria-disabled, which Playwright will not click unless forced; a person still can.
    await ai.click({ force: true });
    assert.equal(await focusedText(gmail), "Reload tab");
    // Give a stray failure time to show.
    await gmail.waitForTimeout(800);
    assert.equal(await headers.getAttribute("aria-disabled"), "true");
    assert.equal(await ai.getAttribute("aria-disabled"), "true");
    assert.equal(await ai.getAttribute("aria-expanded"), "false");
    assert.equal(await gmail.getByText(UNREAD).count(), 0);
    assert.equal(await gmail.locator(".gpc-health").count(), 1);

    // The local check needs no extension call: it still runs and shows its result.
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await gmail.locator(".gpc-banner .gpc-label").getByText("No strong warning signs", { exact: true }).waitFor();
    await headers.click({ force: true });
    await gmail.waitForTimeout(500);
    assert.equal(await gmail.getByText(UNREAD).count(), 0);
    assert.deepEqual(watch.errors, []);

    // Reload tab loads the page again, which brings the extension's current copy: a new document, no notice.
    await gmail.evaluate(() => {
      window.beforeReload = true;
    });
    await Promise.all([
      gmail.waitForEvent("load"),
      gmail.locator(".gpc-health").getByRole("button", { name: "Reload tab", exact: true }).click(),
    ]);
    assert.equal(await gmail.evaluate(() => window.beforeReload ?? false), false);
    await gmail.getByRole("button", { name: "Check headers", exact: true }).waitFor();
    assert.equal(await gmail.locator(".gpc-health").count(), 0);
    assert.equal(
      await gmail.getByRole("button", { name: "Check headers", exact: true }).getAttribute("aria-disabled"),
      null,
    );
  });
});

test("a tab shown again notices the lost context on its own, without a click", async () => {
  await withFixture(async ({ gmail, context }) => {
    await gmail.getByRole("button", { name: "Check headers", exact: true }).waitFor();
    const watch = await collectErrors(context, gmail);
    await invalidate(watch, gmail);
    assert.equal(await gmail.locator(".gpc-health").count(), 0);
    await gmail.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await assertReloadNotice(gmail);
    assert.equal(
      await gmail.getByRole("button", { name: "Check headers", exact: true }).getAttribute("aria-disabled"),
      "true",
    );
    assert.deepEqual(watch.errors, []);
  });
});

test("after a real reload of the extension, the old tab shows the reload notice and Check headers says nothing wrong", async () => {
  await withFixture(async ({ gmail, context }) => {
    const headers = gmail.getByRole("button", { name: "Check headers", exact: true });
    await headers.waitFor();
    const watch = await collectErrors(context, gmail);
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await worker.evaluate(() => chrome.runtime.reload()).catch(() => {});
    // The old content script's id goes once Chrome has unloaded the old copy.
    const deadline = Date.now() + 10_000;
    for (;;) {
      await gmail.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      if (await gmail.locator(".gpc-health").count()) break;
      assert.ok(Date.now() < deadline, "the reload notice did not appear");
      await gmail.waitForTimeout(200);
    }
    await assertReloadNotice(gmail);
    await headers.click({ force: true });
    await gmail.waitForTimeout(800);
    assert.equal(await headers.getAttribute("aria-disabled"), "true");
    assert.equal(await gmail.getByText(UNREAD).count(), 0);
    assert.deepEqual(watch.errors, []);
  });
});

// Automatic header checks are on by default; a tab that lost its extension must not start one for a message it opens.
test("a tab that lost its extension starts no automatic header check for a message opened afterwards", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      await gmail.locator(".gpc-banner .gpc-label").first().waitFor({ state: "attached" });
      // The first message's own automatic check, refused by the harness, ends before the extension goes.
      await gmail.waitForFunction(
        () => document.querySelector(".gpc-banner .gpc-header-button").getAttribute("aria-disabled") !== "true",
      );
      const reads = [];
      await context.route(
        (url) => ["om", "att"].includes(url.searchParams.get("view")),
        (route) => {
          reads.push(route.request().url());
          return route.fulfill({ status: 403 });
        },
      );
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
      await worker.evaluate(() => chrome.runtime.reload()).catch(() => {});
      const deadline = Date.now() + 10_000;
      for (;;) {
        await gmail.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        if (await gmail.locator(".gpc-health").count()) break;
        assert.ok(Date.now() < deadline, "the reload notice did not appear");
        await gmail.waitForTimeout(200);
      }
      await gmail.evaluate(() =>
        document
          .querySelector("main")
          .insertAdjacentHTML(
            "beforeend",
            '<article class="adn ads" data-message-id="#msg-f:9001"><header class="gE"><span class="gD" name="Example Support" email="help@shop.example">Example Support</span></header>' +
              '<div class="ii gt"><div class="a3s aiL"><p>Your order has shipped.</p></div></div></article>',
          ),
      );
      // The old copy still checks the new message locally.
      await gmail.locator(".gpc-banner").nth(1).locator(".gpc-label").waitFor({ state: "attached" });
      await gmail.waitForTimeout(800);
      assert.deepEqual(reads, []);
    },
    undefined,
    { mode: "automatic" },
  );
});
