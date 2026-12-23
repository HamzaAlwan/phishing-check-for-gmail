import assert from "node:assert/strict";
import test from "node:test";
import { QUIET_LABEL, assertSilent, openExtensionPage, thread, withFixture } from "./harness.js";

test("a fresh install scores the open message without any click", async () => {
  await withFixture(
    async ({ gmail }) => {
      const mail = gmail.locator("article");
      await assertSilent(mail.locator(".gpc-banner"));
      assert.equal(await mail.getByText("Not checked", { exact: true }).count(), 0);
      assert.equal(await mail.getByRole("button", { name: "Check this message", exact: true }).isVisible(), false);
    },
    thread,
    { mode: null },
  );
});

test("a quiet result gets its banner when the mode changes to Manual, and loses it again in Automatic", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      const banner = gmail.locator(".gpc-banner");
      await assertSilent(banner);
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
      await worker.evaluate(() => chrome.storage.sync.set({ mode: "manual" }));
      await banner.getByRole("button", { name: "Recheck", exact: true }).waitFor();
      assert.equal(await banner.getByText(QUIET_LABEL, { exact: true }).isVisible(), true);
      await worker.evaluate(() => chrome.storage.sync.set({ mode: "automatic" }));
      await banner.waitFor({ state: "hidden" });
    },
    thread,
    { mode: null },
  );
});

// The thread fixture's sender, with Gmail's report of a passing check.
const source = [
  "Received: from relay.shop.example by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
  "Authentication-Results: mx.google.com; spf=pass; dkim=pass; dmarc=pass header.from=shop.example",
  "From: help@shop.example",
  "",
  "Body",
].join("\n");

// Counts the requests for Gmail's original and answers them with `source`.
async function serveOriginal(context) {
  const reads = [];
  await context.route(
    (url) => ["om", "att"].includes(url.searchParams.get("view")),
    (route) => {
      reads.push(route.request().url());
      return route.fulfill({ contentType: "text/html; charset=utf-8", body: "<pre>" + source + "</pre>" });
    },
  );
  return reads;
}

test("a fresh install shows Automatic selected and the header check on in Settings", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      const options = await openExtensionPage(context, gmail, "options.html");
      await options.waitForFunction(() => !document.querySelector("#preferences").disabled);
      assert.equal(await options.getByRole("radio", { name: "Automatic" }).isChecked(), true);
      assert.equal(await options.getByRole("radio", { name: "Manual" }).isChecked(), false);
      assert.equal(await options.getByLabel("Check Gmail headers automatically").isChecked(), true);
      assert.equal(await options.getByLabel("Only when the result could depend on them").isChecked(), false);
    },
    thread,
    { mode: null },
  );
});

test("a fresh install reads the opened message's authentication from Gmail without a click, once", async () => {
  await withFixture(
    async ({ gmail, context, unexpected }) => {
      // The first load's automatic check started before the route below existed, and the harness refused it. Let it
      // end, then load the page again with the route in place.
      const first = gmail.locator(".gpc-banner .gpc-header-button");
      await first.waitFor({ state: "attached" });
      await gmail.waitForFunction(
        () => document.querySelector(".gpc-banner .gpc-header-button").getAttribute("aria-disabled") !== "true",
      );
      assert.ok(
        unexpected.every((url) => /[?&]view=(?:om|att)(?:&|$)/u.test(url)),
        unexpected.join(" "),
      );
      unexpected.length = 0;
      const reads = await serveOriginal(context);
      await gmail.reload();
      const banner = gmail.locator(".gpc-banner");
      await banner.getByText("From Gmail", { exact: true }).waitFor({ state: "attached" });
      await banner.locator(".gpc-header-button", { hasText: "Headers retrieved" }).waitFor({ state: "attached" });
      await assertSilent(banner);
      assert.equal(await banner.getByText("Authentication was not checked.", { exact: true }).count(), 0);
      await gmail.waitForTimeout(500);
      assert.equal(reads.length, 1, reads.join(" "));
      assert.match(reads[0], /^https:\/\/mail\.google\.com\/mail\/u\/0\/\?/u);
      assert.deepEqual(unexpected, []);
    },
    thread,
    { mode: null },
  );
});

test("a stored choice to turn the header check off is kept: no request for the original", async () => {
  await withFixture(
    async ({ gmail, context, unexpected }) => {
      const reads = await serveOriginal(context);
      await gmail.reload();
      const banner = gmail.locator(".gpc-banner");
      await assertSilent(banner);
      await banner.getByText("Authentication was not checked.", { exact: true }).waitFor({ state: "attached" });
      await gmail.waitForTimeout(500);
      assert.deepEqual(reads, []);
      assert.equal(await banner.locator("button", { hasText: /^Check headers$/u }).count(), 1);
      assert.deepEqual(unexpected, []);
    },
    thread,
    { mode: "automatic", settings: { autoHeaders: false } },
  );
});

test("Manual mode requests no original before the user asks, even with the header check on", async () => {
  await withFixture(
    async ({ gmail, context, unexpected }) => {
      const reads = await serveOriginal(context);
      await gmail.reload();
      const banner = gmail.locator(".gpc-banner");
      await banner.getByText("Not checked", { exact: true }).waitFor();
      await gmail.waitForTimeout(500);
      assert.deepEqual(reads, [], "nothing before a check");
      await banner.getByRole("button", { name: "Check this message", exact: true }).click();
      await banner.getByText(/^(No strong warning signs|Suspicious|Likely phishing)$/u).waitFor();
      await gmail.waitForTimeout(500);
      assert.deepEqual(reads, [], "a local check the user asked for starts no header fetch either");
      await banner.getByRole("button", { name: "Check headers", exact: true }).click();
      await banner.getByRole("button", { name: "Headers retrieved", exact: true }).waitFor();
      assert.equal(reads.length, 1);
      assert.deepEqual(unexpected, []);
    },
    thread,
    { mode: "manual" },
  );
});
