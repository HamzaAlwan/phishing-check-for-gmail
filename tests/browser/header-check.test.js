// After Check headers, focus stays on the button, the status is not drawn a second time, and nothing in the
// top bar moves.
import assert from "node:assert/strict";
import test from "node:test";
import { askForCheck, assertSilent, thread, withFixture } from "./harness.js";

const source = [
  "Received: from relay.shop.example by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
  "Authentication-Results: mx.google.com; spf=pass; dkim=pass; dmarc=pass header.from=shop.example",
  "From: help@shop.example",
  "",
  "Body",
].join("\n");

test("checking headers keeps focus on the button and shows Headers retrieved once, with no jump", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      let release;
      const held = new Promise((resolve) => {
        release = resolve;
      });
      await context.route(
        (url) => url.searchParams.get("view") === "om",
        async (route) => {
          await held;
          await route.fulfill({ contentType: "text/html; charset=utf-8", body: "<pre>" + source + "</pre>" });
        },
      );
      const banner = gmail.locator(".gpc-banner");
      await assertSilent(banner);
      await askForCheck(context);
      await banner.locator(".gpc-label").waitFor();
      // The banner's opening motion ends before the label's place is noted.
      await gmail.waitForFunction(() => document.getAnimations().length === 0);
      const labelTop = () =>
        banner.locator(".gpc-label").evaluate((node) => Math.round(node.getBoundingClientRect().top));
      const before = await labelTop();
      const button = banner.locator(".gpc-header-button");
      await button.focus();
      await gmail.keyboard.press("Enter");
      await gmail.waitForFunction(
        () => document.querySelector(".gpc-header-button").getAttribute("aria-disabled") === "true",
      );
      assert.equal(
        await gmail.evaluate(() => document.activeElement.classList.contains("gpc-header-button")),
        true,
        "focus stays while loading",
      );
      // Activation is ignored while the check runs.
      await gmail.keyboard.press("Enter");
      release();
      await banner.getByRole("button", { name: "Headers retrieved", exact: true }).waitFor();
      await gmail.waitForFunction(() => document.getAnimations().length === 0);
      const state = await gmail.evaluate(() => ({
        focused: document.activeElement.textContent,
        visibleRetrieved: [...document.querySelectorAll(".gpc-banner *")].filter(
          (node) =>
            node.childElementCount === 0 &&
            /Headers retrieved/u.test(node.textContent) &&
            node.getBoundingClientRect().width > 1,
        ).length,
      }));
      assert.equal(state.focused, "Headers retrieved");
      assert.equal(state.visibleRetrieved, 1, "the words are drawn once");
      assert.equal(await labelTop(), before, "the label does not move");
    },
    thread,
    // The check here is the one the user starts, so the automatic one is off.
    { mode: "automatic", settings: { autoHeaders: false } },
  );
});

// On by default, the automatic check runs for every opened message, so a failure must not alarm on each of them.
test("a failed automatic header check stays calm; a failed check the user asked for says why and offers the import", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      let reads = 0;
      // Calm: the failure brings no banner onto a quiet message.
      await context.route(
        (url) => ["om", "att"].includes(url.searchParams.get("view")),
        (route) => {
          reads++;
          return route.fulfill({ status: 403 });
        },
      );
      await gmail.reload();
      const banner = gmail.locator(".gpc-banner");
      const button = banner.locator(".gpc-header-button");
      await button.waitFor({ state: "attached" });
      await gmail.waitForFunction(
        () => document.querySelector(".gpc-banner .gpc-header-button").getAttribute("aria-disabled") !== "true",
      );
      assert.ok(reads > 0, "the automatic check asked Gmail");
      await banner.getByText("Authentication was not checked.", { exact: true }).waitFor({ state: "attached" });
      await assertSilent(banner);
      assert.equal(await button.textContent(), "Check headers");
      assert.equal(await banner.locator(".gpc-feedback").textContent(), "");
      await askForCheck(context);
      await button.waitFor();
      assert.equal(await banner.getByRole("button", { name: "Import Gmail headers", exact: true }).isVisible(), false);

      await button.click();
      await banner
        .getByText(
          "Gmail denied access to the original. Use More → Show original in Gmail, then choose Import Gmail headers.",
          { exact: true },
        )
        .waitFor();
      assert.equal(await banner.getByRole("button", { name: "Import Gmail headers", exact: true }).isVisible(), true);
    },
    thread,
    { mode: "automatic" },
  );
});

// Link text that names only the sender, over another site: Suspicious until Gmail's report confirms the sender.
const senderNamed = thread.replace("https://support.shop.example/help", "https://different.example/guide");
const serveOriginal = (context) =>
  context.route(
    (url) => url.searchParams.get("view") === "om",
    (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: "<pre>" + source + "</pre>" }),
  );
const NOT_CHECKED = "Not checked: attachment contents, the pages behind links, and text inside images.";

test("a warning that a header check the reader started clears stays on screen, with the focus on the button", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      await serveOriginal(context);
      const banner = gmail.locator(".gpc-banner");
      await banner.locator(".gpc-label", { hasText: "Suspicious" }).waitFor();
      await banner.locator(".gpc-header-button").focus();
      await gmail.keyboard.press("Enter");
      await banner.locator(".gpc-label", { hasText: "No strong warning signs" }).waitFor();
      await banner.getByRole("button", { name: "Headers retrieved", exact: true }).waitFor();
      assert.equal(await banner.isVisible(), true, "the banner the reader was using stays");
      assert.equal(await gmail.evaluate(() => document.activeElement.textContent), "Headers retrieved");
      assert.equal(await banner.getByText(NOT_CHECKED, { exact: true }).isVisible(), true);
      assert.equal(await banner.locator(".gpc-summary-score").count(), 0, "no score beside a result without a warning");
    },
    senderNamed,
    { mode: "automatic", settings: { autoHeaders: false } },
  );
});

test("a warning that the automatic header check clears stays on screen, so the reader sees why it went", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      let release;
      const held = new Promise((resolve) => {
        release = resolve;
      });
      await context.route(
        (url) => url.searchParams.get("view") === "om",
        async (route) => {
          await held;
          await route.fulfill({ contentType: "text/html; charset=utf-8", body: "<pre>" + source + "</pre>" });
        },
      );
      await gmail.reload();
      const banner = gmail.locator(".gpc-banner");
      await banner.locator(".gpc-label", { hasText: "Suspicious" }).waitFor();
      release();
      await banner.locator(".gpc-label", { hasText: "No strong warning signs" }).waitFor();
      assert.equal(await banner.isVisible(), true);
      assert.equal(await banner.getByText(NOT_CHECKED, { exact: true }).isVisible(), true);
    },
    senderNamed,
    { mode: "automatic" },
  );
});
