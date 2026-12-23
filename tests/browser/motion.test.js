// The Details toggle never moves the top bar, animations play only on a state change, reduced motion turns
// them all off, and a warning is operable the moment it appears.
import assert from "node:assert/strict";
import test from "node:test";
import { connectAndPreview } from "./ai-helpers.js";
import { openExtensionPage, thread, withFixture } from "./harness.js";

// The link leaves for a site that carries the sender's name, so it stays a mismatch after Gmail's DMARC pass is read.
const mismatched = thread.replace("https://support.shop.example/help", "https://shop-account.example/login");
const source = [
  "Received: from relay.shop.example by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
  "Authentication-Results: mx.google.com; spf=pass; dkim=pass; dmarc=pass header.from=shop.example",
  "From: help@shop.example",
  "",
  "Body",
].join("\n");

const boxes = (gmail) =>
  gmail.evaluate(() =>
    Object.fromEntries(
      [
        ["details", ".gpc-details-toggle"],
        ["ai", ".gpc-ai-toggle"],
        ["status", ".gpc-header-button"],
      ].map(([name, selector]) => {
        const { x, y, width, height } = document
          .querySelector((".gpc-banner " + selector).trim())
          .getBoundingClientRect();
        // Page coordinates: collapsing the banner can change the scroll position when the page gets shorter.
        return [name, { x: x + scrollX, y: y + scrollY, width, height }];
      }),
    ),
  );
const settled = (gmail) =>
  gmail.waitForFunction(
    () => document.getAnimations().length === 0 && !document.querySelector(".gpc-banner[data-motion]"),
  );
const bannerAnimations = (gmail) =>
  gmail.evaluate(() =>
    document
      .getAnimations()
      .filter((animation) => animation.effect?.target?.closest?.(".gpc-banner"))
      .map((animation) => animation.animationName ?? "transition"),
  );

test("toggling Details changes nothing in the top bar's size or position", async (t) => {
  await withFixture(async ({ gmail, context }) => {
    await context.route(
      (url) => url.searchParams.get("view") === "om",
      (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: "<pre>" + source + "</pre>" }),
    );
    await connectAndPreview({ gmail, context }, { openPreview: false });
    await gmail.bringToFront();
    const banner = gmail.locator(".gpc-banner");
    await banner.getByRole("button", { name: "Review with AI" }).waitFor();
    await banner.getByRole("button", { name: "Check headers", exact: true }).click();
    await banner.getByRole("button", { name: "Headers retrieved", exact: true }).waitFor();
    const toggle = banner.getByRole("button", { name: "Details", exact: true });
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    await settled(gmail);
    const before = await boxes(gmail);
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    await settled(gmail);
    const collapsed = await boxes(gmail);
    await toggle.click();
    await settled(gmail);
    const reopened = await boxes(gmail);
    t.diagnostic(JSON.stringify({ before, collapsed }));
    assert.deepEqual(collapsed, before);
    assert.deepEqual(reopened, before);
    assert.equal(await toggle.locator("svg.gpc-chevron").getAttribute("aria-hidden"), "true");
    assert.equal(await toggle.getAttribute("aria-controls"), await banner.locator(".gpc-details").getAttribute("id"));
  }, mismatched);
});

test("closed details leave the tab order at once and focus moves to Details", async () => {
  await withFixture(async ({ gmail }) => {
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    const region = gmail.locator(".gpc-banner .gpc-details");
    await region.evaluate((node) => {
      const target = document.createElement("button");
      target.id = "inside";
      target.textContent = "inside";
      node.querySelector(".gpc-report").append(target);
      target.focus();
    });
    await gmail.locator(".gpc-details-toggle").click();
    assert.equal(await region.evaluate((node) => node.inert), true);
    assert.equal(await gmail.evaluate(() => document.activeElement.classList.contains("gpc-details-toggle")), true);
    await gmail.locator("#inside").evaluate((node) => node.focus());
    assert.notEqual(await gmail.evaluate(() => document.activeElement.id), "inside");
  }, mismatched);
});

test("a rescore that keeps the label replays no animation; a label change plays one", async () => {
  await withFixture(
    async ({ gmail }) => {
      const banner = gmail.locator(".gpc-banner");
      await banner.locator(".gpc-label", { hasText: "Suspicious" }).waitFor();
      await banner.locator(".gpc-summary-score", { hasText: "25 / 100" }).waitFor();
      await settled(gmail);
      // A generic greeting adds 3 points: the report repaints, the label stays.
      await gmail.locator(".a3s").evaluate((body) => {
        body.innerHTML = 'Dear customer, read the guide at <a href="https://different.example/login">shop.example</a>.';
      });
      await banner.locator(".gpc-summary-score", { hasText: "28 / 100" }).waitFor();
      assert.deepEqual(await bannerAnimations(gmail), []);
      await settled(gmail);
      await gmail.locator(".a3s").evaluate((body) => {
        body.innerHTML =
          "Your account will be suspended. Act within 24 hours. Please verify your password now. " +
          '<a href="https://evil-site.example/login">paypal.com</a>';
      });
      await banner.locator(".gpc-label", { hasText: "Likely phishing" }).waitFor();
      assert.ok((await bannerAnimations(gmail)).includes("gpc-settle"));
      await settled(gmail);
      // Repainting the same warning, for example after a header update, starts nothing.
      await gmail.locator(".a3s a").evaluate((link) => {
        link.textContent = "paypal.com ";
      });
      await gmail.waitForTimeout(150);
      assert.deepEqual(await bannerAnimations(gmail), []);
    },
    // A warning from the start: a quiet message draws no banner to animate.
    thread.replace("https://support.shop.example/help", "https://different.example/login"),
    { mode: "automatic" },
  );
});

test("reduced motion sets every extension transition and animation to zero", async () => {
  await withFixture(async ({ gmail, context }) => {
    await gmail.emulateMedia({ reducedMotion: "reduce" });
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await gmail.locator(".gpc-banner .gpc-label", { hasText: "Suspicious" }).waitFor();
    await gmail.locator(".gpc-details-toggle").click();
    await gmail.locator("a[data-gpc-flag]").click();
    await gmail.getByRole("alertdialog").waitFor();
    const durations = (page, selectors) =>
      page.evaluate(
        (list) =>
          list.flatMap((selector) =>
            [...document.querySelectorAll(selector)]
              .flatMap((node) => [node, ...node.querySelectorAll("*")])
              .flatMap((node) => {
                const style = getComputedStyle(node);
                return [...style.transitionDuration.split(","), ...style.animationDuration.split(",")]
                  .map((value) => value.trim())
                  .filter((value) => value !== "0s")
                  .map((value) => `${selector}: ${node.className} ${value}`);
              }),
          ),
        selectors,
      );
    assert.deepEqual(await durations(gmail, [".gpc-banner", ".gpc-link-warning"]), []);
    for (const path of ["options.html", "popup.html"]) {
      const page = await openExtensionPage(context, gmail, path);
      await page.emulateMedia({ reducedMotion: "reduce" });
      assert.deepEqual(await durations(page, ["body"]), [], path);
    }
  }, mismatched);
});

test("the click warning can be used in the frame it appears", async () => {
  await withFixture(async ({ gmail }) => {
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await gmail.locator("a[data-gpc-flag]").click();
    const state = await gmail.evaluate(() => {
      const dialog = document.querySelector(".gpc-link-warning");
      const cancel = dialog.querySelector(".gpc-link-cancel");
      const { x, y, width, height } = cancel.getBoundingClientRect();
      return {
        focused: document.activeElement === cancel,
        opacity: getComputedStyle(dialog).opacity,
        hit: document.elementFromPoint(x + width / 2, y + height / 2) === cancel,
      };
    });
    assert.deepEqual(state, { focused: true, opacity: "1", hit: true });
  }, mismatched);
});
