import assert from "node:assert/strict";
import test from "node:test";
import { withFixture } from "./harness.js";
import { connectAndPreview, popupDoc } from "./ai-helpers.js";
import { AI_REVIEW } from "../../src/ai/messages.js";
import { buildPayload } from "../../src/ai/payload.js";
import { analyzeMessage } from "../../src/detection/analyze.js";

const body = "Act within 24 hours. Please confirm your password. Write to secret@example.test or call +1 555 123 4567.";
const setBody = (gmail) =>
  gmail.locator(".a3s").evaluate((node, text) => {
    node.textContent = text;
  }, body);
const payloadText = (control) => popupDoc(control, (doc) => doc.querySelector("#ai-payload").textContent);
const send = (control) =>
  popupDoc(control, (doc) => {
    doc.querySelector("#ai-send").click();
  });
const answered = (control) =>
  control.waitForFunction(() =>
    chrome.extension
      .getViews({ type: "popup" })[0]
      ?.document.querySelector("#ai-opinion")
      ?.textContent.includes("Uncertain"),
  );

test("Review with AI confirms, waits, and shows the opinion inside the selected Gmail message", async () => {
  await withFixture(async (fixture) => {
    const { gmail, context } = fixture;
    await gmail.emulateMedia({ reducedMotion: "reduce" });
    const action = gmail.getByRole("button", { name: "Review with AI", exact: true });
    assert.equal(await action.count(), 0);
    const { worker } = await connectAndPreview(fixture, { openPreview: false });
    await worker.evaluate(() => {
      const send = globalThis.fetch;
      globalThis.fetch = async (...args) => {
        const response = await send(...args);
        await new Promise((resolve) => {
          globalThis.finishReview = resolve;
        });
        return response;
      };
    });
    await gmail.evaluate(() => {
      const second = document.createElement("article");
      second.className = "adn ads";
      second.setAttribute("data-message-id", "second");
      second.innerHTML =
        '<header class="gE"><span class="gD" email="test@second.example">Second sender</span></header><div class="a3s">Second message</div>';
      document.querySelector("main").append(second);
    });
    const message = gmail.locator("article").nth(1);
    const pages = context.pages().length;
    const toggle = message.getByRole("button", { name: "Review with AI", exact: true });
    await toggle.waitFor();
    assert.equal(await toggle.locator('svg[aria-hidden="true"]').count(), 1);
    await toggle.click();
    assert.equal(await message.getByRole("button", { name: "Hide AI review", exact: true }).locator("svg").count(), 1);
    const review = message.getByRole("region", { name: "AI second opinion" });
    await review.getByRole("heading", { name: "What the AI receives" }).waitFor();
    const summary = review.locator("details.gpc-ai-receives");
    assert.equal(await summary.evaluate((node) => node.open), false, "What the AI receives starts collapsed.");
    const receivesControl = summary.locator("summary");
    const jsonControl = review.getByText("Data to send (JSON)", { exact: true });
    const disclosureStyle = (node) => {
      const style = getComputedStyle(node);
      const arrow = getComputedStyle(node.querySelector(".gpc-chevron"));
      return {
        font: style.fontSize,
        weight: style.fontWeight,
        color: style.color,
        marker: style.listStyleType,
        arrow: arrow.transform,
      };
    };
    const closedStyle = await receivesControl.evaluate(disclosureStyle);
    assert.deepEqual(await jsonControl.evaluate(disclosureStyle), closedStyle);
    await receivesControl.click();
    await jsonControl.click();
    const openStyle = await receivesControl.evaluate(disclosureStyle);
    assert.deepEqual(await jsonControl.evaluate(disclosureStyle), openStyle);
    assert.notEqual(openStyle.arrow, closedStyle.arrow);
    await receivesControl.click();
    await jsonControl.click();
    assert.match(
      await review.locator(".gpc-ai-consent").innerText(),
      /To\s+OpenRouter → Azure \(OpenAI GPT-6 Luna\).*Billed to your OpenRouter account/u,
    );
    assert.equal(await worker.evaluate(() => requests.length), 0);
    const includeEmail = review.getByRole("checkbox", { name: "Include full visible email context" });
    assert.equal(await includeEmail.isChecked(), false);
    await includeEmail.check();
    await review.getByRole("button", { name: "Send email context for AI review" }).waitFor();
    assert.equal(
      await review
        .locator("details:has(.gpc-ai-json[aria-label='Exact message data to send'])")
        .evaluate((node) => node.open),
      false,
      "Including email context keeps the JSON closed.",
    );
    await includeEmail.uncheck();
    await review.getByRole("button", { name: "Send summary for AI review", exact: true }).waitFor();
    await review.getByText("Data to send (JSON)", { exact: true }).click();
    const preview = review.getByLabel("Exact message data to send");
    assert.equal(JSON.parse(await preview.textContent()).email, undefined);
    await includeEmail.check();
    const data = JSON.parse(await preview.textContent());
    assert.equal(data.sender.domain, "second.example");
    assert.equal(data.email.body, "Second message");
    const submit = review.getByRole("button", { name: "Send email context for AI review" });
    const buttonBackground = (node) => getComputedStyle(node).backgroundColor;
    const accent = await submit.evaluate(buttonBackground);
    await submit.hover();
    assert.equal(await submit.evaluate(buttonBackground), accent, "The send button keeps its accent fill on hover.");
    await submit.click();
    await review.getByText("Waiting for the AI review…", { exact: true }).waitFor();
    await worker.evaluate(async () => {
      for (let attempt = 0; attempt < 100 && !globalThis.finishReview; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      globalThis.finishReview();
    });
    await review.getByText("Uncertain", { exact: true }).waitFor();
    assert.equal(context.pages().length, pages);
    const [sent] = await worker.evaluate(() => requests);
    assert.deepEqual(JSON.parse(sent.body.messages[1].content), data);
    await gmail.evaluate(() => {
      location.hash = "#inbox/other";
    });
    await review.waitFor({ state: "hidden" });
  });
});

test("an OpenRouter refusal stays with the message and the popup keeps space around errors and disclosures", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    const { control, worker } = await connectAndPreview(fixture, { openPreview: false });
    await worker.evaluate(() => {
      globalThis.fetch = async () =>
        Response.json({ error: { code: 403, message: "Test-only private provider error" } }, { status: 403 });
    });
    await gmail.bringToFront();
    await gmail.getByRole("button", { name: "Review with AI", exact: true }).click();
    const review = gmail.getByRole("region", { name: "AI second opinion" });
    await review.getByRole("button", { name: "Send summary for AI review" }).click();
    await review.getByText(/OpenRouter declined the review \(HTTP 403\)/u).waitFor();
    assert.equal(await review.getByText("Test-only private provider error").count(), 0);
    await review.getByRole("button", { name: "Review data again" }).click();
    assert.equal(await review.getByRole("checkbox", { name: "Include full visible email context" }).isChecked(), false);

    await control.evaluate(async () => {
      if (!chrome.extension.getViews({ type: "popup" }).length) await chrome.action.openPopup();
    });
    await control.waitForFunction(() =>
      chrome.extension
        .getViews({ type: "popup" })[0]
        ?.document.querySelector("#ai-feedback")
        ?.textContent.includes("HTTP 403"),
    );
    const spacing = await popupDoc(control, (doc) => {
      doc.querySelector("#ai-open").click();
      const gap = (before, after) =>
        doc.querySelector(after).getBoundingClientRect().top - doc.querySelector(before).getBoundingClientRect().bottom;
      // Check headers and More actions share one row now, so only stacked sections are measured.
      return [
        gap("#popup-actions", "#ai-panel"),
        gap("#ai-feedback", "#ai-preview"),
        gap("#ai-consent", "#ai-readable-preview"),
      ];
    });
    assert.ok(
      spacing.every((gap) => gap >= 8),
      `Expected at least 8px between sections. Found ${spacing.join(", ")}.`,
    );
    const popup = await popupDoc(control, (doc) => {
      const color = (selector) => doc.defaultView.getComputedStyle(doc.querySelector(selector)).backgroundColor;
      return {
        backgrounds: [color("#local-panel"), color("#ai-panel"), color("#ai-preview")],
        canvas: [color("html"), color("body")],
      };
    });
    assert.equal(new Set(popup.backgrounds).size, 1);
    assert.equal(new Set(popup.canvas).size, 1);
  });
});

test("a user can select a higher-capability OpenRouter model and see it in the send preview", async () => {
  await withFixture(async (fixture) => {
    const { control, worker } = await connectAndPreview(fixture, { openPreview: false });
    const model = control.getByLabel("AI model");
    assert.equal(await model.inputValue(), "gpt-6-luna");
    await model.selectOption("claude-opus-5.5", { timeout: 3000 });
    await control.getByRole("button", { name: "Save model", exact: true }).click();
    await control.getByText("Model updated.", { exact: true }).waitFor();
    await control.waitForFunction(() =>
      chrome.extension
        .getViews({ type: "popup" })[0]
        ?.document.querySelector("#ai-description")
        .textContent.includes("Claude Opus 5.5"),
    );
    await popupDoc(control, (doc) => {
      doc.querySelector("#ai-open").click();
    });
    assert.match(
      await popupDoc(control, (doc) => doc.querySelector("#ai-consent").textContent),
      /OpenRouter → Amazon Bedrock or Google Vertex.*Claude Opus 5\.5/u,
    );
    const approved = JSON.parse(await payloadText(control));
    assert.equal(await worker.evaluate(() => requests.length), 0);
    await send(control);
    await answered(control);
    const [request] = await worker.evaluate(() => requests);
    assert.equal(request.url, "https://openrouter.ai/api/v1/chat/completions");
    assert.equal(request.body.model, "anthropic/claude-opus-5.5");
    assert.deepEqual(JSON.parse(request.body.messages[1].content), approved);
  });
});

test("Data to send shows the metadata and the request carries exactly that payload", async () => {
  await withFixture(async (fixture) => {
    await setBody(fixture.gmail);
    const { control, worker } = await connectAndPreview(fixture);
    const shown = JSON.parse(await payloadText(control));
    assert.deepEqual(Object.keys(shown), [
      "findings",
      "partial",
      "authentication",
      "sender",
      "links",
      "attachments",
      "context",
    ]);
    assert.deepEqual(shown.sender, { domain: "shop.example", claimsBrand: null });
    assert.deepEqual(shown.authentication, { spf: "not-checked", dkim: "not-checked", dmarc: "not-checked" });
    assert.ok(!JSON.stringify(shown).includes("secret@example.test"));
    const consent = await popupDoc(control, (doc) => {
      const summary = doc.querySelector("#ai-data-summary");
      const summaryCollapsed = !summary.open;
      summary.open = true;
      return {
        text: summary.innerText,
        beforeSend: Boolean(summary.compareDocumentPosition(doc.querySelector("#ai-send")) & 4),
        summaryCollapsed,
        jsonCollapsed: !doc.querySelector("#ai-payload").closest("details").open,
      };
    });
    assert.ok(
      consent.beforeSend && consent.summaryCollapsed && consent.jsonCollapsed,
      "The disclosures are available before sending and start collapsed.",
    );
    for (const text of [
      "Rule findings",
      "Check coverage",
      "Authentication",
      "Not checked",
      "Sender domain",
      "shop.example",
      "Link count",
      "Link domains",
      "Attachment types",
      "Link context",
    ]) {
      assert.ok(consent.text.includes(text), text);
    }
    await send(control);
    await answered(control);
    const [request] = await worker.evaluate(() => globalThis.requests);
    assert.deepEqual(JSON.parse(request.body.messages[1].content), shown);
  });
});

test("full email context is unchecked per review and reaches AI only as expressly previewed", async () => {
  await withFixture(async (fixture) => {
    await setBody(fixture.gmail);
    const { control, worker } = await connectAndPreview(fixture);
    const base = JSON.parse(await payloadText(control));
    assert.equal(base.email, undefined);
    assert.equal(await popupDoc(control, (doc) => doc.querySelector("#ai-include-email")?.checked), false);
    await popupDoc(control, (doc) => {
      doc.querySelector("#ai-include-email").click();
    });
    await control.waitForFunction(() =>
      chrome.extension
        .getViews({ type: "popup" })[0]
        ?.document.querySelector("#ai-payload")
        .textContent.includes("secret@example.test"),
    );
    const shown = JSON.parse(await payloadText(control));
    assert.equal(shown.email.body, body);
    assert.equal(shown.email.subject, "Fixture conversation");
    assert.deepEqual(shown.email.sender, { name: "Example Support", address: "help@shop.example" });
    assert.equal(await worker.evaluate(() => requests.length), 0);
    await send(control);
    await answered(control);
    assert.deepEqual(JSON.parse(await worker.evaluate(() => requests[0].body.messages[1].content)), shown);
    await popupDoc(control, (doc) => {
      doc.querySelector("#ai-open").click();
    });
    assert.equal(await popupDoc(control, (doc) => doc.querySelector("#ai-include-email").checked), false);
    assert.equal(JSON.parse(await payloadText(control)).email, undefined);
  });
});

test("switching to another message in the popup closes the AI preview", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    await setBody(gmail);
    const { control } = await connectAndPreview(fixture);
    const previewShown = () =>
      control.waitForFunction(
        () => chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector("#ai-preview")?.hidden === false,
      );
    await previewShown();
    await gmail.evaluate(() => {
      const second = document.createElement("article");
      second.className = "adn ads";
      second.setAttribute("data-message-id", "second");
      second.innerHTML =
        '<header class="gE"><span class="gD" email="jamie@shop.example">Jamie</span></header><div class="a3s">Second message</div>';
      document.querySelector("main").append(second);
    });
    await gmail.locator("article").nth(1).getByRole("button", { name: "Check this message", exact: true }).click();
    // A click in the Gmail page can close the toolbar popup (it does on Linux with newer Chromium). The test is about
    // switching messages inside the popup, so reopen it and open the preview again for the first message.
    const reopened = await control.evaluate(async () => {
      if (chrome.extension.getViews({ type: "popup" }).length) return false;
      await chrome.action.openPopup();
      return true;
    });
    await control.waitForFunction(
      () => chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector("#message").options.length === 2,
    );
    if (reopened) {
      await popupDoc(control, (doc) => {
        const picker = doc.querySelector("#message");
        picker.selectedIndex = 0;
        picker.dispatchEvent(new doc.defaultView.Event("change"));
      });
      await control.waitForFunction(() => {
        const button = chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector("#ai-open");
        return button && !button.hidden;
      });
      await popupDoc(control, (doc) => {
        doc.querySelector("#ai-open").click();
      });
    }
    await previewShown();
    await popupDoc(control, (doc) => {
      const picker = doc.querySelector("#message");
      picker.selectedIndex = 1;
      picker.dispatchEvent(new doc.defaultView.Event("change"));
    });
    await popupDoc(control, (doc) => {
      const picker = doc.querySelector("#message");
      picker.selectedIndex = 0;
      picker.dispatchEvent(new doc.defaultView.Event("change"));
    });
    assert.equal(await popupDoc(control, (doc) => doc.querySelector("#ai-preview").hidden), true);
    await popupDoc(control, (doc) => {
      doc.querySelector("#ai-open").click();
    });
    await previewShown();
  });
});

test("a popup send while the Gmail tab already runs a review shows that review as loading", async (t) => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    await setBody(gmail);
    const { control, worker } = await connectAndPreview(fixture);
    await control.waitForFunction(
      () => chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector("#ai-preview")?.hidden === false,
    );
    // Every provider answer waits until the test releases it.
    await worker.evaluate(() => {
      const answer = globalThis.fetch;
      globalThis.fetch = async (...args) => {
        const response = await answer(...args);
        await new Promise((resolve) => {
          globalThis.finishReview = resolve;
        });
        return response;
      };
    });
    // The banner's own review starts while the popup's preview is open.
    await gmail.getByRole("button", { name: "Review with AI", exact: true }).click();
    await gmail.getByRole("button", { name: "Send summary for AI review", exact: true }).click();
    await gmail.getByText("Waiting for the AI review…", { exact: true }).waitFor();
    // A click in the Gmail page can close the toolbar popup (it does on Linux with newer Chromium). The case needs the
    // popup's preview to outlive that click, so it cannot be produced there; `staleReply` in tests/ai-panel.test.js
    // covers the reply itself on every platform.
    if ((await control.evaluate(() => chrome.extension.getViews({ type: "popup" }).length)) === 0) {
      await worker.evaluate(() => globalThis.finishReview?.());
      t.skip("The toolbar popup closed when the Gmail page was clicked, as it does on Linux.");
      return;
    }
    await send(control);
    await control.waitForFunction(
      () =>
        chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector('#ai-panel[data-state="loading"]') !==
        null,
    );
    assert.equal(await worker.evaluate(() => requests.length), 1, "The second send was refused.");
    await worker.evaluate(async () => {
      for (let attempt = 0; attempt < 100 && !globalThis.finishReview; attempt++)
        await new Promise((resolve) => setTimeout(resolve, 10));
      globalThis.finishReview();
    });
    await answered(control);
  });
});

test("no surface offers a local excerpt preview: Settings, the popup preview and the Gmail panel", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    await setBody(gmail);
    const { control } = await connectAndPreview(fixture);
    const settingsText = await control.evaluate(() => document.body.innerHTML);
    assert.doesNotMatch(settingsText, /excerpt/iu);
    const popup = await popupDoc(control, (doc) => ({
      hidden: doc.querySelector("#ai-preview").hidden,
      html: doc.body.innerHTML,
    }));
    assert.equal(popup.hidden, false);
    assert.doesNotMatch(popup.html, /excerpt/iu);
    const review = gmail.getByRole("region", { name: "AI second opinion" });
    await gmail.getByRole("button", { name: "Review with AI", exact: true }).click();
    await review.getByRole("heading", { name: "What the AI receives" }).waitFor();
    assert.equal(await review.locator("details").count(), 3, "email preview, what the AI receives, data to send");
    assert.doesNotMatch(await review.evaluate((node) => node.innerHTML), /excerpt/iu);
  });
});

test("an AI low-risk opinion on a Suspicious local result keeps the local warnings visible", async () => {
  await withFixture(async (fixture) => {
    await fixture.gmail.locator("article a").evaluate((anchor) => {
      anchor.href = "https://different.example";
    });
    const { control } = await connectAndPreview(fixture, {
      reply: '{"verdict":"low-risk","reason":"Nothing stands out."}',
    });
    await send(control);
    await control.waitForFunction(() =>
      chrome.extension
        .getViews({ type: "popup" })[0]
        ?.document.querySelector("#ai-opinion")
        ?.textContent.includes("Low risk"),
    );
    assert.equal(await popupDoc(control, (doc) => doc.querySelector(".gpc-label").textContent), "Suspicious");
    assert.match(
      await popupDoc(control, (doc) => doc.querySelector("#ai-opinion").textContent),
      /The local check found warnings\. This opinion doesn’t remove them\./u,
    );
  });
});

test("the popup shows the evidence the AI named as tags under the reason", async () => {
  await withFixture(async (fixture) => {
    const { control } = await connectAndPreview(fixture, {
      reply: JSON.stringify({
        verdict: "suspicious",
        reason: "The link leads elsewhere.",
        evidence: ["link-destination", "request-wording"],
      }),
    });
    await send(control);
    await control.waitForFunction(() =>
      chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector("#ai-opinion .gpc-ai-evidence"),
    );
    const tags = await popupDoc(control, (doc) => {
      const list = doc.querySelector("#ai-opinion .gpc-ai-evidence");
      return {
        label: list.getAttribute("aria-label"),
        lead: list.querySelector(".gpc-ai-evidence-lead").textContent,
        items: [...list.querySelectorAll('[role="listitem"]')].map((item) => item.textContent),
        afterReason: list.previousElementSibling?.className,
      };
    });
    assert.deepEqual(tags, {
      label: "Evidence the AI named",
      lead: "Based on",
      items: ["Link destination", "Request wording"],
      afterReason: "gpc-ai-reason",
    });
  });
});

test("by default the email is included, and Settings can turn that default off", async () => {
  await withFixture(async (fixture) => {
    await setBody(fixture.gmail);
    const { control } = await connectAndPreview(fixture, { includeEmailByDefault: true });
    await control.waitForFunction(() => {
      const doc = chrome.extension.getViews({ type: "popup" })[0]?.document;
      return (
        doc?.querySelector("#ai-include-email").checked &&
        JSON.parse(doc.querySelector("#ai-payload").textContent || "{}").email
      );
    });
    const options = fixture.context.pages().find((page) => page.url().includes("options.html"));
    const setting = options.getByRole("checkbox", { name: "Include the email in AI reviews by default" });
    assert.equal(await setting.isChecked(), true);
    await setting.uncheck();
    assert.equal(
      await options.evaluate(
        async () => (await chrome.storage.local.get("aiIncludeEmailByDefault")).aiIncludeEmailByDefault,
      ),
      false,
    );
  });
});

test("labelled codes are redacted in the previewed email, and the readable preview, the JSON and the request all match", async () => {
  const secretBody =
    "Your verification code 482913 expires soon. Password: Tr0ub4dor&3. Call +1 555 123 4567 if this wasn't you.";
  await withFixture(async (fixture) => {
    await fixture.gmail.locator(".a3s").evaluate((node, text) => {
      node.textContent = text;
    }, secretBody);
    const { control, worker } = await connectAndPreview(fixture);
    await popupDoc(control, (doc) => {
      doc.querySelector("#ai-include-email").click();
    });
    await control.waitForFunction(() =>
      chrome.extension
        .getViews({ type: "popup" })[0]
        ?.document.querySelector("#ai-payload")
        .textContent.includes("[redacted]"),
    );
    const shown = JSON.parse(await payloadText(control));
    assert.equal(
      shown.email.body,
      "Your verification code [redacted] expires soon. Password: [redacted]. Call +1 555 123 4567 if this wasn't you.",
    );
    const readable = await popupDoc(control, (doc) => doc.querySelector(".gpc-email-body")?.textContent ?? "");
    assert.equal(readable, shown.email.body);
    const panel = await popupDoc(control, (doc) => doc.querySelector("#ai-data-fields").textContent);
    assert.match(panel, /Link evidence/u);
    assert.match(panel, /Message signals/u);
    assert.match(
      await popupDoc(control, (doc) => doc.querySelector("#ai-consent").textContent),
      /RedactedLabelled passwords and codes only; other secrets can remain\./u,
    );
    await send(control);
    await answered(control);
    const sent = await worker.evaluate(() => requests[0].body.messages[1].content);
    assert.deepEqual(JSON.parse(sent), shown);
    assert.ok(!sent.includes("482913") && !sent.includes("Tr0ub4dor"));
  });
});

// Sends a message from the content script (its isolated world in the Gmail tab), as the content script would.
// Resolves { replied: true, reply } or { replied: false } when the worker gives no reply.
async function sendAsContentScript(context, gmail, message) {
  const cdp = await context.newCDPSession(gmail);
  const contexts = [];
  cdp.on("Runtime.executionContextCreated", ({ context: created }) => contexts.push(created));
  await cdp.send("Runtime.enable");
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
  const { result } = await cdp.send("Runtime.evaluate", {
    contextId: world.id,
    awaitPromise: true,
    returnByValue: true,
    expression: `chrome.runtime.sendMessage(${JSON.stringify(message)}).then(
      (reply) => ({ replied: reply !== undefined, reply: reply ?? null }),
      () => ({ replied: false }),
    )`,
  });
  await cdp.detach();
  return result.value;
}

test("an AI review request without a valid requestId gets no reply", async () => {
  const snapshot = {
    sender: { name: "PayPal", address: "service@paypa1.example" },
    links: [{ text: "Log in", href: "https://login.evil-site.example/a" }],
    text: "Please confirm your password.",
    attachments: [],
  };
  const payload = buildPayload({ result: analyzeMessage(snapshot), snapshot });
  await withFixture(async ({ gmail, context }) => {
    await gmail.getByRole("button", { name: "Check this message", exact: true }).waitFor();
    const request = (extra) => ({
      type: AI_REVIEW,
      messageId: crypto.randomUUID(),
      connectionId: "c",
      payload,
      includeEmail: false,
      ...extra,
    });
    // The control: a request with a request id is answered (here with an error, as nothing is connected).
    const answered = await sendAsContentScript(context, gmail, request({ requestId: crypto.randomUUID() }));
    assert.equal(answered.replied, true, JSON.stringify(answered));
    for (const extra of [{}, { requestId: "" }, { requestId: 7 }, { requestId: "x".repeat(101) }]) {
      const outcome = await sendAsContentScript(context, gmail, request(extra));
      assert.equal(outcome.replied, false, JSON.stringify(extra).slice(0, 40) + ": " + JSON.stringify(outcome));
    }
    const longest = await sendAsContentScript(context, gmail, request({ requestId: "x".repeat(100) }));
    assert.equal(longest.replied, true, "100 characters is accepted");
  });
});
