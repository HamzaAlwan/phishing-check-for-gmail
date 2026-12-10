import assert from "node:assert/strict";
import test from "node:test";
import { openExtensionPage, withFixture } from "./harness.js";
import { connectProvider, fakeProviderSettings } from "./ai-helpers.js";

const ready = (page) => page.waitForFunction(() => !document.querySelector("#preferences").disabled);
const send = (page, message) => page.evaluate((m) => chrome.runtime.sendMessage(m), message);

test("changing sensitivity saves without a button and rescans", async () => {
  await withFixture(async ({ gmail, context }) => {
    await gmail.locator(".gD").evaluate((sender) => {
      sender.setAttribute("name", "PayPal Support");
    });
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await gmail.getByText("Low risk in available checks", { exact: true }).waitFor();
    assert.equal(await gmail.getByText("24 / 100", { exact: true }).count(), 1);
    const options = await openExtensionPage(context, gmail, "options.html");
    await ready(options);
    await options.getByLabel("Sensitivity").selectOption("high");
    await options.getByText("Settings saved.", { exact: true }).waitFor();
    await gmail.getByText("Suspicious", { exact: true }).waitFor();
    await options.reload();
    await ready(options);
    assert.equal(await options.getByLabel("Sensitivity").inputValue(), "high");
  });
});

test("Settings saved. waits until every pending preference save has finished", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await ready(options);
    // Hold the sensitivity save until released; record when the mode save has answered.
    await options.evaluate(() => {
      const send = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage = (message, ...rest) => {
        if (message?.type !== "save-preferences") return send(message, ...rest);
        if ("sensitivity" in message.preferences)
          return new Promise((resolve) => {
            globalThis.releaseSave = resolve;
          }).then(() => send(message, ...rest));
        return send(message, ...rest).then((reply) => {
          globalThis.modeAnswered = true;
          return reply;
        });
      };
    });
    const status = options.locator("#status");
    await options.getByLabel("Sensitivity").selectOption("high");
    await options.waitForFunction(() => typeof globalThis.releaseSave === "function");
    await options.getByRole("radio", { name: "Automatic", exact: true }).check();
    await options.waitForFunction(() => globalThis.modeAnswered === true);
    await options.evaluate(() => new Promise((resolve) => setTimeout(resolve, 50)));
    assert.equal(await status.textContent(), "", "nothing says saved while the sensitivity is still saving");
    await options.evaluate(() => globalThis.releaseSave());
    await status.getByText("Settings saved.", { exact: true }).waitFor();
    assert.equal(
      await options.evaluate(async () => (await chrome.storage.sync.get("sensitivity")).sensitivity),
      "high",
    );
  });
});

test("autosaving mode never wipes trusted senders", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await ready(options);
    await options.getByLabel("Trusted senders and domains").fill("keep.example");
    await options.getByRole("button", { name: "Save trusted senders" }).click();
    await options.getByText("Settings saved.", { exact: true }).waitFor();
    await options.getByRole("radio", { name: "Automatic", exact: true }).check();
    await options.getByText("Settings saved.", { exact: true }).waitFor();
    await options.waitForFunction(
      async () => (await chrome.runtime.sendMessage({ type: "read-settings" })).settings.mode === "automatic",
    );
    const { settings } = await send(options, { type: "read-settings" });
    assert.deepEqual(settings.allowlist, ["keep.example"]);
  });
});

// The form sends the list it showed with its save, so a sender deleted there is recorded as removed and does not come
// back when an old-version device writes its full list to sync again.
test("a sender deleted in the trusted form stays deleted when an old device syncs it again", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await ready(options);
    const trust = options.getByLabel("Trusted senders and domains");
    const status = options.locator("#trusted-status");
    await trust.fill("keep.example\nold.example");
    await options.getByRole("button", { name: "Save trusted senders" }).click();
    await status.getByText("Settings saved.", { exact: true }).waitFor();
    await trust.fill("keep.example");
    await options.getByRole("button", { name: "Save trusted senders" }).click();
    await status.getByText("Settings saved.", { exact: true }).waitFor();
    await options.evaluate(() => chrome.storage.sync.set({ allowlist: ["keep.example", "old.example"] }));
    const { settings } = await send(options, { type: "read-settings" });
    assert.deepEqual(settings.allowlist, ["keep.example"]);
  });
});

test("an unsaved trusted list keeps a popup add", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await ready(options);
    const trust = options.getByLabel("Trusted senders and domains");
    await trust.fill("typed.example");
    await options.getByText("Unsaved changes", { exact: true }).waitFor();
    const popup = await openExtensionPage(context, gmail, "popup.html");
    assert.equal(await send(popup, { type: "add-trusted", value: "popup.example" }), "added");
    await options.waitForFunction(() => document.querySelector("#allowlist").value === "typed.example\npopup.example");
    await options.getByRole("button", { name: "Save trusted senders" }).click();
    await options.getByText("Settings saved.", { exact: true }).waitFor();
    const { settings } = await send(options, { type: "read-settings" });
    assert.deepEqual(settings.allowlist.sort(), ["popup.example", "typed.example"]);
    assert.equal(await options.getByText("Unsaved changes", { exact: true }).isVisible(), false);
    assert.equal(await send(popup, { type: "add-trusted", value: "later.example" }), "added");
    await options.waitForFunction(() =>
      document.querySelector("#allowlist").value.split("\n").includes("later.example"),
    );
  });
});

test("typing after a trusted list save clears Settings saved. and shows Unsaved changes", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await ready(options);
    const trust = options.getByLabel("Trusted senders and domains");
    const status = options.locator("#trusted-status");
    await trust.fill("keep.example");
    await options.getByRole("button", { name: "Save trusted senders" }).click();
    await status.getByText("Settings saved.", { exact: true }).waitFor();
    assert.equal(await status.getAttribute("data-kind"), "success");
    await trust.press("End");
    await trust.type("\nmore.example");
    await options.getByText("Unsaved changes", { exact: true }).waitFor();
    assert.equal(await status.textContent(), "", "the saved text is gone once the list differs again");
    assert.equal(await status.getAttribute("data-kind"), "", "the kind goes with the text");
  });
});

test("a preference save clears the trusted list's saved text, and its kind with it", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await ready(options);
    const status = options.locator("#trusted-status");
    await options.getByLabel("Trusted senders and domains").fill("keep.example");
    await options.getByRole("button", { name: "Save trusted senders" }).click();
    await status.getByText("Settings saved.", { exact: true }).waitFor();
    await options.getByRole("radio", { name: "Automatic", exact: true }).check();
    await options.locator("#status").getByText("Settings saved.", { exact: true }).waitFor();
    assert.equal(await status.textContent(), "");
    assert.equal(await status.getAttribute("data-kind"), "", "no success kind is left on an empty status");
  });
});

test("concurrent adds keep both entries", async () => {
  await withFixture(async ({ gmail, context }) => {
    const popup = await openExtensionPage(context, gmail, "popup.html");
    const results = await popup.evaluate(() =>
      Promise.all(
        ["one.example", "two.example"].map((value) => chrome.runtime.sendMessage({ type: "add-trusted", value })),
      ),
    );
    assert.deepEqual(results, ["added", "added"]);
    const { settings } = await send(popup, { type: "read-settings" });
    assert.deepEqual(settings.allowlist.sort(), ["one.example", "two.example"]);
  });
});

test("an unreadable trusted list is cleared with a notice and can be replaced", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await ready(options);
    await options.evaluate(() =>
      chrome.storage.local.set({
        trustedSenders: { v: 1, iv: new Array(12).fill(0), ciphertext: new Array(32).fill(1) },
      }),
    );
    await options.reload();
    await ready(options);
    await options
      .getByText("Your trusted list can’t be read on this device. Saving a new list will replace it.", { exact: true })
      .waitFor();
    const stored = () =>
      options.evaluate(async () => JSON.stringify((await chrome.storage.local.get("trustedSenders")).trustedSenders));
    const before = await stored();
    const popup = await openExtensionPage(context, gmail, "popup.html");
    assert.equal(await send(popup, { type: "add-trusted", value: "popup.example" }), "unreadable");
    assert.equal(await send(popup, { type: "remove-trusted", value: "popup.example" }), "unreadable");
    assert.equal(await stored(), before);
    await options.getByLabel("Trusted senders and domains").fill("fresh.example");
    await options.getByRole("button", { name: "Save trusted senders" }).click();
    await options.getByText("Settings saved.", { exact: true }).waitFor();
    const { settings } = await send(options, { type: "read-settings" });
    assert.deepEqual(settings.allowlist, ["fresh.example"]);
    assert.equal(settings.trustedReset, undefined);
  });
});

test("the unreadable-list notice stays until a trusted list is saved", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await ready(options);
    await options.evaluate(() =>
      chrome.storage.local.set({
        trustedSenders: { v: 1, iv: new Array(12).fill(0), ciphertext: new Array(32).fill(1) },
      }),
    );
    await options.reload();
    await ready(options);
    const notice = options.getByText(
      "Your trusted list can’t be read on this device. Saving a new list will replace it.",
      { exact: true },
    );
    await notice.waitFor();
    await options.getByRole("radio", { name: "Automatic", exact: true }).check();
    await options.getByText("Settings saved.", { exact: true }).waitFor();
    assert.equal(await notice.isVisible(), true);
    await options.getByLabel("Trusted senders and domains").fill("fresh.example");
    await options.getByRole("button", { name: "Save trusted senders" }).click();
    await options.getByText("Settings saved.", { exact: true }).waitFor();
    await notice.waitFor({ state: "hidden" });
  });
});

// An unreadable local list restored from the synced copy by another reader (here the popup) still shows the reset
// notice when Settings opens later, until a trusted list is saved there.
test("the reset notice for a list restored from the synced copy shows in Settings after another reader restored it", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await ready(options);
    await options.close();
    const popup = await openExtensionPage(context, gmail, "popup.html");
    await popup.evaluate(() =>
      chrome.storage.local
        .set({ trustedSenders: { v: 1, iv: new Array(12).fill(0), ciphertext: new Array(32).fill(1) } })
        .then(() => chrome.storage.sync.set({ allowlist: ["synced.example"] })),
    );
    const restored = await send(popup, { type: "read-settings" });
    assert.deepEqual([restored.settings.allowlist, restored.settings.trustedReset], [["synced.example"], true]);
    // The list is readable again: only the marker can tell the next reader.
    assert.equal(
      await popup.evaluate(async () => Object.hasOwn(await chrome.storage.sync.get("allowlist"), "allowlist")),
      false,
    );
    const settingsPage = await openExtensionPage(context, gmail, "options.html");
    await ready(settingsPage);
    const notice = settingsPage.getByText(
      "Your trusted list can’t be read on this device. Saving a new list will replace it.",
      { exact: true },
    );
    await notice.waitFor();
    assert.equal(await settingsPage.getByLabel("Trusted senders and domains").inputValue(), "synced.example");
    await settingsPage.getByRole("button", { name: "Save trusted senders" }).click();
    await settingsPage.getByText("Settings saved.", { exact: true }).waitFor();
    await notice.waitFor({ state: "hidden" });
    const { settings } = await send(settingsPage, { type: "read-settings" });
    assert.equal(settings.trustedReset, undefined);
  });
});

test("a stored Low sensitivity reads as Standard in Gmail, the popup and Settings", async () => {
  await withFixture(async ({ gmail, context }) => {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await worker.evaluate(() => chrome.storage.sync.set({ sensitivity: "low" }));
    await gmail.reload();
    await gmail.locator(".a3s a").evaluate((link) => {
      link.href = "https://different.example/login";
    });
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    // 25 points was Low risk at Low; Standard labels it Suspicious.
    await gmail.getByText("Suspicious", { exact: true }).waitFor();
    assert.equal(await gmail.getByText("25 / 100", { exact: true }).count(), 1);
    await gmail
      .getByText("Suspicious from 25 · Likely phishing from 65", { exact: true })
      .first()
      .waitFor({ state: "attached" });

    const control = await openExtensionPage(context, gmail, "popup.html");
    await gmail.bringToFront();
    await control.evaluate(() => chrome.action.openPopup());
    await control.waitForFunction(() => {
      const doc = chrome.extension.getViews({ type: "popup" })[0]?.document;
      return (
        doc?.querySelector(".gpc-label")?.textContent === "Suspicious" &&
        doc.body.textContent.includes("Suspicious from 25 · Likely phishing from 65")
      );
    });

    const options = await openExtensionPage(context, gmail, "options.html");
    await ready(options);
    const picker = options.getByLabel("Sensitivity");
    assert.equal(await picker.inputValue(), "standard");
    assert.deepEqual(
      await picker.locator("option").evaluateAll((items) => items.map((item) => [item.value, item.textContent])),
      [
        ["standard", "Standard"],
        ["high", "High"],
      ],
    );
    assert.match(
      await options.locator("#thresholds").textContent(),
      /^Suspicious starts at 25\. Likely phishing starts at 65\. .*High warns on weaker single signs and will produce more false alarms\.$/u,
    );
    assert.equal((await send(options, { type: "read-settings" })).settings.sensitivity, "standard");
    await picker.selectOption("high");
    await options.waitForFunction(async () => (await chrome.storage.sync.get("sensitivity")).sensitivity === "high");
    await picker.selectOption("standard");
    await options.waitForFunction(
      async () => (await chrome.storage.sync.get("sensitivity")).sensitivity === "standard",
    );
    assert.equal(await send(options, { type: "save-preferences", preferences: { sensitivity: "low" } }), true);
    assert.deepEqual(await options.evaluate(() => chrome.storage.sync.get("sensitivity")), { sensitivity: "standard" });
  });
});

test("the targeted header choice waits for automatic header checks and saves on its own", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await ready(options);
    const always = options.getByRole("checkbox", { name: "Check Gmail headers automatically" });
    const targeted = options.getByRole("checkbox", { name: "Only when the result could depend on them" });
    await options.getByRole("radio", { name: "Automatic", exact: true }).check();
    await options.getByText("Settings saved.", { exact: true }).waitFor();
    // Automatic header checks are on by default, so the targeted choice is available at once.
    assert.equal(await always.isChecked(), true);
    assert.equal(await targeted.isEnabled(), true);
    await always.uncheck();
    assert.equal(await targeted.isDisabled(), true);
    await always.check();
    assert.equal(await targeted.isEnabled(), true);
    await targeted.check();
    await options.waitForFunction(
      async () => (await chrome.storage.sync.get("autoHeadersTargeted")).autoHeadersTargeted === true,
    );
    await options.reload();
    await ready(options);
    assert.equal(await always.isChecked(), true);
    assert.equal(await targeted.isChecked(), true);
    const gap = await options.evaluate(
      () =>
        document.querySelector("#auto-headers-targeted").closest("label").getBoundingClientRect().top -
        document.querySelector("#auto-headers-hint").getBoundingClientRect().bottom,
    );
    assert.ok(gap >= 8, `the second choice sits ${gap}px below the first hint`);
  });
});

test("when the AI state can no longer be read, the AI form is disabled and says so", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await options.getByText("AI is off", { exact: true }).waitFor();
    // A fieldset's own `disabled`, read in the page: Playwright's isDisabled() does not apply to a fieldset.
    const fieldsDisabled = () => options.evaluate(() => document.querySelector("#ai-fields").disabled);
    assert.equal(await fieldsDisabled(), false);
    assert.equal(await options.locator("#ai-token").isDisabled(), false);
    await options.evaluate(() => {
      const send = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage = (message, ...rest) =>
        message?.type === "ai-state" ? Promise.reject(new Error("worker gone")) : send(message, ...rest);
      return chrome.storage.local.set({ aiIncludeEmailByDefault: false });
    });
    await options.getByText("Connection settings unavailable", { exact: true }).waitFor();
    assert.equal(await fieldsDisabled(), true);
    assert.equal(await options.locator("#ai-token").isDisabled(), true);
    assert.equal(await options.evaluate(() => document.querySelector("#ai-form").dataset.state), "failed");
  });
});

test("an AI settings message always carries its own kind, and a later state does not replace it", async () => {
  await withFixture(async (fixture) => {
    const { options } = await fakeProviderSettings(fixture);
    await connectProvider(options);
    const status = options.locator("#ai-settings-status");
    // The save message gives way to the check of the saved token, which the fake provider accepts.
    await status.getByText("OpenRouter accepted the OpenRouter API key.", { exact: true }).waitFor();
    assert.equal(await status.getAttribute("data-kind"), "success");
    await options.evaluate(() => {
      globalThis.realSet = chrome.storage.local.set.bind(chrome.storage.local);
      chrome.storage.local.set = () => Promise.reject(new Error("quota"));
    });
    await options.getByRole("checkbox", { name: "Include the email in AI reviews by default" }).click();
    await status
      .getByText("Couldn’t save your email preference. Try again, or reload this page.", { exact: true })
      .waitFor();
    assert.equal(await status.getAttribute("data-kind"), "error");
    // A later AI state repaints the form but keeps the error in place.
    const emailDefault = options.locator("#ai-email-default");
    assert.equal(await emailDefault.isChecked(), true, "the failed choice is undone");
    await options.evaluate(async () => {
      chrome.storage.local.set = globalThis.realSet;
      await chrome.storage.local.set({ aiIncludeEmailByDefault: false });
    });
    await options.waitForFunction(() => !document.querySelector("#ai-email-default").checked);
    assert.equal(await status.textContent(), "Couldn’t save your email preference. Try again, or reload this page.");
    assert.equal(await status.getAttribute("data-kind"), "error");
  });
});

test("the model picker lists each provider's own models in groups, with the default selected", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    const picker = options.getByLabel("AI model");
    const groups = () =>
      picker.evaluate((select) =>
        [...select.querySelectorAll("optgroup")].map((group) => [
          group.label,
          [...group.querySelectorAll("option")].map((option) => option.textContent),
        ]),
      );
    const expected = {
      openrouter: [
        ["Recommended", ["Claude Sonnet 5.5"]],
        ["Most accurate", ["Claude Opus 5.5"]],
        ["Balanced", ["Claude Haiku 5.5", "GPT-6.1 Terra"]],
        ["Lowest cost", ["GPT-6 Luna"]],
        [
          "Earlier versions",
          [
            "Claude Opus 5",
            "Claude Sonnet 5",
            "Claude Opus 4.8",
            "Claude Sonnet 4.6",
            "GPT-6.1 Sol",
            "GPT-6 Astra",
            "GPT-6 Sol",
            "GPT-5.6 Sol",
            "GPT-5.6 Terra",
            "GPT-5.6 Luna",
          ],
        ],
      ],
      openai: [
        ["Most accurate", ["GPT-6.2 Astra", "GPT-6.2 Sol"]],
        ["Balanced", ["GPT-6.1 Terra"]],
        ["Lowest cost", ["GPT-6 Luna"]],
        [
          "Earlier versions",
          ["GPT-6.1 Sol", "GPT-6 Astra", "GPT-6 Sol", "GPT-5.6 Sol", "GPT-5.6 Terra", "GPT-5.6 Luna"],
        ],
      ],
      anthropic: [
        ["Recommended", ["Claude Sonnet 5.5"]],
        ["Most accurate", ["Claude Opus 5.5"]],
        ["Balanced", ["Claude Haiku 5.5"]],
        ["Earlier versions", ["Claude Opus 5", "Claude Sonnet 5", "Claude Opus 4.8", "Claude Sonnet 4.6"]],
      ],
    };
    // Each route starts on the lowest-cost model it offers.
    const defaults = { openrouter: "gpt-6-luna", openai: "gpt-6-luna", anthropic: "claude-haiku-5.5" };
    assert.deepEqual(
      await options.getByLabel("AI provider").evaluate((select) => [...select.options].map((option) => option.value)),
      [...Object.keys(expected), "local", "own"],
      "the picker offers the five routes, the cloud routes first",
    );
    for (const [provider, list] of Object.entries(expected)) {
      await options.getByLabel("AI provider").selectOption(provider);
      assert.deepEqual(await groups(), list, provider);
      assert.equal(await picker.inputValue(), defaults[provider], provider);
    }
    await options.getByLabel("AI provider").selectOption("openai");
    await picker.selectOption("gpt-6-astra");
    await options.locator("#ai-route").filter({ hasText: "OpenAI (GPT-6 Astra)" }).waitFor();
    // A model the next provider also offers stays selected.
    await options.getByLabel("AI provider").selectOption("openrouter");
    assert.equal(await picker.inputValue(), "gpt-6-astra");
    await options.locator("#ai-route").filter({ hasText: "OpenRouter → Azure (OpenAI GPT-6 Astra)" }).waitFor();
    await picker.selectOption("claude-sonnet-5");
    await options
      .locator("#ai-route")
      .filter({ hasText: "OpenRouter → Amazon Bedrock or Google Vertex (Anthropic Claude Sonnet 5)" })
      .waitFor();
    await options.getByLabel("AI provider").selectOption("anthropic");
    assert.equal(await picker.inputValue(), "claude-sonnet-5");
    await options.locator("#ai-route").filter({ hasText: "Anthropic (Claude Sonnet 5)" }).waitFor();
    // A model the next provider does not offer gives way to the default.
    await options.getByLabel("AI provider").selectOption("openai");
    assert.equal(await picker.inputValue(), "gpt-6-luna");
    await options.getByLabel("AI provider").selectOption("openrouter");
    await picker.selectOption("claude-opus-5.5");
    await options
      .locator("#ai-route")
      .filter({ hasText: "OpenRouter → Amazon Bedrock or Google Vertex (Anthropic Claude Opus 5.5)" })
      .waitFor();
  });
});

test("a remembered connection whose host permission is gone can still be disconnected and forgotten", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-state" }).catch(() => {}));
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await worker.evaluate(() => {
      globalThis.granted = true;
      globalThis.removedOrigins = [];
      chrome.permissions.contains = async () => globalThis.granted;
      chrome.permissions.remove = async ({ origins }) => {
        globalThis.removedOrigins.push(...origins);
        return true;
      };
    });
    await options.evaluate(() => {
      chrome.permissions.request = async () => true;
    });
    await options.locator("#ai-provider").selectOption("openrouter");
    await options.getByRole("checkbox", { name: "Remember on this device", exact: true }).check();
    await options.getByLabel("OpenRouter API key").fill("sk_or_fixture_123456");
    await options.getByRole("button", { name: "Connect OpenRouter" }).click();
    await options.getByText("Remembered on this device", { exact: true }).waitFor();
    // The permission goes (as from chrome://extensions); the remembered entry stays.
    await worker.evaluate(() => {
      globalThis.granted = false;
    });
    await options.reload();
    await options.getByText("AI is off", { exact: true }).waitFor();
    const stored = () => options.evaluate(() => chrome.storage.local.get("rememberedAiConnection"));
    assert.ok((await stored()).rememberedAiConnection, "the entry is still stored");
    const disconnect = options.getByRole("button", { name: "Disconnect and forget" });
    await disconnect.waitFor();
    await disconnect.click();
    await options.getByRole("button", { name: "Confirm disconnect" }).click();
    await options.locator("#ai-settings-status", { hasText: "disconnected and" }).waitFor();
    assert.equal(
      await options.locator("#ai-settings-status").textContent(),
      "OpenRouter disconnected and key forgotten.",
    );
    assert.deepEqual(await stored(), {});
    assert.ok((await worker.evaluate(() => globalThis.removedOrigins)).length > 0, "a permission removal was asked");
    await disconnect.waitFor({ state: "hidden" });
  });
});

// The leftover's own provider is named, not the default one; when its provider cannot be told, no provider is named.
test("Disconnect for a leftover names the leftover's provider, or none when it cannot be told", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-state" }).catch(() => {}));
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await worker.evaluate(() => {
      globalThis.granted = true;
      chrome.permissions.contains = async () => globalThis.granted;
      chrome.permissions.remove = async () => true;
    });
    await options.evaluate(() => {
      chrome.permissions.request = async () => true;
    });
    await options.locator("#ai-provider").selectOption("openrouter");
    await options.getByRole("checkbox", { name: "Remember on this device", exact: true }).check();
    await options.getByLabel("OpenRouter API key").fill("fixture-router-key-123456");
    await options.getByRole("button", { name: "Connect OpenRouter" }).click();
    await options.getByText("Remembered on this device", { exact: true }).waitFor();
    await worker.evaluate(() => {
      globalThis.granted = false;
    });
    await options.reload();
    await options.getByText("AI is off", { exact: true }).waitFor();
    const status = options.locator("#ai-settings-status");
    const disconnect = options.getByRole("button", { name: "Disconnect and forget" });
    await disconnect.click();
    await options.getByRole("button", { name: "Confirm disconnect" }).click();
    await status.getByText("OpenRouter disconnected and key forgotten.", { exact: true }).waitFor();
    await disconnect.waitFor({ state: "hidden" });

    // No entry, and every provider's permission held (as the stub answers): the provider cannot be told.
    await worker.evaluate(() => {
      globalThis.granted = true;
    });
    await options.reload();
    await disconnect.click();
    await options.getByRole("button", { name: "Confirm disconnect" }).click();
    await status.getByText("Disconnected and token forgotten.", { exact: true }).waitFor();
  });
});
