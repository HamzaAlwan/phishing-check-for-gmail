import assert from "node:assert/strict";
import test from "node:test";
import { withFixture } from "./harness.js";
import { connectProvider, fakeProviderSettings, turnOnOneClick } from "./ai-helpers.js";

const box = (options) => options.getByRole("checkbox", { name: "Send to the AI in one click" });
const stored = (options) => options.evaluate(() => chrome.storage.local.get("aiOneClick"));

test("one-click sending is off on a fresh profile and disabled until a provider is connected", async () => {
  await withFixture(async (fixture) => {
    const { options } = await fakeProviderSettings(fixture);
    await options.getByText("AI is off", { exact: true }).waitFor();
    assert.equal(await box(options).isDisabled(), true);
    assert.equal(await box(options).isChecked(), false);
    assert.equal(await options.locator("#ai-one-click-reason").isVisible(), true);
    assert.equal(
      await options.locator("#ai-one-click-reason").textContent(),
      "Connect an AI provider above to turn this on.",
    );
    // A profile that only connected a provider still has it off.
    await connectProvider(options);
    assert.equal(await box(options).isDisabled(), false);
    assert.equal(await box(options).isChecked(), false);
    assert.equal(await options.locator("#ai-one-click-reason").isVisible(), false);
    assert.deepEqual(await stored(options), {});
  });
});

test("turning one-click on needs the confirmation, which names the live provider and model", async () => {
  await withFixture(async (fixture) => {
    const { options } = await fakeProviderSettings(fixture);
    await connectProvider(options);
    await box(options).click();
    const confirmation = options.getByRole("group", { name: "Send emails to OpenRouter without a preview?" });
    await confirmation.waitFor();
    assert.equal(await box(options).isChecked(), false, "Ticking the box alone does not turn it on.");
    assert.deepEqual(await stored(options), {});
    assert.equal(
      await options.evaluate(() => document.activeElement.textContent),
      "Turn on one-click sending",
      "Focus moves to the confirm button, as in Disconnect and forget.",
    );
    const text = await confirmation.innerText();
    assert.match(text, /Sends\s+The check summary, plus the subject, sender address and body text/u);
    assert.match(text, /To\s+OpenRouter → Azure \(OpenAI GPT-6 Luna\)\. Billed to your OpenRouter account\./u);
    assert.match(text, /Redacted\s+Labelled passwords and codes only; other secrets can remain\./u);
    assert.match(text, /Preview\s+None\. Each click sends at once/u);
    assert.match(text, /This covers any OpenRouter model\./u);
    // Cancel leaves it off and returns focus to the box.
    await confirmation.getByRole("button", { name: "Cancel" }).click();
    assert.equal(await confirmation.isVisible(), false);
    assert.equal(await box(options).isChecked(), false);
    assert.equal(await options.evaluate(() => document.activeElement.id), "ai-one-click");
    assert.deepEqual(await stored(options), {});
    // Leaving the page with the confirmation open leaves it off.
    await box(options).click();
    await confirmation.waitFor();
    await options.reload();
    await options.waitForFunction(() => !document.querySelector("#ai-one-click").disabled);
    assert.equal(await box(options).isChecked(), false);
    assert.deepEqual(await stored(options), {});
    // Confirming turns it on, for this provider, on this device only.
    await turnOnOneClick(options);
    assert.deepEqual(await stored(options), { aiOneClick: { provider: "openrouter" } });
    assert.deepEqual(await options.evaluate(() => chrome.storage.sync.get("aiOneClick")), {});
    await options.locator("#ai-email-default-note").waitFor();
    assert.equal(
      await options.locator("#ai-email-default-note").textContent(),
      "One-click reviews always include the email.",
    );
    // Turning it off is one click, no confirmation, and leaves the other email choice alone.
    const emailDefault = await options.evaluate(() => chrome.storage.local.get("aiIncludeEmailByDefault"));
    await box(options).click();
    await options.waitForFunction(() => !document.querySelector("#ai-one-click").checked);
    assert.equal(await confirmation.isVisible(), false);
    assert.deepEqual(await stored(options), {});
    assert.deepEqual(await options.evaluate(() => chrome.storage.local.get("aiIncludeEmailByDefault")), emailDefault);
    assert.equal(await options.locator("#ai-email-default-note").isVisible(), false);
  });
});

test("a model change keeps one-click; a provider change and Disconnect and forget turn it off", async () => {
  await withFixture(async (fixture) => {
    const { options, worker } = await fakeProviderSettings(fixture);
    await connectProvider(options);
    await turnOnOneClick(options);
    // Another model of the same provider.
    await options.locator("#ai-model").selectOption("claude-haiku-5.5");
    await options.getByRole("button", { name: "Save model" }).click();
    await options.getByText("Model updated.", { exact: true }).waitFor();
    assert.deepEqual(await stored(options), { aiOneClick: { provider: "openrouter" } });
    assert.equal(await box(options).isChecked(), true);
    // The same provider connected again (as after a session credential expired) keeps it.
    await options.evaluate(() => chrome.storage.session.remove("aiConnection"));
    await options.getByText("AI is off", { exact: true }).waitFor();
    assert.equal(await box(options).isChecked(), false, "No provider, no one-click sending.");
    assert.deepEqual(await stored(options), { aiOneClick: { provider: "openrouter" } });
    await connectProvider(options);
    await options.waitForFunction(() => document.querySelector("#ai-one-click").checked);
    // Another provider's connection turns it off and asks again.
    await connectProvider(options, "openai");
    await options.waitForFunction(() => !document.querySelector("#ai-one-click").checked);
    assert.deepEqual(await stored(options), {});
    await box(options).click();
    await options.getByRole("group", { name: "Send emails to OpenAI without a preview?" }).waitFor();
    await options.getByRole("button", { name: "Turn on one-click sending" }).click();
    await options.waitForFunction(() => document.querySelector("#ai-one-click").checked);
    assert.deepEqual(await stored(options), { aiOneClick: { provider: "openai" } });
    // Disconnect and forget turns it off.
    await options.getByRole("button", { name: "Disconnect and forget" }).click();
    await options.getByRole("button", { name: "Confirm disconnect" }).click();
    await options.getByText("AI is off", { exact: true }).waitFor();
    assert.deepEqual(await stored(options), {});
    assert.equal(await box(options).isDisabled(), true);
    assert.equal(await worker.evaluate(() => requests.length), 0, "Settings never sends a review.");
  });
});

// Records the box's `checked` value when it gets focus, on every change event and on every write by the page script,
// so a value painted for one moment between two others is still seen.
const recordChecked = (options) =>
  options.evaluate(() => {
    const box = document.querySelector("#ai-one-click");
    const property = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "checked");
    globalThis.checkedLog = [];
    if (!globalThis.checkedRecorder) {
      globalThis.checkedRecorder = true;
      Object.defineProperty(box, "checked", {
        configurable: true,
        get() {
          return property.get.call(this);
        },
        set(value) {
          globalThis.checkedLog.push(["write", Boolean(value)]);
          property.set.call(this, value);
        },
      });
      box.addEventListener("focus", () => globalThis.checkedLog.push(["focus", box.checked]));
      box.addEventListener("change", () => globalThis.checkedLog.push(["change", box.checked]));
    }
  });
const checkedLog = (options) => options.evaluate(() => globalThis.checkedLog);

test("the one-click box shows the chosen value while it saves: checked when it gets focus after Confirm", async () => {
  await withFixture(async (fixture) => {
    const { options } = await fakeProviderSettings(fixture);
    await connectProvider(options);
    await box(options).click();
    await options.getByRole("button", { name: "Turn on one-click sending" }).waitFor();
    await recordChecked(options);
    await options.getByRole("button", { name: "Turn on one-click sending" }).click();
    await options.waitForFunction(async () => (await chrome.storage.local.get("aiOneClick")).aiOneClick);
    await options.waitForFunction(() => document.querySelector("#ai-one-click").checked);
    let log = await checkedLog(options);
    assert.deepEqual(
      log.find(([event]) => event === "focus"),
      ["focus", true],
      `checked when focused: ${JSON.stringify(log)}`,
    );
    assert.ok(!log.some(([, checked]) => !checked), `never unchecked after Confirm: ${JSON.stringify(log)}`);
    await options.waitForFunction(
      () => document.querySelector("#ai-one-click").closest("label").dataset.state === "on",
    );
    log = await checkedLog(options);
    assert.ok(!log.some(([, checked]) => !checked), `never unchecked after the state arrived: ${JSON.stringify(log)}`);
    assert.equal(await options.evaluate(() => document.activeElement.id), "ai-one-click");

    // The mirror case: unticking never shows the box ticked again.
    await recordChecked(options);
    await box(options).click();
    await options.waitForFunction(async () => !(await chrome.storage.local.get("aiOneClick")).aiOneClick);
    await options.waitForFunction(() => !document.querySelector("#ai-one-click").checked);
    log = await checkedLog(options);
    assert.ok(!log.some(([, checked]) => checked), `never checked after unticking: ${JSON.stringify(log)}`);
    await options.waitForFunction(
      () => document.querySelector("#ai-one-click").closest("label").dataset.state === "off",
    );
    log = await checkedLog(options);
    assert.ok(!log.some(([, checked]) => checked), `never checked after the state arrived: ${JSON.stringify(log)}`);
  });
});

test("a stale consent record for another provider does not enable one-click", async () => {
  await withFixture(async (fixture) => {
    const { options } = await fakeProviderSettings(fixture);
    await options.evaluate(() => chrome.storage.local.set({ aiOneClick: { provider: "openai" } }));
    await connectProvider(options);
    assert.equal(await box(options).isChecked(), false);
    assert.equal(
      await options.evaluate(async () => (await chrome.runtime.sendMessage({ type: "ai-state" })).oneClick),
      false,
    );
  });
});
