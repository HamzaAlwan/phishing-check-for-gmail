import assert from "node:assert/strict";
import test from "node:test";
import { connectAndPreview, popupDoc } from "./ai-helpers.js";
import { openExtensionPage, thread, withFixture } from "./harness.js";

const headerSource = [
  "Received: from relay.shop.example by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
  "Authentication-Results: mx.google.com; spf=pass; dkim=pass; dmarc=pass",
  "From: help@shop.example",
  "",
  "Fixture body",
].join("\n");

async function holdHeaders(context) {
  const { promise, resolve } = Promise.withResolvers();
  await context.route(
    (url) => url.searchParams.get("view") === "om",
    async (route) => {
      await promise;
      await route.fulfill({ contentType: "message/rfc822", body: headerSource });
    },
  );
  return resolve;
}

test("the Gmail card ends beside its content on wide panes and fills narrow panes", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    await connectAndPreview(fixture, { openPreview: false });
    await gmail.bringToFront();
    await gmail.setViewportSize({ width: 1800, height: 900 });
    await gmail.getByRole("button", { name: "Review with AI", exact: true }).click();
    const bounds = () =>
      gmail.locator(".gpc-banner").evaluate((banner) => {
        const card = banner.getBoundingClientRect();
        const panel = banner.querySelector(".gpc-ai-inline").getBoundingClientRect();
        return {
          cardWidth: card.width,
          paneWidth: banner.parentElement.clientWidth,
          endInset: card.right - panel.right,
        };
      });
    const wide = await bounds();
    assert.ok(wide.cardWidth < wide.paneWidth - 200, "The card stops at its reading width.");
    assert.ok(wide.endInset <= 16, "The panel ends near the card edge.");
    await gmail.setViewportSize({ width: 380, height: 800 });
    const narrow = await bounds();
    assert.equal(narrow.cardWidth, narrow.paneWidth);
    assert.ok(narrow.endInset <= 16);
  });
});

test("inline consent keeps a summary-only choice across a header update and holds Send while headers load", async () => {
  await withFixture(async (fixture) => {
    const { gmail, context } = fixture;
    const { control, worker } = await connectAndPreview(fixture, { includeEmailByDefault: true, openPreview: false });
    const releaseHeaders = await holdHeaders(context);
    await gmail.bringToFront();
    await gmail.getByRole("button", { name: "Review with AI", exact: true }).click();
    const review = gmail.getByRole("region", { name: "AI second opinion" });
    const sharing = review.getByRole("checkbox", { name: "Include full visible email context" });
    await sharing.uncheck();
    try {
      await control.evaluate(() => chrome.storage.sync.set({ mode: "automatic", autoHeaders: true }));
      await review.getByText("Wait for the header check to finish before sending.").waitFor();
      assert.equal(await review.getByRole("button", { name: "Send summary for AI review" }).isEnabled(), false);
      await review.getByText("Data to send (JSON)", { exact: true }).focus();
    } finally {
      releaseHeaders();
    }
    const retry = review.getByRole("button", { name: "Review data again", exact: true });
    await retry.waitFor();
    assert.equal(await retry.evaluate((button) => button === document.activeElement), true);
    await retry.click();
    assert.equal(await sharing.isChecked(), false);
    assert.equal(await worker.evaluate(() => requests.length), 0);
    await review.getByRole("button", { name: "Send summary for AI review" }).click();
    await review.getByText("Uncertain", { exact: true }).waitFor();
    assert.equal(await worker.evaluate(() => JSON.parse(requests[0].body.messages[1].content).email), undefined);
    await control.evaluate(() => chrome.storage.sync.set({ mode: "manual" }));
    await gmail.getByRole("button", { name: "Recheck", exact: true }).click();
    assert.equal(await review.getByText("Uncertain", { exact: true }).isVisible(), true);
  });
});

test("popup explains a header-driven refresh and retains the draft's sharing choice", async () => {
  await withFixture(async (fixture) => {
    const { control } = await connectAndPreview(fixture, { includeEmailByDefault: true });
    const releaseHeaders = await holdHeaders(fixture.context);
    await control.waitForFunction(
      () => chrome.extension.getViews({ type: "popup" })[0]?.document.getElementById("ai-include-email").checked,
    );
    await popupDoc(control, (doc) => {
      doc.getElementById("ai-include-email").click();
      doc.getElementById("ai-include-email").focus();
    });
    try {
      await control.evaluate(() => chrome.storage.sync.set({ mode: "automatic", autoHeaders: true }));
      await control.waitForFunction(
        () => chrome.extension.getViews({ type: "popup" })[0]?.document.getElementById("ai-send").disabled,
      );
    } finally {
      releaseHeaders();
    }
    await control.waitForFunction(() =>
      chrome.extension
        .getViews({ type: "popup" })[0]
        ?.document.getElementById("ai-feedback")
        .textContent.includes("Header results changed"),
    );
    assert.deepEqual(
      await popupDoc(control, (doc) => {
        const activated = doc.activeElement.id;
        doc.getElementById("ai-open").click();
        return { activated, includeEmail: doc.getElementById("ai-include-email").checked };
      }),
      { activated: "ai-open", includeEmail: false },
    );
  });
});

test("a header check distinguishes an interrupted request from a draft that was never sent", async () => {
  await withFixture(async (fixture) => {
    const { gmail, context } = fixture;
    const { worker } = await connectAndPreview(fixture, { openPreview: false });
    await context.route(
      (url) => url.searchParams.get("view") === "om",
      (route) => route.fulfill({ contentType: "message/rfc822", body: headerSource }),
    );
    await worker.evaluate(() => {
      globalThis.fetch = (_url, { signal }) =>
        new Promise((_, reject) => {
          globalThis.startedReview = true;
          signal.addEventListener(
            "abort",
            () => {
              globalThis.canceledReview = true;
              reject(signal.reason);
            },
            { once: true },
          );
        });
    });
    await gmail.bringToFront();
    await gmail.getByRole("button", { name: "Review with AI" }).click();
    const review = gmail.getByRole("region", { name: "AI second opinion" });
    await review.getByRole("button", { name: "Send summary for AI review" }).click();
    await review.getByText("Waiting for the AI review…", { exact: true }).waitFor();
    await worker.evaluate(async () => {
      for (let attempt = 0; attempt < 100 && !globalThis.startedReview; attempt++)
        await new Promise((resolve) => setTimeout(resolve, 10));
    });
    assert.equal(await worker.evaluate(() => globalThis.startedReview), true);
    await gmail.getByRole("button", { name: "Check headers", exact: true }).click();
    await review.getByText(/The message details changed after the review started/u).waitFor();
    await worker.evaluate(async () => {
      for (let attempt = 0; attempt < 100 && !globalThis.canceledReview; attempt++)
        await new Promise((resolve) => setTimeout(resolve, 10));
    });
    assert.equal(await worker.evaluate(() => globalThis.canceledReview), true);
  });
});

test("the verdict card’s entrance respects reduced motion", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    const { worker } = await connectAndPreview(fixture, { openPreview: false });
    await worker.evaluate(() => {
      globalThis.fetch = async () =>
        Response.json({
          choices: [
            {
              finish_reason: "stop",
              message: { content: '{"verdict":"uncertain","reason":"The U.S. account is unverified."}' },
            },
          ],
        });
    });
    await gmail.bringToFront();
    await gmail.emulateMedia({ reducedMotion: "no-preference" });
    await gmail.getByRole("button", { name: "Review with AI", exact: true }).click();
    const review = gmail.getByRole("region", { name: "AI second opinion" });
    await review.getByRole("button", { name: "Send summary for AI review" }).click();
    const verdict = review.locator(".gpc-ai-verdict");
    await verdict.getByText("Uncertain", { exact: true }).waitFor();
    assert.equal(await verdict.evaluate((card) => getComputedStyle(card).animationName), "gpc-verdict-in");
    await gmail.emulateMedia({ reducedMotion: "reduce" });
    // Reduced motion sets the shared motion tokens to zero, so the entrance takes no time.
    assert.equal(await verdict.evaluate((card) => getComputedStyle(card).animationDuration), "0s");
    assert.equal(await review.locator(".gpc-ai-reason").textContent(), "The U.S. account is unverified.");
    // An answer without an evidence list, as from a route that ignores the format, shows no tag list.
    assert.equal(await review.locator(".gpc-ai-evidence").count(), 0);
  });
});

test("Settings saves one field at a time and restores a failed change", async () => {
  await withFixture(async ({ gmail, context }) => {
    const first = await openExtensionPage(context, gmail, "options.html");
    const second = await openExtensionPage(context, gmail, "options.html");
    await first.getByRole("radio", { name: "Automatic", exact: true }).check();
    // On by default: clearing it is the change this page saves.
    await first.getByRole("checkbox", { name: "Check Gmail headers automatically" }).uncheck();
    await second.getByLabel("Sensitivity").selectOption("high");
    await second.getByText("Settings saved.", { exact: true }).waitFor();
    assert.deepEqual(await second.evaluate(() => chrome.storage.sync.get(["mode", "autoHeaders", "sensitivity"])), {
      mode: "automatic",
      autoHeaders: false,
      sensitivity: "high",
    });

    await second.evaluate(() => {
      const sendMessage = chrome.runtime.sendMessage;
      chrome.runtime.sendMessage = (request) =>
        request.type === "save-preferences" ? Promise.resolve(false) : sendMessage(request);
    });
    const sensitivity = second.getByLabel("Sensitivity");
    await sensitivity.selectOption("standard");
    await second.getByText("Could not save the sensitivity.", { exact: false }).waitFor();
    assert.equal(await sensitivity.inputValue(), "high");
  });
});

test("unrelated layout changes leave the thread rollup quiet and theme preference changes repaint it", async () => {
  const page = thread.replace('<html lang="en">', '<html lang="en" style="color-scheme: light dark">').replace(
    "</main>",
    `
    <article class="adn ads" data-message-id="second">
      <header class="gE"><span class="gD" email="sender@second.example">Second sender</span></header>
      <div class="a3s">Second message: <a href="https://different.example/guide">shop.example</a></div>
    </article></main>`,
  );
  await withFixture(
    async ({ gmail }) => {
      await gmail.locator(".gpc-rollup").waitFor();
      assert.equal(await gmail.locator(".gpc-rollup").textContent(), "Phishing check · 2 messages: 1 suspicious");
      const writes = await gmail.evaluate(async () => {
        let count = 0;
        const rollup = document.querySelector(".gpc-rollup");
        const observer = new MutationObserver((mutations) => {
          count += mutations.length;
        });
        observer.observe(rollup, { childList: true });
        document.querySelector("main").classList.add("fixture-layout-change");
        await new Promise((resolve) => setTimeout(resolve, 280));
        observer.disconnect();
        return count;
      });
      assert.equal(writes, 0);
      await gmail.emulateMedia({ colorScheme: "dark" });
      await gmail.locator('.gpc-banner[data-gpc-theme="dark"]:visible').waitFor();
      await gmail.locator('.gpc-rollup[data-gpc-theme="dark"]').waitFor();
    },
    page,
    { mode: "automatic" },
  );
});

test("narrow Settings practice updates its sample verdicts and the forced-color scale stays visible", async () => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "options.html");
    await page.setViewportSize({ width: 320, height: 740 });
    await page.getByRole("button", { name: "Run sample checks" }).click();
    await page.getByText("4 samples checked using Standard sensitivity.").waitFor();
    assert.equal(await page.locator("#practice-results .gpc-label").filter({ hasText: "Suspicious" }).count(), 2);
    await page.getByLabel("Sensitivity").selectOption("high");
    await page.getByText("4 samples checked using High sensitivity.").waitFor();
    assert.equal(
      await page.locator("#practice-results .gpc-label").filter({ hasText: "No strong warning signs" }).count(),
      1,
    );
    await page.emulateMedia({ forcedColors: "active" });
    const styles = await page
      .locator("#practice-results .gpc-scale-track")
      .first()
      .evaluate((track) => ({
        width: document.documentElement.scrollWidth,
        colors: [track, ...track.children].map((node) => getComputedStyle(node).backgroundColor),
      }));
    assert.equal(styles.width, 320);
    assert.equal(new Set(styles.colors).size, 3);
  });
});
