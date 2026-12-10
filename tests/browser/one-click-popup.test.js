import assert from "node:assert/strict";
import test from "node:test";
import { openExtensionPage, withFixture } from "./harness.js";
import { connectProvider, fakeProviderSettings, turnOnOneClick } from "./ai-helpers.js";

const body = "Act within 24 hours. Please confirm your password: hunter22. Write to secret@example.test.";

async function setUp(fixture, { oneClick = true } = {}) {
  const { gmail, context } = fixture;
  await gmail
    .locator(".a3s")
    .first()
    .evaluate((node, text) => {
      node.textContent = text;
    }, body);
  await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
  const { options, worker } = await fakeProviderSettings(fixture);
  await connectProvider(options);
  if (oneClick) await turnOnOneClick(options);
  const popup = await openExtensionPage(context, gmail, "popup.html");
  await popup.locator("#ai-open:not([hidden])").waitFor();
  return { options, worker, popup };
}
const requestCount = (worker) => worker.evaluate(() => requests.length);
const started = (worker, count) =>
  worker.evaluate(async (expected) => {
    for (let attempt = 0; attempt < 200 && requests.length < expected; attempt++)
      await new Promise((resolve) => setTimeout(resolve, 10));
    return requests.length;
  }, count);
const release = (worker) =>
  worker.evaluate(async () => {
    for (let attempt = 0; attempt < 200 && !globalThis.release; attempt++)
      await new Promise((resolve) => setTimeout(resolve, 10));
    const next = globalThis.release;
    globalThis.release = null;
    next();
  });

test("popup: one click sends one request with the email, then shows what was sent; the preview flow sends the same bytes", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    const { options, worker, popup } = await setUp(fixture);
    await worker.evaluate(() => {
      globalThis.hold = true;
    });
    const open = popup.locator("#ai-open");
    await popup.getByRole("button", { name: "Send for AI review: sends this email to OpenRouter now" }).waitFor();
    assert.equal(await open.textContent(), "Send for AI review");
    assert.equal(await open.getAttribute("title"), "Sends this email to OpenRouter now, without a preview");
    assert.equal(await requestCount(worker), 0);
    await open.click();
    await popup.getByText("Waiting for the AI review…", { exact: true }).waitFor();
    assert.equal(await started(worker, 1), 1);
    assert.equal(await popup.locator("#ai-preview").isVisible(), false, "No preview step.");
    assert.equal(
      await popup.locator("#ai-sent-note").textContent(),
      "Sent to OpenRouter without a preview because “Send to the AI in one click” is on.",
    );
    await popup.getByRole("button", { name: "Cancel", exact: true }).waitFor();
    assert.equal(await open.textContent(), "AI review in progress");
    assert.equal(await open.getAttribute("aria-disabled"), "true");
    assert.equal(await popup.locator("#ai-sent-details").isVisible(), false);
    // The Gmail banner shows the same pending review.
    assert.equal(await gmail.locator(".gpc-ai-toggle").textContent(), "AI review in progress");
    await release(worker);
    await popup.locator("#ai-opinion .gpc-ai-verdict").waitFor();
    assert.equal(await requestCount(worker), 1);
    assert.equal(await open.textContent(), "Start another AI review");
    assert.equal(await popup.locator("#ai-stop").isVisible(), false);
    const details = popup.locator("#ai-sent-details");
    assert.equal(await details.evaluate((node) => node.open), false);
    await popup.getByText("What was sent", { exact: true }).click();
    assert.match(await popup.locator("#ai-sent-consent").innerText(), /To\s+OpenRouter/u);
    await popup.getByText("Data sent (JSON)", { exact: true }).click();
    const [first] = await worker.evaluate(() => requests);
    assert.deepEqual(
      JSON.parse(first.body.messages[1].content),
      JSON.parse(await popup.locator("#ai-sent-payload").textContent()),
    );
    assert.ok(!first.raw.includes("hunter22"));

    // Turning it off in Settings reaches the open popup: the next click opens the preview.
    await options.bringToFront();
    await options.getByRole("checkbox", { name: "Send to the AI in one click" }).click();
    await options.waitForFunction(() => !document.querySelector("#ai-one-click").checked);
    await popup.bringToFront();
    await popup.waitForFunction(() => !document.querySelector("#ai-open").hasAttribute("title"));
    await popup.locator("#ai-open").click();
    await popup.locator("#ai-preview:not([hidden])").waitFor();
    assert.equal(await popup.locator("#ai-include-email").isChecked(), true);
    await popup.waitForFunction(() => !document.querySelector("#ai-send").disabled);
    assert.equal(await requestCount(worker), 1);
    await popup.locator("#ai-send").click();
    assert.equal(await started(worker, 2), 2);
    await release(worker);
    const [one, two] = await worker.evaluate(() => requests.map(({ raw }) => raw));
    assert.equal(two, one, "Byte-identical to the preview flow with the email included.");
  });
});

test("popup: a double click sends once and Cancel aborts with no verdict", async () => {
  await withFixture(async (fixture) => {
    const { worker, popup } = await setUp(fixture);
    await worker.evaluate(() => {
      globalThis.hold = true;
    });
    await popup.locator("#ai-open").dblclick();
    await popup.getByText("Waiting for the AI review…", { exact: true }).waitFor();
    await popup.locator("#ai-open").click({ force: true });
    await popup.waitForTimeout(300);
    assert.equal(await started(worker, 1), 1);
    assert.equal(await requestCount(worker), 1);
    await popup.getByRole("button", { name: "Cancel", exact: true }).click();
    await popup.getByText("AI review canceled. The provider may already have received the email.").waitFor();
    assert.equal(
      await worker.evaluate(async () => {
        for (let attempt = 0; attempt < 100 && !globalThis.aborted; attempt++)
          await new Promise((resolve) => setTimeout(resolve, 10));
        return globalThis.aborted;
      }),
      1,
    );
    assert.equal(await popup.evaluate(() => document.activeElement.id), "ai-title");
    assert.equal(await popup.locator("#ai-opinion .gpc-ai-verdict").count(), 0);
    assert.equal(await popup.locator("#ai-open").textContent(), "Send for AI review");
    await popup.waitForTimeout(300);
    assert.equal(await requestCount(worker), 1, "Nothing is resent.");
  });
});

test("popup: a rejected credential shows the existing error and is not resent", async () => {
  await withFixture(async (fixture) => {
    const { worker, popup } = await setUp(fixture);
    await worker.evaluate(() => {
      globalThis.fetch = async (url, init) => {
        requests.push({ url, raw: init.body });
        return Response.json({ error: { message: "bad key" } }, { status: 401 });
      };
    });
    await popup.locator("#ai-open").click();
    await popup.getByText(/was not accepted|authentication error/u).waitFor();
    const sent = await requestCount(worker);
    await popup.waitForTimeout(500);
    assert.equal(await requestCount(worker), sent);
    assert.equal(await popup.locator("#ai-sent-settings").isVisible(), false, "Open AI settings appears once.");
    await popup.locator("#ai-open").click();
    assert.ok((await started(worker, sent + 1)) > sent, "A retry is a new click.");
  });
});

test("popup: Preview summary only does not replace a one-click review that is being sent", async () => {
  await withFixture(async (fixture) => {
    const { worker, popup } = await setUp(fixture);
    await worker.evaluate(() => {
      globalThis.fetch = async (url, init) => {
        requests.push({ url, raw: init.body });
        return Response.json(
          { error: { code: 403, message: "blocked", metadata: { reasons: ["violence"] } } },
          { status: 403 },
        );
      };
    });
    await popup.locator("#ai-open").click();
    await popup.getByText(/blocked this review under its content policy/u).waitFor();
    await popup.locator("#ai-summary-only:not([hidden])").waitFor();
    await worker.evaluate(() => {
      globalThis.fetch = async (url, init) => {
        requests.push({ url, raw: init.body });
        await new Promise((resolve) => {
          globalThis.release = resolve;
        });
        return Response.json({
          choices: [{ finish_reason: "stop", message: { content: '{"verdict":"uncertain","reason":"Limited."}' } }],
        });
      };
    });
    // Both clicks run in one task, so the Gmail tab cannot echo the new review in between.
    await popup.evaluate(() => {
      document.querySelector("#ai-open").click();
      document.querySelector("#ai-summary-only").click();
    });
    assert.equal(await started(worker, 2), 2);
    await popup.getByText("Waiting for the AI review…", { exact: true }).waitFor();
    assert.equal(await popup.locator("#ai-preview").isVisible(), false, "No preview replaces the running review.");
    assert.equal(await popup.locator("#ai-summary-only").isVisible(), false);
    await release(worker);
    await popup.locator("#ai-opinion .gpc-ai-verdict").waitFor();
    assert.equal(await popup.locator("#ai-preview").isVisible(), false);
    assert.equal(await requestCount(worker), 2);
  });
});

test("popup: with one-click off nothing changes", async () => {
  await withFixture(async (fixture) => {
    const { worker, popup } = await setUp(fixture, { oneClick: false });
    const open = popup.locator("#ai-open");
    assert.equal(await open.textContent(), "Review with AI");
    assert.equal(await open.getAttribute("aria-label"), null);
    await open.click();
    await popup.locator("#ai-preview:not([hidden])").waitFor();
    assert.equal(await popup.locator("#ai-sent").isVisible(), false);
    assert.equal(await requestCount(worker), 0);
  });
});
