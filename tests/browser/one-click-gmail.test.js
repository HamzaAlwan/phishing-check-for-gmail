import assert from "node:assert/strict";
import test from "node:test";
import { withFixture } from "./harness.js";
import { connectProvider, fakeProviderSettings, turnOnOneClick } from "./ai-helpers.js";

const SEND = "Send for AI review: sends this email to OpenRouter now";
const body = "Act within 24 hours. Please confirm your password: hunter22. Write to secret@example.test.";

// Connects the fake provider and, unless `oneClick` is false, confirms one-click sending in Settings.
async function setUp(fixture, { oneClick = true, reply } = {}) {
  const { gmail } = fixture;
  await gmail
    .locator(".a3s")
    .first()
    .evaluate((node, text) => {
      node.textContent = text;
    }, body);
  const { options, worker } = await fakeProviderSettings(fixture, reply);
  await connectProvider(options);
  if (oneClick) await turnOnOneClick(options);
  await gmail.bringToFront();
  await gmail
    .getByRole("button", { name: oneClick ? SEND : "Review with AI", exact: true })
    .first()
    .waitFor();
  return { options, worker };
}

// Holds every answer until `release()` runs in the worker (see fakeProviderSettings).
const holdRequests = (worker) =>
  worker.evaluate(() => {
    globalThis.hold = true;
  });
const release = (worker) =>
  worker.evaluate(async () => {
    for (let attempt = 0; attempt < 200 && !globalThis.release; attempt++)
      await new Promise((resolve) => setTimeout(resolve, 10));
    const next = globalThis.release;
    globalThis.release = null;
    next();
  });
const requestCount = (worker) => worker.evaluate(() => requests.length);
const started = (worker, count) =>
  worker.evaluate(async (expected) => {
    for (let attempt = 0; attempt < 200 && requests.length < expected; attempt++)
      await new Promise((resolve) => setTimeout(resolve, 10));
    return requests.length;
  }, count);

test("with one-click off, Review with AI opens today's preview and sends nothing", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    const { worker } = await setUp(fixture, { oneClick: false });
    const toggle = gmail.getByRole("button", { name: "Review with AI", exact: true });
    assert.equal(await toggle.getAttribute("title"), null);
    assert.equal(await toggle.getAttribute("aria-label"), null);
    await toggle.click();
    const review = gmail.getByRole("region", { name: "AI second opinion" });
    await review.getByRole("button", { name: "Send email context for AI review" }).waitFor();
    assert.deepEqual(await worker.evaluate(() => requests.map(({ url }) => url)), []);
    assert.equal(await review.getByText("What was sent", { exact: true }).isVisible(), false);
  });
});

test("one click checks an unchecked message, sends exactly one request with the email, and shows what was sent", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    const { options, worker } = await setUp(fixture);
    await holdRequests(worker);
    const toggle = gmail.getByRole("button", { name: SEND, exact: true });
    assert.equal(await toggle.textContent(), "Send for AI review");
    assert.equal(await toggle.getAttribute("title"), "Sends this email to OpenRouter now, without a preview");
    const score = gmail.locator(".gpc-banner").getByText(/^\d+ \/ 100$/u);
    assert.equal(await score.count(), 0, "Manual mode: not checked yet.");
    assert.equal(await requestCount(worker), 0, "Opening the message sends nothing.");
    await toggle.click();
    // Manual mode: the click ran the local check, and its result is on screen while the AI answer is pending.
    await score.waitFor();
    const review = gmail.getByRole("region", { name: "AI second opinion" });
    await review.getByText("Waiting for the AI review…", { exact: true }).waitFor();
    assert.equal(await started(worker, 1), 1);
    const note = review.locator(".gpc-ai-sent > .gpc-ai-hint > span");
    assert.equal(
      await note.textContent(),
      "Sent to OpenRouter without a preview because “Send to the AI in one click” is on.",
    );
    await review.getByRole("button", { name: "Open AI settings", exact: true }).waitFor();
    await review.getByRole("button", { name: "Cancel", exact: true }).waitFor();
    assert.equal(await review.getByText("What was sent", { exact: true }).isVisible(), false);
    const pending = gmail.locator(".gpc-ai-toggle");
    assert.equal(await pending.textContent(), "AI review in progress");
    assert.equal(await pending.getAttribute("aria-disabled"), "true");
    assert.equal(
      await gmail.evaluate(() => document.activeElement.textContent),
      "AI second opinion",
      "Focus moves to the panel's title, as when the preview opens.",
    );
    await release(worker);
    await review.locator(".gpc-ai-verdict").waitFor();
    assert.equal(await requestCount(worker), 1);
    assert.equal(await pending.textContent(), "Hide AI review");
    assert.equal(await pending.getAttribute("aria-disabled"), null);
    assert.equal(await review.getByRole("button", { name: "Cancel", exact: true }).count(), 0);
    const sentPanel = review.locator(".gpc-ai-sent details.gpc-ai-sent-details");
    assert.equal(await sentPanel.evaluate((node) => node.open), false, "What was sent starts closed.");
    await review.getByText("What was sent", { exact: true }).click();
    assert.match(await sentPanel.locator(".gpc-ai-consent").innerText(), /Sends\s+The check summary, plus/u);
    assert.match(await sentPanel.locator(".gpc-ai-consent").innerText(), /To\s+OpenRouter/u);
    assert.match(await sentPanel.locator(".gpc-ai-consent").innerText(), /Redacted\s+Labelled passwords/u);
    await review.getByText("Data sent (JSON)", { exact: true }).click();
    const [first] = await worker.evaluate(() => requests);
    const shown = JSON.parse(await review.getByLabel("Exact message data sent").textContent());
    assert.deepEqual(JSON.parse(first.body.messages[1].content), shown);
    assert.match(shown.email.body, /confirm your password: \[redacted\]/u);
    assert.ok(!first.raw.includes("hunter22"));

    // Byte-identical to the preview flow with the email box ticked, for the same message.
    await options.bringToFront();
    await options.getByRole("checkbox", { name: "Send to the AI in one click" }).click();
    await options.waitForFunction(() => !document.querySelector("#ai-one-click").checked);
    await gmail.bringToFront();
    // Turning it off reaches the open tab without a reload.
    await review.getByRole("button", { name: "Start another AI review" }).click();
    const send = review.getByRole("button", { name: "Send email context for AI review" });
    await send.waitFor();
    assert.equal(await review.getByRole("checkbox", { name: "Include full visible email context" }).isChecked(), true);
    assert.equal(await requestCount(worker), 1, "Off again: the preview opens and nothing is sent.");
    await send.click();
    assert.equal(await started(worker, 2), 2);
    await release(worker);
    const [one, two] = await worker.evaluate(() => requests.map(({ raw }) => raw));
    assert.equal(two, one);
  });
});

test("a double click and a click while pending send once", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    const { worker } = await setUp(fixture);
    await holdRequests(worker);
    await gmail.getByRole("button", { name: SEND, exact: true }).dblclick();
    const review = gmail.getByRole("region", { name: "AI second opinion" });
    await review.getByText("Waiting for the AI review…", { exact: true }).waitFor();
    const pending = gmail.getByRole("button", { name: "AI review in progress", exact: true });
    // Real, trusted activations; force, because the control is aria-disabled while the review runs.
    await pending.click({ force: true });
    await pending.press("Enter");
    await gmail.waitForTimeout(300);
    assert.equal(await started(worker, 1), 1);
    assert.equal(await requestCount(worker), 1);
    assert.equal(await review.isVisible(), true, "The pending control neither sends nor closes the panel.");
    await release(worker);
    await review.locator(".gpc-ai-verdict").waitFor();
    // After the verdict, one more activation sends again.
    await review.getByRole("button", { name: "Start another AI review" }).click();
    assert.equal(await started(worker, 2), 2);
    await release(worker);
    await review.getByRole("button", { name: "Start another AI review" }).waitFor();
    assert.equal(await requestCount(worker), 2);
  });
});

test("Cancel aborts the request, shows no verdict, and a retry is a new click", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    const { worker } = await setUp(fixture);
    await holdRequests(worker);
    await gmail.getByRole("button", { name: SEND, exact: true }).click();
    const review = gmail.getByRole("region", { name: "AI second opinion" });
    assert.equal(await started(worker, 1), 1);
    await review.getByRole("button", { name: "Cancel", exact: true }).click();
    await review.getByText("AI review canceled. The provider may already have received the email.").waitFor();
    assert.equal(
      await worker.evaluate(async () => {
        for (let attempt = 0; attempt < 100 && !globalThis.aborted; attempt++)
          await new Promise((resolve) => setTimeout(resolve, 10));
        return globalThis.aborted;
      }),
      1,
    );
    assert.equal(await review.locator(".gpc-ai-verdict").count(), 0);
    assert.equal(await gmail.evaluate(() => document.activeElement.textContent), "AI second opinion");
    await review.getByText("What was sent", { exact: true }).waitFor();
    await gmail.waitForTimeout(300);
    assert.equal(await requestCount(worker), 1, "Nothing is resent.");
    await review.getByRole("button", { name: "Send for AI review", exact: true }).click();
    assert.equal(await started(worker, 2), 2);
    await release(worker);
    await review.locator(".gpc-ai-verdict").waitFor();
  });
});

test("errors show the existing message and never resend on their own", async () => {
  for (const [name, fetcher, expected] of [
    [
      "rejected credential",
      () => Response.json({ error: { message: "bad key" } }, { status: 401 }),
      /was not accepted|authentication error/u,
    ],
    [
      "offline",
      () => {
        throw new TypeError("Failed to fetch");
      },
      /./u,
    ],
  ]) {
    await withFixture(async (fixture) => {
      const { gmail } = fixture;
      const { worker } = await setUp(fixture);
      await worker.evaluate((source) => {
        globalThis.fail = new Function(`return (${source})`)();
        globalThis.fetch = async (url, init) => {
          requests.push({ url, raw: init.body });
          return globalThis.fail();
        };
      }, fetcher.toString());
      await gmail.getByRole("button", { name: SEND, exact: true }).click();
      const review = gmail.getByRole("region", { name: "AI second opinion" });
      const feedback = review.locator(".gpc-feedback[data-kind='error']");
      await feedback.waitFor();
      assert.match(await feedback.textContent(), expected, name);
      const sent = await requestCount(worker);
      await gmail.waitForTimeout(500);
      assert.equal(await requestCount(worker), sent, `${name}: nothing resent`);
      await review.getByText("What was sent", { exact: true }).waitFor();
      await review.getByRole("button", { name: "Send for AI review", exact: true }).click();
      await gmail.waitForFunction(
        (before) => document.querySelectorAll(".gpc-ai-inline .gpc-feedback[data-kind='error']").length === 1,
        sent,
      );
      assert.ok((await requestCount(worker)) > sent, `${name}: a retry is a new click`);
    });
  }
});

test("a notice set while a review runs shows after the waiting text, and the review's own error replaces it", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    const { worker } = await setUp(fixture);
    await worker.evaluate(() => {
      // Opening Settings fails, and the held review then ends with a rejected credential.
      chrome.tabs.create = async () => {
        throw new Error("blocked");
      };
      globalThis.fetch = async (url, init) => {
        requests.push({ url, raw: init.body });
        await new Promise((resolve) => {
          globalThis.release = resolve;
        });
        return Response.json({ error: { message: "bad key" } }, { status: 401 });
      };
    });
    await gmail.getByRole("button", { name: SEND, exact: true }).click();
    const review = gmail.getByRole("region", { name: "AI second opinion" });
    assert.equal(await started(worker, 1), 1);
    await review.getByRole("button", { name: "Open AI settings", exact: true }).click();
    await gmail.waitForFunction(() =>
      document.querySelector(".gpc-ai-inline .gpc-feedback").textContent.includes("Could not open AI settings"),
    );
    const read = () =>
      gmail.evaluate(() => {
        const panel = document.querySelector(".gpc-ai-inline");
        const feedback = panel.querySelector(".gpc-feedback");
        return {
          kind: feedback.dataset.kind,
          text: feedback.textContent,
          busy: panel.querySelector(".gpc-ai-opinion").getAttribute("aria-busy"),
        };
      });
    const during = await read();
    const cancelShown = await review.getByRole("button", { name: "Cancel", exact: true }).isVisible();
    await release(worker);
    await gmail.waitForFunction(
      () => document.querySelector(".gpc-ai-inline .gpc-ai-opinion").getAttribute("aria-busy") === "false",
    );
    const after = await read();
    assert.deepEqual(
      {
        during,
        cancelShown,
        afterKind: after.kind,
        afterOwnText: /was not accepted|authentication error/iu.test(after.text),
      },
      {
        during: {
          kind: "loading",
          text: "Waiting for the AI review… Could not open AI settings. Open Settings from the extension toolbar.",
          busy: "true",
        },
        cancelShown: true,
        afterKind: "error",
        afterOwnText: true,
      },
    );
  });
});

test("the header-pending notice goes away when the header check ends", async () => {
  await withFixture(async (fixture) => {
    const { gmail, context } = fixture;
    await setUp(fixture);
    let releaseHeaders;
    const held = new Promise((resolve) => {
      releaseHeaders = resolve;
    });
    await context.route(
      (url) => url.searchParams.get("view") === "om",
      async (route) => {
        await held;
        await route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: "<pre>From: help@shop.example\n\nBody</pre>",
        });
      },
    );
    const banner = gmail.locator(".gpc-banner").first();
    await banner.locator(".gpc-header-button").click();
    await gmail.waitForFunction(() => !document.querySelector(".gpc-header-mark").hidden);
    await gmail.getByRole("button", { name: SEND, exact: true }).first().click();
    const review = gmail.getByRole("region", { name: "AI second opinion" });
    await review.getByText("Wait for the header check to finish before sending.", { exact: true }).waitFor();
    releaseHeaders();
    await gmail.waitForFunction(() => document.querySelector(".gpc-header-mark").hidden);
    assert.equal(await review.locator(".gpc-feedback").textContent(), "");
  });
});

test("a missing provider permission sends nothing and says so", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    const { worker } = await setUp(fixture);
    await worker.evaluate(() => {
      chrome.permissions.contains = async () => false;
    });
    await gmail.getByRole("button", { name: SEND, exact: true }).click();
    const review = gmail.getByRole("region", { name: "AI second opinion" });
    await review.getByText("The AI connection changed. Check Settings and open a fresh preview.").waitFor();
    assert.equal(await requestCount(worker), 0);
  });
});

test("changed message details and navigation cancel a pending one-click review", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    const { worker } = await setUp(fixture);
    await holdRequests(worker);
    await gmail.getByRole("button", { name: SEND, exact: true }).click();
    const review = gmail.getByRole("region", { name: "AI second opinion" });
    assert.equal(await started(worker, 1), 1);
    await gmail
      .locator(".a3s")
      .first()
      .evaluate((node) => {
        node.textContent = "A different body arrived. Pay the invoice today.";
      });
    await review.getByText(/The message details changed after the review started/u).waitFor();
    assert.equal(
      await worker.evaluate(async () => {
        for (let attempt = 0; attempt < 100 && !globalThis.aborted; attempt++)
          await new Promise((resolve) => setTimeout(resolve, 10));
        return globalThis.aborted;
      }),
      1,
    );
    assert.equal(await review.locator(".gpc-ai-verdict").count(), 0);
    assert.equal(await review.getByText("What was sent", { exact: true }).isVisible(), false);
    // A new click sends the updated message; navigating away then cancels it.
    await review.getByRole("button", { name: "Send for AI review", exact: true }).click();
    assert.equal(await started(worker, 2), 2);
    await gmail.evaluate(() => {
      document.querySelector("article").remove();
      location.hash = "#inbox";
    });
    assert.equal(
      await worker.evaluate(async () => {
        for (let attempt = 0; attempt < 200 && globalThis.aborted < 2; attempt++)
          await new Promise((resolve) => setTimeout(resolve, 10));
        return globalThis.aborted;
      }),
      2,
    );
    assert.equal(await requestCount(worker), 2);
  });
});

test("in a thread each button sends its own message only, and only when clicked", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    await gmail.evaluate(() => {
      const second = document.createElement("article");
      second.className = "adn ads";
      second.setAttribute("data-message-id", "second");
      second.innerHTML =
        '<header class="gE"><span class="gD" email="test@second.example">Second sender</span></header><div class="a3s">Second message</div>';
      document.querySelector("main").append(second);
    });
    const { worker } = await setUp(fixture);
    await gmail.getByRole("button", { name: SEND, exact: true }).nth(1).waitFor();
    await gmail.waitForTimeout(300);
    assert.equal(await requestCount(worker), 0, "Opening a thread never sends anything.");
    await gmail.locator("article").nth(1).getByRole("button", { name: SEND, exact: true }).click();
    await gmail.locator("article").nth(1).locator(".gpc-ai-verdict").waitFor();
    const sent = await worker.evaluate(() => requests.map(({ body }) => JSON.parse(body.messages[1].content)));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].sender.domain, "second.example");
    assert.equal(sent[0].email.body, "Second message");
    assert.equal(await gmail.locator("article").first().locator(".gpc-ai-inline:not([hidden])").count(), 0);
  });
});

test("a message opened after the connection is known names the one-click send before any check", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    const { worker } = await setUp(fixture);
    await gmail.evaluate(() => {
      const later = document.createElement("article");
      later.className = "adn ads";
      later.setAttribute("data-message-id", "later");
      later.innerHTML =
        '<header class="gE"><span class="gD" email="test@later.example">Later sender</span></header><div class="a3s">Later message</div>';
      document.querySelector("main").append(later);
    });
    const banner = gmail.locator("article").nth(1).locator(".gpc-banner");
    await banner.waitFor();
    const toggle = banner.locator(".gpc-ai-toggle");
    // Manual mode: nothing is checked yet, so no repaint after a score has run.
    assert.equal(await banner.getByText(/^\d+ \/ 100$/u).count(), 0);
    assert.deepEqual(
      await toggle.evaluate((node) => [node.textContent, node.getAttribute("aria-label"), node.getAttribute("title")]),
      ["Send for AI review", SEND, "Sends this email to OpenRouter now, without a preview"],
    );
    assert.equal(await requestCount(worker), 0);
  });
});

test("the label fits the top bar, the panel animates like the preview, and the new text meets contrast", async () => {
  await withFixture(
    async (fixture) => {
      const { gmail } = fixture;
      const { options } = await setUp(fixture, { oneClick: false });
      await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
      const box = (selector) =>
        gmail.locator(selector).evaluate((node) => {
          const { x, y, width, height } = node.getBoundingClientRect();
          return { x, y, width, height };
        });
      const geometry = {};
      for (const width of [1280, 400]) {
        await gmail.setViewportSize({ width, height: 900 });
        geometry[width] = {
          heading: (await box(".gpc-banner-heading")).height,
          check: await box(".gpc-header-button"),
          toggleTop: (await box(".gpc-ai-toggle")).y,
        };
      }
      await options.bringToFront();
      await turnOnOneClick(options);
      await gmail.bringToFront();
      await gmail.getByRole("button", { name: SEND, exact: true }).waitFor();
      for (const width of [1280, 400]) {
        await gmail.setViewportSize({ width, height: 900 });
        assert.equal((await box(".gpc-banner-heading")).height, geometry[width].heading, `${width}: no wrap`);
        // The longer label may shift its row sideways, as "Hide AI review" does today, but never onto another line.
        const check = await box(".gpc-header-button");
        assert.equal(check.y, geometry[width].check.y, `${width}: neighbours stay on their row`);
        assert.equal(check.height, geometry[width].check.height);
        assert.equal((await box(".gpc-ai-toggle")).y, geometry[width].toggleTop);
        assert.equal(
          await gmail.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
          true,
        );
      }
      // The panel opens with the preview's own transition, and none under reduced motion.
      await gmail.getByRole("button", { name: SEND, exact: true }).click();
      const region = gmail.locator(".gpc-ai-region");
      assert.match(await region.evaluate((node) => getComputedStyle(node).transitionProperty), /grid-template-rows/u);
      assert.notEqual(await region.evaluate((node) => getComputedStyle(node).transitionDuration), "0s");
      await gmail.locator(".gpc-ai-verdict").waitFor();
      await gmail.emulateMedia({ reducedMotion: "reduce" });
      assert.equal(
        await region.evaluate((node) => parseFloat(getComputedStyle(node).transitionDuration)),
        0,
        "Reduced motion: no transition.",
      );
      // The sent line and its Settings link meet 4.5:1 in both themes.
      const { installContrast, contrastOf, paintGmailTheme } = await import("./contrast.js");
      await installContrast(gmail);
      for (const dark of [false, true]) {
        await paintGmailTheme(gmail, dark);
        for (const selector of [".gpc-ai-sent > .gpc-ai-hint > span", ".gpc-ai-sent .gpc-text-button"]) {
          const ratio = await contrastOf(gmail, selector);
          assert.ok(ratio >= 4.5, `${dark ? "dark" : "light"} ${selector}: ${ratio}`);
        }
        const target = await box(".gpc-ai-sent .gpc-text-button");
        assert.ok(target.height >= 24, "24px target");
      }
    },
    undefined,
    { aiMotion: true },
  );
});

test("a canceled review can be sent again at once", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    const { worker } = await setUp(fixture);
    // A provider that keeps each request open even after an abort, so the canceled review is still unwinding when
    // the second one is sent.
    await worker.evaluate(() => {
      globalThis.releases = [];
      globalThis.fetch = async (url, init) => {
        requests.push({ url, body: JSON.parse(init.body), raw: init.body });
        await new Promise((resolve) => globalThis.releases.push(resolve));
        const content = JSON.stringify({ verdict: "uncertain", reason: "The local findings lack enough context." });
        return Response.json({ choices: [{ finish_reason: "stop", message: { content } }] });
      };
    });
    await gmail.getByRole("button", { name: SEND, exact: true }).click();
    const review = gmail.getByRole("region", { name: "AI second opinion" });
    assert.equal(await started(worker, 1), 1);
    await review.getByRole("button", { name: "Cancel", exact: true }).click();
    await review.getByText("AI review canceled. The provider may already have received the email.").waitFor();
    await review.getByRole("button", { name: "Send for AI review", exact: true }).click();
    assert.equal(await started(worker, 2), 2, "one new provider request");
    await worker.evaluate(() => globalThis.releases[1]());
    await review.locator(".gpc-ai-verdict").waitFor();
    await worker.evaluate(() => globalThis.releases[0]());
    await gmail.waitForTimeout(300);
    assert.equal(await requestCount(worker), 2);
    assert.equal(await gmail.getByText(/already in progress/u).count(), 0);
  });
});
