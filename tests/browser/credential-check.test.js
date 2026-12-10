import assert from "node:assert/strict";
import test from "node:test";
import { openExtensionPage, withFixture } from "./harness.js";
import { connectProvider } from "./ai-helpers.js";

const CHECK_URL = "https://openrouter.ai/api/v1/key";
const ACCEPTED = "OpenRouter accepted the OpenRouter API key.";
const REJECTED =
  "Your OpenRouter API key was not accepted. It may have expired or been revoked. Create a new one and save it in Settings.";
const UNKNOWN = "Couldn’t check the OpenRouter API key right now. It may still work. Reload this page to check again.";

// Settings with provider permissions granted and a fake fetch in the worker that records each credential check and
// answers it with `globalThis.checkStatus` (a status, or "network" for a failed request). With `holdChecks` set, each
// answer waits until `releaseCheck()`.
async function fakeCheckSettings({ gmail, context }) {
  const options = await openExtensionPage(context, gmail, "options.html");
  await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-state" }).catch(() => {}));
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  // The fake lives in the worker's memory; an extension API call resets its idle timer, so keep it awake.
  const keepAwake = setInterval(() => worker.evaluate(() => chrome.runtime.getPlatformInfo()).catch(() => {}), 2000);
  context.once("close", () => clearInterval(keepAwake));
  await worker.evaluate(() => {
    chrome.permissions.contains = async () => true;
    chrome.permissions.remove = async () => true;
    globalThis.checks = [];
    globalThis.checkStatus = 200;
    globalThis.fetch = async (url, init = {}) => {
      checks.push({
        url: String(url),
        method: init.method,
        headers: init.headers,
        credentials: init.credentials,
        redirect: init.redirect,
        cache: init.cache,
        referrer: init.referrer,
        referrerPolicy: init.referrerPolicy,
        body: init.body ?? null,
      });
      const index = checks.length - 1;
      const status = globalThis.holdChecks
        ? await new Promise((resolve) => {
            globalThis.waiting[index] = resolve;
          })
        : globalThis.checkStatus;
      if (status === "network") throw new TypeError("Failed to fetch");
      // A body the extension must never read: it stands for the account data OpenRouter returns.
      return new Response('{"data":{"email":"owner@example.invalid"}}', { status });
    };
    globalThis.waiting = {};
    // Answers the held check number `index` (from 0) with `status`.
    globalThis.releaseCheck = (index, status) => globalThis.waiting[index](status);
  });
  await options.evaluate(() => {
    chrome.permissions.request = async () => true;
  });
  return { options, worker };
}

const checks = (worker) => worker.evaluate(() => globalThis.checks);
const status = (options) => options.locator("#ai-settings-status");
const showing = (options, text) => status(options).getByText(text, { exact: true }).waitFor();

// Opens Settings again in the same tab, with the permission stub the worker's fake does not cover.
async function reopen(options) {
  await options.reload();
  await options.evaluate(() => {
    chrome.permissions.request = async () => true;
  });
}

test("saving a credential checks it once with the bearer credential and no cookies, and shows it accepted", async () => {
  await withFixture(async (fixture) => {
    const { options, worker } = await fakeCheckSettings(fixture);
    await connectProvider(options);
    await showing(options, ACCEPTED);
    assert.equal(await status(options).getAttribute("data-kind"), "success");
    const sent = await checks(worker);
    assert.equal(sent.length, 1, JSON.stringify(sent));
    assert.deepEqual(sent[0], {
      url: CHECK_URL,
      method: "GET",
      headers: { Authorization: "Bearer sk_or_fixture_123456" },
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      referrer: "",
      referrerPolicy: "no-referrer",
      body: null,
    });
    assert.equal(new URL(sent[0].url).origin, "https://openrouter.ai");
    // Accepted counts as verified, as a completed review does, so the popup shows the connection as Ready.
    assert.equal(
      await options.evaluate(async () => (await chrome.runtime.sendMessage({ type: "ai-state" })).verified),
      true,
    );
    assert.equal(
      await options.locator("#ai-active-provider").textContent(),
      "OpenRouter direct with GPT-6 Luna is active.",
    );
  });
});

test("opening and reloading Settings with a saved connection checks it once per load", async () => {
  await withFixture(async (fixture) => {
    const { options, worker } = await fakeCheckSettings(fixture);
    await connectProvider(options);
    await showing(options, ACCEPTED);
    await reopen(options);
    await showing(options, ACCEPTED);
    // The AI state arrives again on later changes; the page still sends only its one check for this load.
    await options.getByRole("checkbox", { name: "Include the email in AI reviews by default" }).uncheck();
    await options.evaluate(() => chrome.storage.session.set({ verifiedAiConnection: "another" }));
    await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-state" }));
    assert.equal((await checks(worker)).length, 2);
    await reopen(options);
    await showing(options, ACCEPTED);
    assert.equal((await checks(worker)).length, 3);
    // A second Settings tab is its own page load.
    const second = await openExtensionPage(fixture.context, fixture.gmail, "options.html");
    await showing(second, ACCEPTED);
    assert.equal((await checks(worker)).length, 4);
  });
});

test("a 401 shows the rejection sentence; the connection stays saved and is no longer verified", async () => {
  await withFixture(async (fixture) => {
    const { options, worker } = await fakeCheckSettings(fixture);
    await connectProvider(options);
    await showing(options, ACCEPTED);
    await worker.evaluate(() => {
      globalThis.checkStatus = 401;
    });
    await reopen(options);
    await showing(options, REJECTED);
    assert.equal(await status(options).getAttribute("data-kind"), "error");
    assert.equal(await options.locator("#ai-credential-state").textContent(), "Key not accepted");
    assert.equal(await options.locator("#ai-connection-state").textContent(), "Saved for this session");
    const state = await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-state" }));
    assert.equal(typeof state.connectionId, "string");
    assert.equal(state.verified, false);
    assert.equal(
      Boolean((await options.evaluate(() => chrome.storage.session.get("aiConnection"))).aiConnection),
      true,
      "the stored credential is kept",
    );
    // The field is ready for a new credential; saving it checks the new one.
    const token = options.getByLabel("OpenRouter API key");
    assert.equal(await token.isEditable(), true);
    assert.equal(await token.getAttribute("placeholder"), "Enter a new key to replace it");
    await worker.evaluate(() => {
      globalThis.checkStatus = 200;
    });
    await token.fill("sk_or_fixture_654321");
    await options.getByRole("button", { name: "Replace credential" }).click();
    await showing(options, ACCEPTED);
    const sent = await checks(worker);
    assert.equal(sent.length, 3);
    assert.deepEqual(sent[2].headers, { Authorization: "Bearer sk_or_fixture_654321" });
  });
});

test("a failed request shows the neutral text, never an error", async () => {
  await withFixture(async (fixture) => {
    const { options, worker } = await fakeCheckSettings(fixture);
    await worker.evaluate(() => {
      globalThis.checkStatus = "network";
    });
    await connectProvider(options);
    await showing(options, UNKNOWN);
    assert.equal(await status(options).getAttribute("data-kind"), "");
    await worker.evaluate(() => {
      globalThis.checkStatus = 503;
    });
    await reopen(options);
    await showing(options, UNKNOWN);
    assert.equal(await status(options).getAttribute("data-kind"), "");
    assert.equal(await options.locator("#ai-credential-state").textContent(), "Key saved for this session");
    assert.equal((await checks(worker)).length, 2);
  });
});

test("saving a new credential while a check runs checks the new connection once and drops the old result", async () => {
  await withFixture(async (fixture) => {
    const { options, worker } = await fakeCheckSettings(fixture);
    await connectProvider(options);
    await showing(options, ACCEPTED);
    await worker.evaluate(() => {
      globalThis.holdChecks = true;
    });
    await reopen(options);
    await showing(options, "Checking the OpenRouter API key…");
    assert.equal(await status(options).getAttribute("data-kind"), "loading");
    await options.waitForFunction(() => document.querySelector("#ai-provider").value === "openrouter");
    // The form is usable while the check runs.
    await options.getByLabel("OpenRouter API key").fill("sk_or_fixture_654321");
    await options.getByRole("button", { name: "Replace credential" }).click();
    // The new credential's check is the third request.
    await worker.evaluate(async () => {
      while (!globalThis.waiting[2]) await new Promise((resolve) => setTimeout(resolve, 20));
    });
    // The new credential is accepted first; then the old credential's check answers 401, after its connection changed.
    await worker.evaluate(() => globalThis.releaseCheck(2, 200));
    await showing(options, ACCEPTED);
    await worker.evaluate(() => globalThis.releaseCheck(1, 401));
    // Give the worker time to finish the old check (a slow machine can only make this pass without proving the drop,
    // never fail it).
    await worker.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)));
    const sent = await checks(worker);
    assert.equal(sent.length, 3, "one check on the reload, one for the new credential");
    assert.deepEqual(sent[1].headers, { Authorization: "Bearer sk_or_fixture_123456" });
    assert.deepEqual(sent[2].headers, { Authorization: "Bearer sk_or_fixture_654321" });
    // The old credential's 401 arrived after the connection changed: dropped, so the new connection stays verified.
    assert.equal(
      await options.evaluate(async () => (await chrome.runtime.sendMessage({ type: "ai-state" })).verified),
      true,
    );
    assert.equal(await status(options).textContent(), ACCEPTED);
  });
});

test("nothing is checked without a saved connection, from the popup or from the Gmail page", async () => {
  await withFixture(async (fixture) => {
    const { options, worker } = await fakeCheckSettings(fixture);
    await options.getByText("AI is off", { exact: true }).waitFor();
    await reopen(options);
    await options.getByText("AI is off", { exact: true }).waitFor();
    assert.deepEqual(
      await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-check-credential" })),
      null,
      "with no connection the worker answers null and sends nothing",
    );
    assert.equal(await status(options).textContent(), "");
    assert.equal((await checks(worker)).length, 0);
    await connectProvider(options);
    await showing(options, ACCEPTED);
    // Another extension page is not Settings: the worker does not answer it.
    const popup = await openExtensionPage(fixture.context, fixture.gmail, "popup.html");
    const fromPopup = await popup.evaluate(() =>
      chrome.runtime.sendMessage({ type: "ai-check-credential" }).catch(() => "no reply"),
    );
    assert.ok(fromPopup === undefined || fromPopup === "no reply", String(fromPopup));
    // Checking a message in Gmail and opening the popup send no check.
    await fixture.gmail.bringToFront();
    await fixture.gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await fixture.gmail.locator(".gpc-label").first().waitFor();
    await popup.reload();
    await popup.locator("body").waitFor();
    assert.equal((await checks(worker)).length, 1);
  });
});

// The fake fetch above bypasses the extension's content security policy. This one lets the worker's real fetch run:
// the browser resolves openrouter.ai to nowhere, and the test answers the request itself, so nothing leaves the machine.
test("the worker's real request to openrouter.ai passes the content security policy; http: is allowed and a scheme it does not list is refused", async () => {
  const seen = [];
  await withFixture(
    async ({ gmail, context }) => {
      await context.route("http://model.test/**", (route) => route.fulfill({ status: 200, body: "{}" }));
      await context.route("https://openrouter.ai/**", (route) => {
        const request = route.request();
        seen.push({ url: request.url(), method: request.method(), headers: request.headers() });
        return route.fulfill({
          status: 200,
          headers: { "access-control-allow-origin": "*", "content-type": "application/json" },
          body: "{}",
        });
      });
      const options = await openExtensionPage(context, gmail, "options.html");
      await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-state" }).catch(() => {}));
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
      await worker.evaluate(() => {
        chrome.permissions.contains = async () => true;
        chrome.permissions.remove = async () => true;
      });
      await options.evaluate(() => {
        chrome.permissions.request = async () => true;
      });
      await connectProvider(options);
      await showing(options, ACCEPTED);
      const checks = seen.filter(({ method }) => method === "GET");
      assert.equal(checks.length, 1, JSON.stringify(seen));
      assert.equal(checks[0].url, CHECK_URL);
      assert.equal(checks[0].headers.authorization, "Bearer sk_or_fixture_123456");
      assert.equal(checks[0].headers.cookie, undefined);
      assert.equal(checks[0].headers.referer, undefined);
      // The policy must allow http: for a user-chosen address, and must still refuse what it does not list.
      // model.test is answered by the route, nothing leaves the machine.
      const outcome = (url, init) =>
        worker.evaluate(
          ([target, requestInit]) =>
            fetch(target, requestInit).then(
              (response) => "answered " + response.type,
              (error) => "failed: " + error.name,
            ),
          [url, init],
        );
      // CSP is checked before the request leaves, so an answer proves connect-src allows http:.
      assert.equal(await outcome("http://model.test/ping", { mode: "no-cors" }), "answered opaque");
      // Without the policy a data: fetch succeeds, so a failure shows a scheme the policy does not list is refused.
      assert.equal(await outcome("data:text/plain,hi"), "failed: TypeError");
      const allowed = await worker.evaluate(() =>
        fetch("https://openrouter.ai/api/v1/key", { credentials: "omit" }).then(
          (response) => "answered " + response.status,
          (error) => "failed: " + error.name,
        ),
      );
      assert.equal(allowed, "answered 200");
    },
    undefined,
    { args: ["--host-resolver-rules=MAP openrouter.ai ~NOTFOUND, MAP model.test ~NOTFOUND"] },
  );
});
