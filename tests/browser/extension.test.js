import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { popupDoc } from "./ai-helpers.js";
import {
  assertSilent,
  conversation,
  extension,
  inbox,
  openExtensionPage,
  thread,
  wait,
  withFixture,
} from "./harness.js";

test("one open email shows its sender without a picker and gives AI and import visible buttons", async () => {
  await withFixture(async ({ gmail, context }) => {
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    const control = await openExtensionPage(context, gmail, "popup.html");
    await gmail.bringToFront();
    await control.evaluate(() => chrome.action.openPopup());
    await control.waitForFunction(() => {
      const doc = chrome.extension.getViews({ type: "popup" })[0]?.document;
      return (
        doc?.querySelector(".gpc-label")?.textContent === "No strong warning signs" &&
        doc.querySelector("#ai-state")?.textContent === "Off"
      );
    });
    const state = await control.evaluate(() => {
      const popup = chrome.extension.getViews({ type: "popup" })[0];
      const { document } = popup;
      return {
        pickerHidden: document.getElementById("message-field").hidden,
        sender: document.getElementById("single-sender")?.textContent,
        aiStatus: document.getElementById("ai-state")?.textContent,
        secondaryActions: ["check-headers", "ai-setup"].map((id) => {
          const button = document.getElementById(id);
          return !button.hidden && popup.getComputedStyle(button).borderColor !== "rgba(0, 0, 0, 0)";
        }),
      };
    });
    assert.deepEqual(state, {
      pickerHidden: true,
      sender: "Example Support",
      aiStatus: "Off",
      secondaryActions: [true, true],
    });
  });
});

test("switching providers forgets the old route and a model change does not require retyping the key", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await worker.evaluate(() => {
      globalThis.releasedOrigins = [];
      chrome.permissions.contains = async () => true;
      chrome.permissions.remove = async ({ origins }) => {
        releasedOrigins.push(...origins);
        return true;
      };
    });
    await options.evaluate(() => {
      chrome.permissions.request = async () => true;
    });
    await options.getByLabel("AI provider").selectOption("openai");
    assert.equal(await options.getByLabel("AI model").locator('option[value="claude-haiku-5.5"]').count(), 0);
    await options.getByLabel("OpenAI API key").fill("fixture-openai-key-123456");
    await options.getByRole("button", { name: "Connect OpenAI", exact: true }).click();
    await options.getByText("Saved for this session", { exact: true }).waitFor();
    await options.getByLabel("AI provider").selectOption("openrouter");
    await options.getByLabel("AI model").selectOption("gpt-6.1-terra");
    await options.getByLabel("OpenRouter API key").fill("fixture-router-key-123456");
    await options.getByRole("button", { name: "Connect OpenRouter", exact: true }).click();
    // The save's own message gives way at once to the check of the new key, which the harness's network refuses.
    await options
      .getByText("Couldn’t check the OpenRouter API key right now. It may still work. Reload this page to check again.")
      .waitFor();
    const session = () => options.evaluate(async () => (await chrome.storage.session.get("aiConnection")).aiConnection);
    const switched = await session();
    assert.equal(switched.provider, "openrouter");
    assert.equal(switched.model, "gpt-6.1-terra");
    assert.ok(!JSON.stringify(switched).includes("fixture-router-key"));
    assert.deepEqual(await worker.evaluate(() => releasedOrigins), ["https://api.openai.com/*"]);
    await options.getByLabel("AI model").selectOption("claude-haiku-5.5");
    await options.getByRole("button", { name: "Save model", exact: true }).click();
    await options.getByText("Model updated.").waitFor();
    const updated = await session();
    assert.equal(updated.model, "claude-haiku-5.5");
    assert.deepEqual(updated.sealed, switched.sealed);
    assert.notEqual(updated.revision, switched.revision);

    await worker.evaluate(() => {
      globalThis.lastReview = null;
      globalThis.fetch = async (url, init) => {
        const body = JSON.parse(init.body);
        lastReview = {
          url,
          model: body.model,
          correctKey: init.headers.Authorization === "Bearer fixture-router-key-123456",
        };
        return Response.json({
          choices: [{ message: { content: '{"verdict":"uncertain","reason":"Limited evidence."}' } }],
        });
      };
    });
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await gmail.bringToFront();
    await options.evaluate(() => chrome.action.openPopup());
    await options.waitForFunction(() => {
      const doc = chrome.extension.getViews({ type: "popup" })[0]?.document;
      return (
        doc?.querySelector("#ai-description").textContent === "OpenRouter direct with Claude Haiku 5.5" &&
        !doc.querySelector("#ai-open").hidden
      );
    });
    const disclosure = await options.evaluate(() => {
      const doc = chrome.extension.getViews({ type: "popup" })[0].document;
      doc.querySelector("#ai-open").click();
      return doc.querySelector("#ai-consent").textContent;
    });
    assert.match(
      disclosure,
      /ToOpenRouter → Amazon Bedrock or Google Vertex \(Anthropic Claude Haiku 5\.5\)\. Billed to your OpenRouter account\./u,
    );
    assert.equal(await worker.evaluate(() => lastReview), null);
    // The email preview is included by default and arrives asynchronously; Send must enable once it has.
    await options
      .waitForFunction(
        () => chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector("#ai-send")?.disabled === false,
        null,
        { timeout: 5000 },
      )
      .catch(() => assert.fail("Send never enabled after the email preview was requested"));
    await options.evaluate(() =>
      chrome.extension.getViews({ type: "popup" })[0].document.querySelector("#ai-send").click(),
    );
    await options.waitForFunction(
      () =>
        chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector("#ai-state").textContent === "Reviewed",
    );
    assert.deepEqual(await worker.evaluate(() => lastReview), {
      url: "https://openrouter.ai/api/v1/chat/completions",
      model: "anthropic/claude-haiku-5.5",
      correctKey: true,
    });
  });
});

test("the AI setup is off by default and keeps its token in browser session storage", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await options.getByText("AI is off", { exact: true }).waitFor();
    assert.equal(await options.getByLabel("OpenRouter API key").getAttribute("type"), "password");
    await options.getByRole("button", { name: "Connect OpenRouter" }).waitFor();
    // The Gmail tab registry is the only expected session key; nothing sensitive may be stored.
    const session = await options.evaluate(() => chrome.storage.session.get(null));
    assert.deepEqual(
      Object.keys(session).filter((key) => key !== "gmailTabs"),
      [],
    );
    assert.ok(
      session.gmailTabs === undefined ||
        (Array.isArray(session.gmailTabs) && session.gmailTabs.every(Number.isInteger)),
    );
    await options.evaluate(() => {
      chrome.permissions.request = async () => false;
    });
    const connect = options.getByRole("button", { name: "Connect OpenRouter" });
    await options.getByLabel("OpenRouter API key").fill("sk_or_fixture_123456");
    await connect.click();
    await options.getByText("Allow access to OpenRouter to connect.", { exact: true }).waitFor();
    const unchanged = await options.evaluate(() => chrome.storage.session.get(null));
    assert.deepEqual(
      Object.keys(unchanged).filter((key) => key !== "gmailTabs"),
      [],
    );

    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await worker.evaluate(() => {
      chrome.permissions.contains = async () => true;
      chrome.permissions.remove = async (permission) => {
        globalThis.removedAiOrigin = permission.origins[0];
        return true;
      };
    });
    await options.evaluate(() => {
      chrome.permissions.request = async () => true;
    });
    await connect.click();
    await options.getByText("Saved for this session", { exact: true }).waitFor();
    assert.equal(await options.getByLabel("OpenRouter API key").inputValue(), "");
    const storedToken = await options.evaluate(
      async () => (await chrome.storage.session.get("aiConnection")).aiConnection,
    );
    assert.equal(storedToken.token, undefined);
    assert.equal(storedToken.sealed.iv.length, 12);
    assert.ok(storedToken.sealed.ciphertext.length > 20);
    assert.ok(!JSON.stringify(storedToken).includes("sk_or_fixture_123456"));
    const key = await worker.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open("gpc-private-keys");
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const db = request.result;
            const lookup = db.transaction("keys", "readonly").objectStore("keys").get("encryption");
            lookup.onsuccess = () => {
              const { algorithm, extractable } = lookup.result;
              db.close();
              resolve({ algorithm: algorithm.name, length: algorithm.length, extractable });
            };
          };
        }),
    );
    assert.deepEqual(key, { algorithm: "AES-GCM", length: 256, extractable: false });
    assert.deepEqual(await options.evaluate(() => chrome.storage.local.get(null)), {});
    await options.getByRole("button", { name: "Disconnect and forget" }).click();
    await options.getByRole("button", { name: "Confirm disconnect" }).click();
    await options.getByText("AI is off", { exact: true }).waitFor();
    await options.getByText("OpenRouter disconnected and key forgotten.").waitFor();
    assert.deepEqual(
      Object.keys(await options.evaluate(() => chrome.storage.session.get(null))).filter((key) => key !== "gmailTabs"),
      [],
    );
    assert.equal(await worker.evaluate(() => globalThis.removedAiOrigin), "https://openrouter.ai/*");
  });
});

test("a remembered token works after restarting Chrome and can be made session-only or forgotten", async (t) => {
  const profile = await mkdtemp(join(tmpdir(), "gpc-remember-"));
  t.after(() => rm(profile, { recursive: true, force: true }));
  const token = "fixture_router_remember_0123456";
  await withFixture(
    async ({ gmail, context }) => {
      const options = await openExtensionPage(context, gmail, "options.html");
      const remember = options.getByRole("checkbox", { name: "Remember on this device", exact: true });
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
      await worker.evaluate(() => {
        chrome.permissions.contains = async () => true;
      });
      await options.evaluate(() => {
        chrome.permissions.request = async () => true;
      });
      await options.getByLabel("OpenRouter API key").fill(token);
      assert.equal(await remember.isChecked({ timeout: 2000 }), false);
      await remember.check();
      await options.getByRole("button", { name: "Connect OpenRouter" }).click();
      await options.getByText("Remembered on this device", { exact: true }).waitFor();
      const record = await options.evaluate(
        async () => (await chrome.storage.local.get("rememberedAiConnection")).rememberedAiConnection,
      );
      assert.equal(record.sealed.iv.length, 12);
      assert.ok(!JSON.stringify(record).includes(token));
      assert.deepEqual(await options.evaluate(() => chrome.storage.sync.get(null)), { mode: "manual" });
      assert.deepEqual(await options.evaluate(() => chrome.storage.session.get("aiConnection")), {});
    },
    thread,
    { profile },
  );

  await withFixture(
    async ({ gmail, context }) => {
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
      await worker.evaluate((credential) => {
        chrome.permissions.contains = async () => true;
        globalThis.requests = [];
        globalThis.fetch = async (_url, init) => {
          // Opening Settings checks the credential with a GET (tests/browser/credential-check.test.js); only reviews
          // count here.
          if (init.method === "GET") return new Response(null, { status: 200 });
          requests.push(init.headers.Authorization === `Bearer ${credential}`);
          return Response.json({
            choices: [
              {
                finish_reason: "stop",
                message: {
                  content: '{"verdict":"uncertain","reason":"The local findings lack enough context."}',
                },
              },
            ],
          });
        };
      }, token);
      const options = await openExtensionPage(context, gmail, "options.html");
      const remember = options.getByRole("checkbox", { name: "Remember on this device", exact: true });
      await options.getByText("Remembered on this device", { exact: true }).waitFor();
      await options.getByText("Key saved on this device", { exact: true }).waitFor({ timeout: 2000 });
      assert.equal(await options.getByLabel("OpenRouter API key").inputValue(), "");
      assert.equal(await remember.isChecked(), true);
      await gmail.bringToFront();
      await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
      await options.evaluate(() => chrome.action.openPopup());
      await options.waitForFunction(() => {
        const button = chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector("#ai-open");
        return button && !button.hidden;
      });
      await popupDoc(options, (doc) => {
        doc.querySelector("#ai-open").click();
      });
      assert.deepEqual(await worker.evaluate(() => requests), []);
      // The email preview is included by default; Send stays disabled until it has arrived.
      await options
        .waitForFunction(
          () => chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector("#ai-send")?.disabled === false,
          null,
          { timeout: 5000 },
        )
        .catch(() => assert.fail("Send never enabled after the email preview was requested"));
      await popupDoc(options, (doc) => {
        doc.querySelector("#ai-send").click();
      });
      await options.waitForFunction(() =>
        chrome.extension
          .getViews({ type: "popup" })[0]
          ?.document.querySelector("#ai-opinion")
          ?.textContent.includes("Uncertain"),
      );
      assert.deepEqual(await worker.evaluate(() => requests), [true]);
      await options.bringToFront();

      await remember.uncheck();
      await options.getByRole("button", { name: "Save storage preference" }).click();
      await options.getByText("Saved for this session", { exact: true }).waitFor();
      await options.getByText("Key saved for this session", { exact: true }).waitFor({ timeout: 2000 });
      assert.deepEqual(await options.evaluate(() => chrome.storage.local.get("rememberedAiConnection")), {});
      await remember.check();
      await options.getByRole("button", { name: "Save storage preference" }).click();
      await options.getByText("Remembered on this device", { exact: true }).waitFor();
      await options.getByRole("button", { name: "Disconnect and forget" }).click();
      await options.getByRole("button", { name: "Confirm disconnect" }).click();
      await options.getByText("AI is off", { exact: true }).waitFor();
      assert.deepEqual(await options.evaluate(() => chrome.storage.local.get("rememberedAiConnection")), {});
      assert.deepEqual(await options.evaluate(() => chrome.storage.session.get("aiConnection")), {});
    },
    thread,
    { profile },
  );
});

const SEALED_FIXTURE = { iv: Array(12).fill(1), ciphertext: Array(24).fill(2) };
const rememberedEntry = (provider) => ({
  id: "fixture-" + provider,
  provider,
  model: "gpt-6-luna",
  revision: "fixture-" + provider,
  sealed: SEALED_FIXTURE,
});
const storedAiRecords = (page) =>
  page.evaluate(async () => {
    // The worker answers once its start-up clean-up has finished, so the storage read below is after it.
    await chrome.runtime.sendMessage({ type: "ai-state" });
    return chrome.storage.local.get(["rememberedAiConnection", "aiOneClick"]);
  });

// Runs one browser, then another on the same profile: the second one's worker starts with what the first one stored.
async function seedThenRestart(t, provider, afterRestart) {
  const profile = await mkdtemp(join(tmpdir(), "gpc-retired-"));
  t.after(() => rm(profile, { recursive: true, force: true }));
  await withFixture(
    async ({ gmail, context }) => {
      const options = await openExtensionPage(context, gmail, "options.html");
      await options.evaluate((records) => chrome.storage.local.set(records), {
        rememberedAiConnection: rememberedEntry(provider),
        aiOneClick: { provider },
      });
    },
    thread,
    { profile },
  );
  await withFixture(
    async ({ gmail, context }) => afterRestart(await openExtensionPage(context, gmail, "options.html")),
    thread,
    { profile },
  );
}

test("a remembered connection and one-click consent of the removed Apify route are forgotten when the worker starts", async (t) => {
  await seedThenRestart(t, "apify", async (options) => {
    assert.deepEqual(await storedAiRecords(options), {});
    await options.getByText("AI is off", { exact: true }).waitFor();
    // No leftover to disconnect: the stored entry that would have offered it is gone.
    assert.equal(await options.getByRole("button", { name: "Disconnect and forget" }).isVisible(), false);
    assert.equal(await options.locator("#ai-one-click").isChecked(), false);
  });
});

test("a remembered connection and one-click consent of a current route survive the worker restart", async (t) => {
  await seedThenRestart(t, "openrouter", async (options) => {
    assert.deepEqual(await storedAiRecords(options), {
      rememberedAiConnection: rememberedEntry("openrouter"),
      aiOneClick: { provider: "openrouter" },
    });
  });
});

test("AI sends exactly the previewed signals after consent and preserves the local verdict", async () => {
  await withFixture(async ({ gmail, context }) => {
    await gmail.locator(".a3s").evaluate((body) => {
      body.textContent = "Act within 24 hours. Please confirm your password. secret@example.test";
    });
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    const options = await openExtensionPage(context, gmail, "options.html");
    await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-state" }).catch(() => {}));
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await worker.evaluate(() => {
      chrome.permissions.contains = async () => true;
      globalThis.requests = [];
      globalThis.fetch = async (url, init) => {
        requests.push({
          url,
          body: JSON.parse(init.body),
          authenticated: init.headers.Authorization === "Bearer sk_or_fixture_123456",
        });
        return Response.json({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: '{"verdict":"uncertain","reason":"The local findings lack enough context."}',
              },
            },
          ],
        });
      };
    });
    const fake = "sk_or_fixture_123456";
    await options.evaluate(() => {
      chrome.permissions.request = async () => true;
    });
    // This test covers the metadata-only path, so the email-by-default option is turned off.
    await options.getByRole("checkbox", { name: "Include the email in AI reviews by default" }).uncheck();
    await options.getByLabel("OpenRouter API key").fill(fake);
    await options.getByRole("button", { name: "Connect OpenRouter" }).click();
    await options.getByText("Saved for this session", { exact: true }).waitFor();
    await gmail.bringToFront();
    await options.evaluate(() => chrome.action.openPopup());
    await options.waitForFunction(() => {
      const popup = chrome.extension.getViews({ type: "popup" })[0];
      const button = popup?.document.querySelector("#ai-open");
      return button && !button.hidden;
    });
    await options.evaluate(() => {
      const popup = chrome.extension.getViews({ type: "popup" })[0].document;
      popup.querySelector("#ai-open").click();
      popup.querySelector("#ai-cancel").click();
    });
    assert.equal(await worker.evaluate(() => requests.length), 0);
    await options.evaluate(() =>
      chrome.extension.getViews({ type: "popup" })[0].document.querySelector("#ai-open").click(),
    );
    const data = await options.evaluate(
      () => chrome.extension.getViews({ type: "popup" })[0].document.querySelector("#ai-payload").textContent,
    );
    assert.ok(!data.includes("secret@example.test"));
    assert.equal(await worker.evaluate(() => requests.length), 0);
    await options.evaluate(() =>
      chrome.extension.getViews({ type: "popup" })[0].document.querySelector("#ai-send").click(),
    );
    await options.waitForFunction(() =>
      chrome.extension
        .getViews({ type: "popup" })[0]
        ?.document.querySelector("#ai-opinion")
        ?.textContent.includes("Uncertain"),
    );
    const requests = await worker.evaluate(() => globalThis.requests);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].authenticated, true);
    assert.deepEqual(JSON.parse(requests[0].body.messages[1].content), JSON.parse(data));
    assert.ok(!JSON.stringify(requests).includes(fake));
    assert.equal(await gmail.getByText("28 / 100", { exact: true }).count(), 1);
    assert.deepEqual(await options.evaluate(() => chrome.storage.sync.get(null)), { mode: "manual" });

    const original = await options.evaluate(
      async () => (await chrome.storage.session.get("aiConnection")).aiConnection,
    );
    await options.evaluate(async (entry) => {
      entry.sealed.ciphertext[0] ^= 1;
      await chrome.storage.session.set({ aiConnection: entry });
    }, original);
    await options.evaluate(() => {
      const popup = chrome.extension.getViews({ type: "popup" })[0].document;
      popup.querySelector("#ai-open").click();
      popup.querySelector("#ai-send").click();
    });
    await options.waitForFunction(() =>
      chrome.extension
        .getViews({ type: "popup" })[0]
        ?.document.querySelector("#ai-feedback")
        .textContent.includes("The encrypted token could not be read"),
    );
    assert.equal(await worker.evaluate(() => requests.length), 1);
    await options.evaluate((entry) => chrome.storage.session.set({ aiConnection: entry }), original);

    await worker.evaluate(() => {
      globalThis.fetch = async () => {
        globalThis.lateRequestStarted = true;
        await new Promise((resolve) => {
          globalThis.releaseLateRequest = resolve;
        });
        return Response.json({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: '{"verdict":"suspicious","reason":"LATE_OPINION"}',
              },
            },
          ],
        });
      };
    });
    await options.evaluate(() => {
      const popup = chrome.extension.getViews({ type: "popup" })[0].document;
      popup.querySelector("#ai-open").click();
      popup.querySelector("#ai-send").click();
    });
    await options.waitForFunction(() =>
      chrome.extension
        .getViews({ type: "popup" })[0]
        ?.document.querySelector("#ai-feedback")
        .textContent.includes("Waiting"),
    );
    await worker.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const timeout = setTimeout(() => {
            clearInterval(poll);
            reject(new Error("Mock request did not start"));
          }, 5000);
          const poll = setInterval(() => {
            if (!globalThis.lateRequestStarted) return;
            clearTimeout(timeout);
            clearInterval(poll);
            resolve();
          }, 10);
        }),
    );
    await gmail.evaluate(() => {
      history.pushState({}, "", "/mail/u/0/#inbox/next");
    });
    await options.waitForFunction(
      () => chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector("#ai-panel").hidden,
    );
    await worker.evaluate(() => globalThis.releaseLateRequest?.());
    assert.equal(await gmail.getByText("Not checked", { exact: true }).count(), 1);
    assert.equal(await gmail.getByText("LATE_OPINION", { exact: true }).count(), 0);
  });
});
const originalSource = [
  "Received: from relay.shop.example by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
  "Authentication-Results: mx.google.com; spf=fail; dkim=pass; dmarc=fail header.from=shop.example",
  "From: help@shop.example",
  "Reply-To: desk@other.example",
  "",
  "Email body",
].join("\n");

test("one click loads the exact Gmail message source and reports progress in place", async () => {
  await withFixture(async ({ gmail, context, unexpected }) => {
    const mail = gmail.locator("article");
    let requests = 0;
    const { promise, resolve } = Promise.withResolvers();
    await context.route(
      (url) => url.pathname === "/mail/u/0/" && url.searchParams.get("view") === "om",
      async (route) => {
        requests++;
        assert.equal(new URL(route.request().url()).searchParams.get("permmsgid"), "msg-f:1234");
        await promise;
        await route.fulfill({ contentType: "text/html; charset=utf-8", body: "<pre>" + originalSource + "</pre>" });
      },
    );
    try {
      await mail.getByRole("button", { name: "Check headers", exact: true }).click();
      await mail.getByRole("status").filter({ hasText: "Checking headers…" }).waitFor();
      assert.equal(await mail.getByRole("button", { name: "Check headers", exact: true }).isEnabled(), false);
    } finally {
      resolve();
    }
    await mail.getByText("From Gmail", { exact: true }).waitFor();
    assert.equal(await mail.getByText("40 / 100", { exact: true }).count(), 1);
    assert.equal(requests, 1);
    assert.equal(context.pages().length, 1);
    assert.deepEqual(unexpected, []);
  });
});

test("one click uses Gmail’s original download when the Show original view is unavailable", async () => {
  await withFixture(async ({ gmail, context, unexpected }) => {
    await context.route(
      (url) => url.searchParams.get("view") === "om",
      (route) => route.fulfill({ status: 403 }),
    );
    await context.route(
      (url) => url.searchParams.get("view") === "att",
      (route) => {
        const url = new URL(route.request().url());
        const exactDownload =
          url.pathname === "/mail/u/0/" &&
          url.searchParams.get("permmsgid") === "msg-f:1234" &&
          url.searchParams.get("attid") === "0" &&
          url.searchParams.get("disp") === "comp" &&
          url.searchParams.get("safe") === "1" &&
          url.searchParams.has("zw");
        return exactDownload
          ? route.fulfill({ contentType: "message/rfc822", body: originalSource })
          : route.fulfill({ status: 403 });
      },
    );
    await gmail.getByRole("button", { name: "Check headers", exact: true }).click();
    const outcome = gmail
      .getByText("From Gmail", { exact: true })
      .or(gmail.getByRole("button", { name: "Import Gmail headers", exact: true }));
    await outcome.waitFor();
    assert.equal(await outcome.textContent(), "From Gmail");
    assert.equal(await gmail.getByText("40 / 100", { exact: true }).count(), 1);
    assert.deepEqual(unexpected, []);
  });
});

test("Gmail Show original uses the active page’s account context when it is required", async () => {
  const contextValue = "01234abcde";
  const bootstrap = `<script>var GLOBALS=[null,,"a,b",null,["x",2],null,null,null,null,"${contextValue}"];</script>`;
  await withFixture(async ({ gmail, context, unexpected }) => {
    await context.route(
      (url) => ["om", "att"].includes(url.searchParams.get("view")),
      (route) => {
        const url = new URL(route.request().url());
        if (
          url.searchParams.get("view") !== "om" ||
          url.searchParams.get("ik") !== contextValue ||
          url.pathname !== "/mail/u/0/" ||
          url.searchParams.get("permmsgid") !== "msg-f:1234"
        ) {
          return route.fulfill({ status: 403 });
        }
        return route.fulfill({ contentType: "text/html", body: "<pre>" + originalSource + "</pre>" });
      },
    );
    await gmail.getByRole("button", { name: "Check headers", exact: true }).click();
    const result = gmail
      .getByText("From Gmail", { exact: true })
      .or(gmail.getByRole("button", { name: "Import Gmail headers" }));
    await result.waitFor();
    assert.equal(await result.textContent(), "From Gmail");
    assert.deepEqual(unexpected, []);
  }, bootstrap + thread);
});

test("a stored choice to turn automatic headers off is kept; turned on, it persists and checks an opened message once", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      let reads = 0;
      await context.route(
        (url) => url.searchParams.get("view") === "om",
        (route) => {
          reads++;
          return route.fulfill({ contentType: "message/rfc822", body: originalSource });
        },
      );
      const options = await openExtensionPage(context, gmail, "options.html");
      const automatic = options.getByRole("radio", { name: "Automatic", exact: true });
      const headers = options.getByRole("checkbox", { name: "Check Gmail headers automatically" });
      await automatic.check();
      assert.equal(await headers.isChecked(), false);
      await gmail.getByText("Authentication was not checked.", { exact: true }).waitFor({ state: "attached" });
      assert.equal(reads, 0);
      await headers.check();
      await gmail.getByText("From Gmail", { exact: true }).waitFor();
      assert.equal(
        await gmail.getByRole("button", { name: "Headers retrieved", exact: true }).getAttribute("aria-disabled"),
        "true",
      );
      assert.equal(reads, 1);
      await gmail.locator(".a3s").evaluate((body) => {
        body.append(" Your account will be suspended. Act within 24 hours.");
      });
      await gmail.getByText("The message uses urgent or threatening language.", { exact: true }).waitFor();
      assert.equal(await gmail.getByText("From Gmail", { exact: true }).count(), 1);
      await options.reload();
      await options.waitForFunction(() => !document.querySelector("#preferences").disabled);
      assert.equal(await headers.isChecked(), true);
      const control = await openExtensionPage(context, gmail, "popup.html");
      await gmail.bringToFront();
      await control.evaluate(() => chrome.action.openPopup());
      await control.waitForFunction(
        () =>
          chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector(".gpc-auth-source")?.textContent ===
          "From Gmail",
      );
      assert.equal(
        await control.evaluate(() => {
          const button = chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector("#check-headers");
          return button?.textContent === "Headers retrieved" && button.disabled;
        }),
        true,
      );
      assert.equal(reads, 1);
    },
    thread,
    { settings: { autoHeaders: false } },
  );
});

test("an unreadable Gmail source leaves the score available and offers paste import in the banner", async () => {
  await withFixture(async ({ gmail, context }) => {
    await context.route(
      (url) => ["om", "att"].includes(url.searchParams.get("view")),
      (route) => route.fulfill({ contentType: "text/html", body: "<main>Source unavailable</main>" }),
    );
    await gmail.getByRole("button", { name: "Check headers", exact: true }).click();
    await gmail.getByText("Gmail didn’t provide readable headers. Try again or choose Import Gmail headers.").waitFor();
    assert.equal(await gmail.getByText("No strong warning signs", { exact: true }).count(), 1);
    const page = context.waitForEvent("page");
    await gmail.getByRole("button", { name: "Import Gmail headers", exact: true }).click();
    const imported = await page;
    await imported.getByLabel("Message source").waitFor();
  });
});

test("a delayed source from another account route cannot attach to a newly opened message", async () => {
  await withFixture(async ({ gmail, context }) => {
    const { promise, resolve } = Promise.withResolvers();
    const { promise: requested, resolve: markRequested } = Promise.withResolvers();
    await context.route(
      (url) => url.searchParams.get("view") === "om",
      async (route) => {
        markRequested();
        await promise;
        await route.fulfill({ contentType: "text/plain", body: originalSource }).catch(() => {});
      },
    );
    try {
      await gmail.getByRole("button", { name: "Check headers", exact: true }).click();
      await requested;
      await gmail.evaluate(() => {
        history.pushState({}, "", "/mail/u/1/#inbox/other");
      });
      await gmail.getByText("Not checked", { exact: true }).waitFor();
    } finally {
      resolve();
    }
    assert.equal(await gmail.getByText("From Gmail", { exact: true }).count(), 0);
    assert.equal(await gmail.getByText("Checking headers…", { exact: true }).count(), 0);
  });
});

test("checks identify individual messages in a thread and recover through the original download", async () => {
  await withFixture(async ({ gmail, context }) => {
    const requests = [];
    await gmail.evaluate(() => {
      const card = document.querySelector("article").cloneNode(true);
      card.querySelector(".gpc-banner")?.remove();
      card.querySelector("[data-message-id]").setAttribute("data-message-id", "#msg-f:5678");
      document.querySelector("main").append(card);
    });
    await context.route(
      (url) => ["om", "att"].includes(url.searchParams.get("view")),
      (route) => {
        const query = new URL(route.request().url()).searchParams;
        requests.push(query.get("permmsgid"));
        if (query.get("view") === "om") return route.fulfill({ status: 403 });
        return route.fulfill({ contentType: "message/rfc822", body: originalSource });
      },
    );
    const first = gmail.locator("article").nth(0);
    const second = gmail.locator("article").nth(1);
    await second.getByRole("button", { name: "Check headers", exact: true }).click();
    await second.getByText("From Gmail", { exact: true }).waitFor();
    assert.equal(await first.getByText("Not checked", { exact: true }).count(), 1);
    assert.deepEqual(requests, ["msg-f:5678", "msg-f:5678"]);
  });
});

test("the empty popup keeps Settings in its header and hides message actions", async () => {
  await withFixture(async ({ gmail, context }) => {
    await gmail.evaluate(() => {
      location.hash = "#inbox";
      document.querySelector("main").replaceChildren();
    });
    const control = await openExtensionPage(context, gmail, "options.html");
    await gmail.bringToFront();
    await control.evaluate(() => chrome.action.openPopup());
    await control.waitForFunction(() => {
      const popup = chrome.extension.getViews({ type: "popup" })[0];
      const doc = popup?.document;
      return (
        doc?.querySelector("header button")?.textContent === "Settings" &&
        doc.querySelector("#empty")?.textContent === "Open a Gmail message to see its check here." &&
        doc.querySelector("#header-controls")?.hidden
      );
    });
  });
});

test("a timed-out Gmail request restores the check button and keeps paste import reachable", async () => {
  await withFixture(async ({ gmail, context }) => {
    const { promise, resolve } = Promise.withResolvers();
    await context.route(
      (url) => url.searchParams.get("view") === "om",
      async (route) => {
        await promise;
        await route.abort().catch(() => {});
      },
    );
    try {
      const check = gmail.getByRole("button", { name: "Check headers", exact: true });
      await check.click();
      await gmail
        .getByText("Gmail took too long. Try again or import the headers manually.")
        .waitFor({ timeout: 11000 });
      assert.equal(await check.isEnabled(), true);
      assert.equal(await gmail.getByRole("button", { name: "Import Gmail headers", exact: true }).isVisible(), true);
    } finally {
      resolve();
    }
  });
});

test("the unpacked extension checks a Gmail message only when the user activates its button", async () => {
  await withFixture(async ({ gmail, unexpected }) => {
    const check = gmail.getByRole("button", { name: "Check this message", exact: true });
    await check.waitFor({ timeout: 5000 });
    assert.equal(await gmail.getByText("Not checked", { exact: true }).count(), 1);
    assert.equal(await gmail.getByText("No strong warning signs", { exact: true }).count(), 0);

    await check.focus();
    await gmail.keyboard.press("Enter");
    await gmail.getByText("No strong warning signs", { exact: true }).waitFor({ timeout: 5000 });
    assert.equal(await gmail.getByRole("button", { name: "Recheck", exact: true }).count(), 1);
    assert.equal(await gmail.getByText("No matching rules.", { exact: true }).count(), 1);
    assert.deepEqual(unexpected, []);
  });
});

test("Gmail navigation and changed links invalidate only the applicable manual scan", async () => {
  await withFixture(async ({ gmail }) => {
    await gmail.evaluate(() => {
      document.querySelector("main").insertAdjacentHTML(
        "beforeend",
        `
        <article class="adn ads" data-legacy-message-id="fixture-second">
          <header class="gE"><span class="gD" name="Jamie" email="jamie@shop.example">Jamie</span></header>
          <div class="a3s"><p>Another message with no links.</p></div>
        </article>`,
      );
    });
    const first = gmail.locator("article").nth(0);
    const second = gmail.locator("article").nth(1);
    const check = (card) => card.getByRole("button", { name: "Check this message", exact: true });
    await check(first).click();
    await first.getByText("No strong warning signs", { exact: true }).waitFor();
    await check(second).click();
    await second.getByText("No strong warning signs", { exact: true }).waitFor();

    await first.locator("a").evaluate((anchor) => {
      anchor.href = "https://different.example";
    });
    await first.getByText("Not checked", { exact: true }).waitFor({ timeout: 3000 });
    assert.equal(await second.getByText("No strong warning signs", { exact: true }).count(), 1);
    await check(first).click();
    await first.getByText("Suspicious", { exact: true }).waitFor();
    assert.equal(await first.getByRole("button", { name: "Recheck", exact: true }).count(), 1);

    await gmail.evaluate(() => {
      location.hash = "#inbox";
      document.querySelector("main").replaceChildren("Inbox");
    });
    await check(first).waitFor({ state: "detached" });
    assert.equal(await gmail.getByRole("button", { name: "Check this message", exact: true }).count(), 0);
  });
});

test("the toolbar popup reports the active Gmail tab and lets users select a checked message", async () => {
  await withFixture(async ({ gmail, context }) => {
    const message = gmail.locator("article").first();
    await message.locator("a").evaluate((anchor) => {
      anchor.href = "https://different.example";
    });
    await message.getByRole("button", { name: "Check this message", exact: true }).click();
    await message.getByText("Suspicious", { exact: true }).waitFor();
    await gmail.evaluate(() => {
      const second = document.createElement("article");
      second.className = "adn ads";
      second.setAttribute("data-message-id", "second");
      second.innerHTML =
        '<header class="gE"><span class="gD" email="jamie@shop.example">Jamie</span></header><div class="a3s">Second message</div>';
      document.querySelector("main").append(second);
    });
    await gmail.locator("article").nth(1).getByRole("button", { name: "Check this message", exact: true }).click();
    const control = await openExtensionPage(context, gmail, "popup.html");
    await gmail.bringToFront();
    await control.evaluate(() => chrome.action.openPopup());
    await control.waitForFunction(
      () => {
        const [popup] = chrome.extension.getViews({ type: "popup" });
        return popup?.document.querySelector(".gpc-label")?.textContent === "No strong warning signs";
      },
      null,
      { timeout: 5000 },
    );
    const result = await control.evaluate(() => {
      const [popup] = chrome.extension.getViews({ type: "popup" });
      const picker = popup.document.querySelector("#message");
      if (picker.closest("[hidden]")) throw new Error("The thread picker must be visible for two messages");
      picker.selectedIndex = 0;
      picker.dispatchEvent(new popup.Event("change"));
      const report = popup.document.querySelector("#result");
      return {
        label: report.querySelector(".gpc-label").textContent,
        reason: report.querySelector(".gpc-link-comparison")?.textContent,
        links: report.querySelectorAll("a").length,
      };
    });
    assert.deepEqual(result, {
      label: "Suspicious",
      reason: "Link text shop.example · Destination different.example",
      links: 0,
    });

    const otherTab = await context.newPage();
    await otherTab.goto(conversation);
    await otherTab.getByText("Not checked", { exact: true }).waitFor();
    await otherTab.bringToFront();
    await control.evaluate(() => chrome.action.openPopup());
    await control.waitForFunction(() => {
      const [popup] = chrome.extension.getViews({ type: "popup" });
      return popup?.document.querySelector(".gpc-label")?.textContent === "Not checked";
    });
  });
});

test("saving a sensitivity preference updates an existing scan and persists through reload", async () => {
  await withFixture(async ({ gmail, context }) => {
    await gmail.locator(".gD").evaluate((sender) => {
      sender.setAttribute("name", "PayPal Support");
    });
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await gmail.getByText("No strong warning signs", { exact: true }).waitFor({ timeout: 5000 });
    assert.equal(await gmail.getByText("24 / 100", { exact: true }).count(), 1);

    const options = await openExtensionPage(context, gmail, "options.html");
    await options.getByLabel("Sensitivity").selectOption("high");
    await options.getByText("Settings saved.", { exact: true }).waitFor({ timeout: 5000 });
    await gmail.getByText("Suspicious", { exact: true }).waitFor({ timeout: 5000 });
    assert.equal(await gmail.getByText("24 / 100", { exact: true }).count(), 1);

    await options.reload();
    const sensitivity = options.getByLabel("Sensitivity");
    await sensitivity.locator('option[value="high"]:checked').waitFor({ state: "attached", timeout: 5000 });
    assert.deepEqual(await options.evaluate(() => chrome.storage.sync.get(null)), {
      sensitivity: "high",
      mode: "manual",
    });
  });
});

test("alternate Gmail markup scans its own sender and links and skips collapsed messages", async () => {
  await withFixture(async ({ gmail }) => {
    await gmail.evaluate(() => {
      document.querySelector("main").innerHTML = [
        '<article class="kv"><div class="adf ads"><span>Collapsed sender</span></div></article>',
        '<article class="h7" data-message-id="alternate">',
        '<table><tbody><tr><td class="gF"><span name="PayPal Support" email="desk@other.example">PayPal Support</span></td></tr></tbody></table>',
        '<div class="adP"><a href="https://different.example">shop.example</a></div>',
        "</article>",
      ].join("");
    });
    const check = gmail.getByRole("button", { name: "Check this message", exact: true });
    await check.click();
    await gmail.getByText("49 / 100", { exact: true }).waitFor();
    assert.equal(await gmail.getByRole("button", { name: "Recheck", exact: true }).count(), 1);
    assert.equal(
      await gmail.getByText("Link text shop.example · Destination different.example", { exact: true }).count(),
      1,
    );
  });
});

test("unavailable sender and body evidence never produces a safe verdict", async () => {
  await withFixture(async ({ gmail, unexpected }) => {
    await gmail.evaluate(() => {
      document.querySelector("main").innerHTML =
        '<article class="h7"><div class="gE">Gmail message header</div></article>';
    });
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await gmail.getByText("Unable to check", { exact: true }).waitFor();
    assert.equal(await gmail.getByText("Sender address unavailable.", { exact: true }).count(), 1);
    assert.equal(await gmail.getByText("Message links unavailable.", { exact: true }).count(), 1);
    assert.equal(await gmail.getByText("No strong warning signs", { exact: true }).count(), 0);
    assert.deepEqual(unexpected, []);
  });
});

// About the local check alone: the automatic header check is off, so no request leaves the page.
test("Automatic mode checks expanded messages and Manual mode waits after a message changes", async () => {
  await withFixture(
    async ({ gmail, context, unexpected }) => {
      const options = await openExtensionPage(context, gmail, "options.html");
      await options.getByRole("radio", { name: "Automatic", exact: true }).check();
      await options.getByText("Settings saved.", { exact: true }).waitFor();
      await assertSilent(gmail.locator(".gpc-banner"));
      await gmail.evaluate(() => {
        document
          .querySelector("main")
          .insertAdjacentHTML(
            "beforeend",
            [
              '<article class="h7" data-message-id="fixture-automatic">',
              '<header class="gE"><span class="gD" name="Jamie" email="jamie@shop.example">Jamie</span></header>',
              '<div class="a3s">Act within 24 hours. Please confirm your password.</div>',
              '<div class="hq"><span class="aV3">report.docm</span></div>',
              "</article>",
            ].join(""),
          );
      });
      const newMail = gmail.locator("article").nth(1);
      await newMail.getByText("53 / 100", { exact: true }).waitFor();
      assert.equal(
        await newMail
          .locator(".gpc-finding")
          .getByText('Attachment "report.docm" uses a macro-enabled Office format.')
          .count(),
        1,
      );

      await options.getByRole("radio", { name: "Manual", exact: true }).check();
      await options.getByText("Settings saved.", { exact: true }).waitFor();
      await newMail.locator(".a3s").evaluate((body) => {
        body.textContent = "Hi Jamie, here is the report.";
      });
      await newMail.getByText("Not checked", { exact: true }).waitFor();
      await newMail.getByRole("button", { name: "Check this message" }).click();
      await newMail.getByText("25 / 100", { exact: true }).waitFor();
      assert.deepEqual(unexpected, []);
    },
    thread,
    { settings: { autoHeaders: false } },
  );
});

// Paste import is offered after the header check fails, so fail it first.
async function failHeaderCheck(gmail, context) {
  await context.route(
    (url) => ["om", "att"].includes(url.searchParams.get("view")),
    (route) => route.fulfill({ status: 403 }),
  );
  const banner = gmail.locator(".gpc-banner").first();
  const offer = banner.getByRole("button", { name: "Import Gmail headers", exact: true });
  if (await offer.isVisible()) return;
  await banner.getByRole("button", { name: "Check headers", exact: true }).click();
  await offer.waitFor({ timeout: 12000 });
}

async function openHeaderImport(control, gmail, context) {
  await gmail.bringToFront();
  await failHeaderCheck(gmail, context);
  await control.evaluate(() => chrome.action.openPopup());
  await control.waitForFunction(() => {
    const button = chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector("#import-headers");
    return button && !button.hidden && !button.disabled;
  });
  const newTab = context.waitForEvent("page");
  await control.evaluate(() => {
    chrome.extension.getViews({ type: "popup" })[0].document.querySelector("#import-headers").click();
  });
  const page = await newTab;
  await page.waitForURL(/\/headers\.html#/u);
  return page;
}

test("header import previews locally, rejects the wrong sender and locks the source to the checked message", async () => {
  await withFixture(async ({ gmail, context, unexpected }) => {
    const message = gmail.locator("article");
    await message.evaluate((card) => card.setAttribute("data-rfc-message-id", "<local-fixture@shop.example>"));
    await message.getByRole("button", { name: "Check this message" }).click();
    const control = await openExtensionPage(context, gmail, "options.html");
    const headerPage = await openHeaderImport(control, gmail, context);
    const paste = headerPage.getByLabel("Message source");
    const source = [
      "Received: from relay.shop.example by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
      "Authentication-Results: mx.google.com; spf=fail; dkim=pass; dmarc=fail header.from=shop.example",
      "From: Example Support <help@shop.example>",
      "Reply-To: desk@other.example",
      "Message-ID: <local-fixture@shop.example>",
      "",
      "Body fixture stays local.",
    ].join("\n");
    const inspect = headerPage.getByRole("button", { name: "Review headers" });
    await paste.fill(source.replace("help@shop.example", "wrong@shop.example"));
    await inspect.click();
    // The mismatch sits under the field, in the warning colour, and names both senders and what to do.
    const problem = headerPage.locator("form #source-error");
    await problem
      .getByText(
        "This source is from wrong@shop.example, but the selected message is from help@shop.example. " +
          "Copy the source of the selected message (More, then Show original) and paste it again.",
        { exact: true },
      )
      .waitFor();
    assert.equal(await headerPage.locator("#import-notice").isHidden(), true);
    await paste.fill(source);
    await inspect.click();
    await headerPage.getByRole("button", { name: "Import headers", exact: true }).click();
    await headerPage
      .getByText("Headers imported. Return to Gmail to see the updated check.", { exact: true })
      .waitFor();
    await message.getByText("40 / 100", { exact: true }).waitFor();
    assert.equal(await paste.inputValue(), "");
    assert.equal(await message.getByText("Gmail reported that DMARC failed.", { exact: true }).count(), 1);

    const repeated = await openHeaderImport(control, gmail, context);
    await repeated.getByLabel("Message source").fill(source);
    await repeated.getByRole("button", { name: "Review headers" }).click();
    await repeated.getByRole("button", { name: "Import headers", exact: true }).click();
    await repeated.getByText("Headers imported. Return to Gmail to see the updated check.").waitFor();
    assert.equal(await message.getByText("40 / 100", { exact: true }).count(), 1);

    const pending = await openHeaderImport(control, gmail, context);
    await pending.getByLabel("Message source").fill(source);
    await pending.getByRole("button", { name: "Review headers" }).click();
    await gmail.evaluate(() => {
      location.hash = "#inbox/another-message";
    });
    await pending.getByRole("button", { name: "Import headers", exact: true }).click();
    await pending
      .getByText("The selected message changed. Open a new import from its check.", { exact: true })
      .waitFor();
    assert.deepEqual(unexpected, []);
    const stored = await control.evaluate(() => chrome.storage.sync.get(null));
    assert.deepEqual(stored, { mode: "manual" });
  });
});

test("weak header matches require explicit confirmation and stay informational", async () => {
  await withFixture(async ({ gmail, context }) => {
    await gmail.getByRole("button", { name: "Check this message" }).click();
    const control = await openExtensionPage(context, gmail, "options.html");
    const source = [
      "Received: from relay.shop.example by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
      "Authentication-Results: mx.google.com; spf=fail; dkim=pass; dmarc=fail header.from=shop.example",
      "From: Example Support <help@shop.example>",
      "Date: Sun, 22 Nov 2026 06:00:00 +0000",
      "Message-ID: <local-fixture@shop.example>",
    ].join("\n");
    const headerPage = await openHeaderImport(control, gmail, context);
    const paste = headerPage.getByLabel("Message source");
    const inspect = headerPage.getByRole("button", { name: "Review headers" });
    await paste.fill("Subject: " + "x".repeat(66000));
    await inspect.click();
    await headerPage.getByText("The header block is too large. The limit is 64 KB.", { exact: true }).waitFor();
    assert.equal((await paste.inputValue()).length, 66009);
    assert.equal(await paste.evaluate((field) => field === document.activeElement), true);
    await paste.fill(source);
    await inspect.click();
    await headerPage.getByText("Only the sender matched. These reports are informational.").waitFor();
    const apply = headerPage.getByRole("button", { name: "Import headers", exact: true });
    assert.equal(await apply.isEnabled(), false);
    assert.equal(await headerPage.locator("#apply-reason").textContent(), "Tick the box above to import.");
    assert.equal(
      await headerPage
        .getByRole("checkbox", { name: "Import anyway, for information only. The score will not change." })
        .count(),
      1,
    );
    await headerPage.getByRole("checkbox").check();
    assert.equal(await headerPage.locator("#apply-reason").textContent(), "");
    assert.equal(await apply.isEnabled(), true);
    await headerPage.getByRole("button", { name: "Cancel import" }).click();
    assert.equal(await gmail.getByText("User-imported", { exact: true }).count(), 0);

    const confirmed = await openHeaderImport(control, gmail, context);
    await confirmed.getByLabel("Message source").fill(source);
    await confirmed.getByRole("button", { name: "Review headers" }).click();
    await confirmed.getByRole("checkbox").check();
    await confirmed.getByRole("button", { name: "Import headers", exact: true }).click();
    const returnButton = confirmed.getByRole("button", { name: "Return to Gmail", exact: true });
    await returnButton.waitFor();
    assert.equal(await returnButton.evaluate((button) => button === document.activeElement), true);
    await returnButton.click();
    await gmail.getByText("User-imported", { exact: true }).waitFor();
    assert.equal(await gmail.getByText("Imported headers are informational.", { exact: true }).count(), 1);

    // S4: a weak match committed without the confirmation (the page never sends it) gets a reply that lets the page
    // leave "Importing headers…", not silence.
    const unconfirmed = await openHeaderImport(control, gmail, context);
    const replies = await unconfirmed.evaluate(async (pasted) => {
      const [, tabId, messageId] = /^#(\d+)\/(.+)$/u.exec(location.hash);
      const port = chrome.tabs.connect(Number(tabId), {
        name: "gmail-phishing-check:headers:" + messageId,
        frameId: 0,
      });
      const received = [];
      const next = (type) =>
        new Promise((resolve) => {
          const timer = setTimeout(() => resolve(null), 2000);
          port.onMessage.addListener(function listen(message) {
            if (type && message.type !== type) return;
            port.onMessage.removeListener(listen);
            clearTimeout(timer);
            resolve(message);
          });
        });
      received.push(await next("ready"));
      port.postMessage({ type: "inspect", source: pasted });
      received.push(await next("preview"));
      const reply = next(null);
      port.postMessage({ type: "commit", confirmWeak: false });
      received.push(await reply);
      port.disconnect();
      return received.map((message) => message && { type: message.type, terminal: message.terminal });
    }, source);
    assert.deepEqual(replies, [
      { type: "ready", terminal: undefined },
      { type: "preview", terminal: undefined },
      { type: "error", terminal: false },
    ]);
  });
});

// Cancel clicked in the same task as Import reaches the page before Gmail's `done`, which Gmail sends after applying
// the commit. The page must show the import Gmail applied, never "Import canceled".
test("Cancel clicked while importing yields to an import that Gmail applied", async () => {
  await withFixture(async ({ gmail, context, unexpected }) => {
    const message = gmail.locator("article");
    await message.evaluate((card) => card.setAttribute("data-rfc-message-id", "<local-fixture@shop.example>"));
    await message.getByRole("button", { name: "Check this message" }).click();
    const control = await openExtensionPage(context, gmail, "options.html");
    const headerPage = await openHeaderImport(control, gmail, context);
    await headerPage
      .getByLabel("Message source")
      .fill(
        [
          "Received: from relay.shop.example by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
          "Authentication-Results: mx.google.com; spf=fail; dkim=pass; dmarc=fail header.from=shop.example",
          "From: Example Support <help@shop.example>",
          "Reply-To: desk@other.example",
          "Message-ID: <local-fixture@shop.example>",
        ].join("\n"),
      );
    await headerPage.getByRole("button", { name: "Review headers" }).click();
    await headerPage.getByRole("button", { name: "Import headers", exact: true }).waitFor();
    const during = await headerPage.evaluate(() => {
      document.getElementById("apply").click();
      document.getElementById("cancel").click();
      return document.getElementById("import-status").textContent;
    });
    assert.equal(during, "Importing headers…");
    await message.getByText("40 / 100", { exact: true }).waitFor();
    const status = headerPage.locator("#import-status");
    await headerPage
      .getByText("Headers imported. Return to Gmail to see the updated check.", { exact: true })
      .waitFor({ timeout: 5000 })
      .catch(() => {});
    assert.equal(await status.textContent(), "Headers imported. Return to Gmail to see the updated check.");
    assert.deepEqual(unexpected, []);
  });
});

test("trusted settings reject invalid entries and preserve visible findings for an exact match", async () => {
  await withFixture(async ({ gmail, context }) => {
    await gmail.locator(".a3s").evaluate((body) => {
      body.textContent = "Dear customer, here's the report.";
    });
    await gmail.getByRole("button", { name: "Check this message" }).click();
    await gmail.getByText("3 / 100", { exact: true }).waitFor();
    const options = await openExtensionPage(context, gmail, "options.html");
    const trust = options.getByLabel("Trusted senders and domains");
    const save = options.getByRole("button", { name: "Save trusted senders" });
    await trust.fill("shop.example\n*.other.example");
    await save.click();
    await options.getByText("Enter a valid address or domain on line 2.", { exact: true }).waitFor();
    await trust.fill("SHOP.EXAMPLE\nshop.example");
    await save.click();
    await options.getByText("Settings saved.", { exact: true }).waitFor();
    await gmail.getByText("Trusted sender match (−3 points).", { exact: true }).waitFor();
    // The discount takes the score to 0, and a score of 0 is not shown.
    assert.equal(
      await gmail
        .locator(".gpc-banner")
        .getByText(/\d+ \/ 100/u)
        .count(),
      0,
    );
    assert.equal(await gmail.getByText("The message opens with a generic greeting.", { exact: true }).count(), 1);
    await options.reload();
    await options.waitForFunction(() => !document.querySelector("#preferences").disabled);
    assert.equal(await trust.inputValue(), "shop.example");
  });
});

test("legacy trusted addresses migrate to encrypted local storage and remain usable", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    const address = "help@shop.example";
    await options.evaluate((entry) => chrome.storage.sync.set({ allowlist: [entry] }), address);
    await options.reload();
    await options.waitForFunction(() => !document.querySelector("#preferences").disabled);
    assert.equal(await options.getByLabel("Trusted senders and domains").inputValue(), address);
    const stored = await options.evaluate(async () => ({
      sync: await chrome.storage.sync.get(null),
      local: await chrome.storage.local.get(null),
    }));
    assert.equal(stored.sync.allowlist, undefined);
    assert.equal(stored.local.trustedSenders.iv.length, 12);
    assert.ok(!JSON.stringify(stored).includes(address));
    assert.equal(await gmail.evaluate(() => typeof globalThis.chrome?.storage), "undefined");
    await gmail.locator(".a3s").evaluate((body) => {
      body.textContent = "Dear customer, here is the digest.";
    });
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    // The greeting's 3 points are discounted to 0, and a score of 0 is not shown.
    await gmail.getByText("Trusted sender match (−3 points).", { exact: true }).waitFor();
    assert.equal(
      await gmail
        .locator(".gpc-banner")
        .getByText(/\d+ \/ 100/u)
        .count(),
      0,
    );
    assert.equal(await gmail.getByText("Trusted sender match: " + address, { exact: false }).count(), 0);
  });
});

test("a long attachment name is capped and keeps its extension", async () => {
  const page = thread.replace(
    "</article>",
    `<div class="hq"><span class="aV3">${"a".repeat(400)}.exe</span></div></article>`,
  );
  await withFixture(async ({ gmail }) => {
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    const detail = gmail.locator(".gpc-detail", { hasText: "has a risky file extension." });
    await detail.waitFor({ state: "attached" });
    assert.equal(await detail.textContent(), `Attachment "${"a".repeat(251)}.exe" has a risky file extension.`);
  }, page);
});

// Address routes: connection storage, per-origin permissions and one-click consent in the worker. Chrome cannot grant
// an optional site in a headless run (the prompt needs a person), so most cases give the worker a stand-in for
// `chrome.permissions` and send the messages Settings sends. One case uses the real thing (see withdrawable access).
const LOCAL_ADDRESS = "http://127.0.0.1:11434/v1";
const LOCAL_ORIGIN = "http://127.0.0.1:11434";
const localEntry = { id: "local-1", revision: "local-1", provider: "local", model: "llama3", address: LOCAL_ADDRESS };
const SERVER_KEY = "fixture-server-key-0123456789";
const POLL_MS = 100;
const POLL_LIMIT = 100;

async function pollUntil(read, isDone) {
  let value;
  for (let attempt = 0; attempt < POLL_LIMIT; attempt++) {
    value = await read();
    if (isDone(value)) return value;
    await wait(POLL_MS);
  }
  return value;
}

// The worker answers a granted site and records each removal, so a test can read what Chrome would have been asked.
async function stubPermissions(context, { granted = true, all = [] } = {}) {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  await worker.evaluate(
    ({ isGranted, held }) => {
      globalThis.removedPermissions = [];
      chrome.permissions.contains = async () => isGranted;
      chrome.permissions.getAll = async () => ({ origins: held, permissions: ["storage"] });
      chrome.permissions.remove = async (permission) => {
        globalThis.removedPermissions.push(permission);
        return true;
      };
    },
    { isGranted: granted, held: all },
  );
  return worker;
}

const removedPermissions = (worker) => worker.evaluate(() => globalThis.removedPermissions);
const connectOwn = (page, request) =>
  page.evaluate(
    (message) => chrome.runtime.sendMessage({ type: "ai-connect", providerId: "own", modelId: "m", ...message }),
    request,
  );
const readAiStorage = (page) =>
  page.evaluate(async () => ({
    session: (await chrome.storage.session.get("aiConnection")).aiConnection,
    local: await chrome.storage.local.get(["rememberedAiConnection", "aiOneClick"]),
  }));

test("Chrome accepts the permission pattern of an IPv6 loopback host", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    for (const origin of ["http://[::1]/*", "http://[::ffff:7f00:1]/*", "http://127.0.0.1/*"]) {
      const outcome = await options.evaluate(async (pattern) => {
        try {
          return { granted: await chrome.permissions.contains({ origins: [pattern] }) };
        } catch (error) {
          return { error: error.message };
        }
      }, origin);
      assert.deepEqual(outcome, { granted: false }, origin);
    }
  });
});

test("disconnecting removes the permission of the saved local address and the stored records", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    const worker = await stubPermissions(context);
    await options.evaluate(
      (entry) =>
        chrome.storage.local.set({
          rememberedAiConnection: entry,
          aiOneClick: { provider: "local", origin: "http://127.0.0.1:11434" },
        }),
      localEntry,
    );
    assert.equal(await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-disconnect" })), true);
    assert.deepEqual(await removedPermissions(worker), [{ origins: ["http://127.0.0.1/*"] }]);
    assert.deepEqual(await readAiStorage(options), { session: undefined, local: {} });
  });
});

test("disconnecting an unreadable entry removes every granted address origin but no cloud host or required site", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    const worker = await stubPermissions(context, {
      all: ["https://mail.google.com/*", "https://a.example/*", "http://127.0.0.1/*"],
    });
    await options.evaluate(() => chrome.storage.local.set({ rememberedAiConnection: { id: 7 } }));
    assert.equal(await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-disconnect" })), true);
    const removed = (await removedPermissions(worker)).map(({ origins }) => origins[0]).sort();
    assert.deepEqual(removed, [
      "http://127.0.0.1/*",
      "https://a.example/*",
      "https://api.anthropic.com/*",
      "https://api.openai.com/*",
      "https://openrouter.ai/*",
    ]);
  });
});

// A copy of the extension that holds the local site by default, which Chrome lets the user withdraw. That is the only
// way a headless run can lose a site's access the way a person does on the extensions page.
async function withdrawableAccessCopy(t) {
  const root = await mkdtemp(join(tmpdir(), "gpc-withdraw-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const copy = join(root, "extension");
  await cp(extension, copy, { recursive: true });
  const manifestPath = join(copy, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  await writeFile(manifestPath, JSON.stringify({ ...manifest, host_permissions: ["http://127.0.0.1/*"] }));
  return copy;
}

test("removing the local origin's permission in Chrome forgets the local connection and one-click consent", async (t) => {
  const extensionPath = await withdrawableAccessCopy(t);
  await withFixture(
    async ({ gmail, context }) => {
      const options = await openExtensionPage(context, gmail, "options.html");
      await options.evaluate(
        (entry) =>
          chrome.storage.local.set({
            rememberedAiConnection: entry,
            aiOneClick: { provider: "local", origin: "http://127.0.0.1:11434" },
          }),
        localEntry,
      );
      const before = await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-state" }));
      assert.equal(before.provider, "local");
      assert.equal(before.connectionId, "local-1");
      assert.equal(before.oneClick, true);
      const extensionId = new URL(options.url()).host;
      const extensions = await context.newPage();
      await extensions.goto("chrome://extensions/");
      await extensions.evaluate(
        (id) => chrome.developerPrivate.updateExtensionConfiguration({ extensionId: id, hostAccess: "ON_CLICK" }),
        extensionId,
      );
      const after = await pollUntil(
        () => readAiStorage(options),
        ({ local }) => Object.keys(local).length === 0,
      );
      assert.deepEqual(after, { session: undefined, local: {} });
    },
    thread,
    { extensionPath },
  );
});

test("a stored own-server entry with a plain-http name is forgotten when the worker starts", async (t) => {
  const profile = await mkdtemp(join(tmpdir(), "gpc-address-"));
  t.after(() => rm(profile, { recursive: true, force: true }));
  const staleOwn = { id: "own-1", revision: "own-1", provider: "own", model: "m", address: "http://gpu.local/v1" };
  await withFixture(
    async ({ gmail, context }) => {
      const options = await openExtensionPage(context, gmail, "options.html");
      await options.evaluate(
        (entry) =>
          chrome.storage.local.set({
            rememberedAiConnection: entry,
            aiOneClick: { provider: "own", origin: "http://gpu.local" },
          }),
        staleOwn,
      );
    },
    thread,
    { profile },
  );
  await withFixture(
    async ({ gmail, context }) => {
      const options = await openExtensionPage(context, gmail, "options.html");
      // The entry fails the address rules, and so does the consent recorded for the same origin.
      assert.deepEqual(await storedAiRecords(options), {});
    },
    thread,
    { profile },
  );
});

test("a saved local address with consent for it survives the worker restart", async (t) => {
  const profile = await mkdtemp(join(tmpdir(), "gpc-address-"));
  t.after(() => rm(profile, { recursive: true, force: true }));
  const consent = { provider: "local", origin: LOCAL_ORIGIN };
  await withFixture(
    async ({ gmail, context }) => {
      const options = await openExtensionPage(context, gmail, "options.html");
      await options.evaluate((records) => chrome.storage.local.set(records), {
        rememberedAiConnection: localEntry,
        aiOneClick: consent,
      });
    },
    thread,
    { profile },
  );
  await withFixture(
    async ({ gmail, context }) => {
      const options = await openExtensionPage(context, gmail, "options.html");
      assert.deepEqual(await storedAiRecords(options), { rememberedAiConnection: localEntry, aiOneClick: consent });
    },
    thread,
    { profile },
  );
});

test("changing the own-server address removes the old site, one-click consent and the key", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    const worker = await stubPermissions(context);
    const first = { token: SERVER_KEY, remember: true, address: "https://a.example/v1" };
    assert.equal(await connectOwn(options, first), true);
    const saved = (await readAiStorage(options)).local.rememberedAiConnection;
    assert.equal(saved.address, "https://a.example/v1");
    assert.ok(saved.sealed, "the typed key is sealed");
    assert.ok(!JSON.stringify(saved).includes(SERVER_KEY));
    await options.evaluate((consent) => chrome.storage.local.set({ aiOneClick: consent }), {
      provider: "own",
      origin: "https://a.example",
    });

    // The same origin with an empty key field keeps the key under the same entry.
    assert.equal(await connectOwn(options, { ...first, token: "", modelId: "m2" }), true);
    const kept = (await readAiStorage(options)).local;
    assert.deepEqual(kept.rememberedAiConnection.sealed, saved.sealed);
    assert.equal(kept.rememberedAiConnection.id, saved.id);
    assert.notEqual(kept.rememberedAiConnection.revision, saved.revision);
    assert.deepEqual(kept.aiOneClick, { provider: "own", origin: "https://a.example" });
    assert.deepEqual(await removedPermissions(worker), []);

    // Another origin with an empty key field: no key, no consent, and the old site is released.
    assert.equal(await connectOwn(options, { ...first, token: "", address: "https://b.example/v1" }), true);
    const changed = await readAiStorage(options);
    assert.equal(changed.local.rememberedAiConnection.address, "https://b.example/v1");
    assert.equal("sealed" in changed.local.rememberedAiConnection, false);
    assert.equal(changed.session, undefined);
    assert.equal(changed.local.aiOneClick, undefined);
    assert.deepEqual(await removedPermissions(worker), [{ origins: ["https://a.example/*"] }]);
  });
});

test("an address that shares the old site's permission does not release it", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    const worker = await stubPermissions(context);
    assert.equal(await connectOwn(options, { remember: false, address: "https://a.example:8443/v1" }), true);
    assert.equal(await connectOwn(options, { remember: false, address: "https://a.example:9443/v1" }), true);
    assert.deepEqual(await removedPermissions(worker), []);
  });
});

test("a key is refused over plain http and an invalid address is refused by the worker", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await stubPermissions(context);
    assert.equal(
      await connectOwn(options, { token: SERVER_KEY, remember: true, address: "http://192.168.1.5/v1" }),
      false,
    );
    assert.equal(await connectOwn(options, { remember: true, address: "http://8.8.8.8/v1" }), false);
    assert.deepEqual(await readAiStorage(options), { session: undefined, local: {} });
  });
});

test("a connection made while another site was held and unreadable releases every other granted address origin", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    const worker = await stubPermissions(context, {
      all: ["https://mail.google.com/*", "https://old.example/*", "https://a.example/*"],
    });
    await options.evaluate(() => chrome.storage.local.set({ rememberedAiConnection: { id: 7 } }));
    assert.equal(await connectOwn(options, { remember: true, address: "https://a.example/v1" }), true);
    assert.deepEqual(await removedPermissions(worker), [{ origins: ["https://old.example/*"] }]);
  });
});

// Settings' check of a saved server: the model list comes back, and the verified mark follows the answer.
test("checking a saved local server sets the verified mark when it answers and clears it when it rejects the key", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    const worker = await stubPermissions(context);
    await worker.evaluate(() => {
      globalThis.nextReply = () => Response.json({ data: [{ id: "llama3" }] });
      globalThis.fetch = async () => globalThis.nextReply();
    });
    await options.evaluate((entry) => chrome.storage.local.set({ rememberedAiConnection: entry }), localEntry);
    const markOf = () =>
      options.evaluate(async () => (await chrome.storage.session.get("verifiedAiConnection")).verifiedAiConnection);
    const check = (type) => options.evaluate((message) => chrome.runtime.sendMessage({ type: message }), type);

    assert.deepEqual(await check("ai-check-server"), {
      result: "connected",
      models: ["llama3"],
      connectionId: "local-1",
    });
    assert.equal(await markOf(), "local-1");
    await worker.evaluate(() => chrome.storage.session.remove("verifiedAiConnection"));
    await worker.evaluate(() => (globalThis.nextReply = () => Response.json({ data: [] })));
    assert.equal((await check("ai-check-credential")).result, "no-models");
    assert.equal(await markOf(), "local-1");
    await worker.evaluate(() => (globalThis.nextReply = () => new Response("", { status: 401 })));
    assert.equal((await check("ai-check-credential")).result, "rejected");
    assert.equal(await markOf(), undefined);
  });
});

test("only Settings can connect an address route or check its server", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await stubPermissions(context);
    await options.evaluate((entry) => chrome.storage.local.set({ rememberedAiConnection: entry }), localEntry);
    const popup = await openExtensionPage(context, gmail, "popup.html");
    const send = (message) =>
      popup.evaluate(
        (payload) =>
          chrome.runtime.sendMessage(payload).then(
            (reply) => reply ?? null,
            () => null,
          ),
        message,
      );
    assert.equal(await send({ type: "ai-check-server" }), null);
    assert.equal(
      await send({
        type: "ai-connect",
        providerId: "own",
        modelId: "m",
        token: "",
        remember: true,
        address: "https://a.example/v1",
      }),
      null,
    );
    assert.equal((await readAiStorage(options)).local.rememberedAiConnection.provider, "local");
  });
});

test("a review that cannot reach an own server shows Gmail no address and no host", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    const worker = await stubPermissions(context);
    const keepAwake = setInterval(() => worker.evaluate(() => chrome.runtime.getPlatformInfo()).catch(() => {}), 2000);
    context.once("close", () => clearInterval(keepAwake));
    await worker.evaluate(() => {
      globalThis.fetch = async () => {
        throw new TypeError("Failed to fetch");
      };
    });
    const entry = {
      id: "own-9",
      revision: "own-9",
      provider: "own",
      model: "m",
      address: "https://llm.example.test:8443/v1",
    };
    await options.evaluate((record) => chrome.storage.local.set({ rememberedAiConnection: record }), entry);
    await gmail.bringToFront();
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await gmail.getByRole("button", { name: "Review with AI", exact: true }).click();
    const review = gmail.getByRole("region", { name: "AI second opinion" });
    await review.getByRole("button", { name: /^Send .*AI review/u }).click();
    const message = review.getByText(/Couldn.t reach your own server\./u);
    await message.waitFor();
    const panel = await review.innerText();
    assert.ok(!panel.includes("llm.example.test"), panel);
    assert.ok(!panel.includes("8443"), panel);
    assert.ok(!(await gmail.content()).includes("llm.example.test"));
  });
});
