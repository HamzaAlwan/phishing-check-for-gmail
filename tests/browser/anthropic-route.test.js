import assert from "node:assert/strict";
import test from "node:test";
import { openExtensionPage, withFixture } from "./harness.js";
import { popupDoc } from "./ai-helpers.js";

const KEY = "sk-ant-fixture-123456";
const ANTHROPIC_REPLY = {
  content: [{ type: "text", text: '{"verdict":"uncertain","reason":"The local findings lack enough context."}' }],
  stop_reason: "end_turn",
};

test("Anthropic direct connects in Settings and sends one review to api.anthropic.com with the x-api-key header", async () => {
  await withFixture(async ({ gmail, context }) => {
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    const options = await openExtensionPage(context, gmail, "options.html");
    await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-state" }).catch(() => {}));
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    // The fake lives in the worker's memory; an extension API call resets its idle timer, so keep it awake.
    const keepAwake = setInterval(() => worker.evaluate(() => chrome.runtime.getPlatformInfo()).catch(() => {}), 2000);
    context.once("close", () => clearInterval(keepAwake));
    await worker.evaluate((reply) => {
      chrome.permissions.contains = async () => true;
      globalThis.calls = [];
      globalThis.fetch = async (url, init) => {
        calls.push({ url: String(url), method: init.method, headers: init.headers, body: init.body ?? null });
        // The credential check Settings sends after a save is a GET; the review is the POST.
        if (init.method === "GET") return new Response(null, { status: 200 });
        return Response.json(reply);
      };
    }, ANTHROPIC_REPLY);
    await options.evaluate(() => {
      chrome.permissions.request = async () => true;
    });
    await options.getByRole("checkbox", { name: "Include the email in AI reviews by default" }).uncheck();
    await options.getByLabel("AI provider").selectOption("anthropic");
    await options.getByLabel("Anthropic API key").fill(KEY);
    await options.getByRole("button", { name: "Connect Anthropic", exact: true }).click();
    await options.getByText("Anthropic accepted the Anthropic API key.", { exact: true }).waitFor();
    const [check] = await worker.evaluate(() => calls);
    assert.equal(check.url, "https://api.anthropic.com/v1/models");
    assert.equal(check.method, "GET");
    assert.equal(check.headers["x-api-key"], KEY);

    await gmail.bringToFront();
    await options.evaluate(() => chrome.action.openPopup());
    await options.waitForFunction(() => {
      const button = chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector("#ai-open");
      return button && !button.hidden;
    });
    await popupDoc(options, (doc) => {
      doc.querySelector("#ai-open").click();
    });
    assert.match(
      await popupDoc(options, (doc) => doc.querySelector("#ai-consent").textContent),
      /ToAnthropic \(Claude Haiku 5\.5\)\. Billed to your Anthropic account\./u,
    );
    await popupDoc(options, (doc) => {
      doc.querySelector("#ai-send").click();
    });
    await options.waitForFunction(() =>
      chrome.extension
        .getViews({ type: "popup" })[0]
        ?.document.querySelector("#ai-opinion")
        ?.textContent.includes("Uncertain"),
    );

    const reviews = (await worker.evaluate(() => calls)).filter(({ method }) => method === "POST");
    assert.equal(reviews.length, 1);
    assert.equal(reviews[0].url, "https://api.anthropic.com/v1/messages");
    assert.equal(reviews[0].headers["x-api-key"], KEY);
    assert.equal(reviews[0].headers.Authorization, undefined, "Anthropic takes its key in x-api-key, not as a bearer");
    assert.equal(JSON.parse(reviews[0].body).model, "claude-haiku-5-5");
    assert.ok(!reviews[0].body.includes(KEY), "the key is a header only");
  });
});
