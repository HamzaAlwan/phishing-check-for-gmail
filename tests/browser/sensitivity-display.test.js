import assert from "node:assert/strict";
import test from "node:test";
import { openExtensionPage, withFixture } from "./harness.js";

const source = [
  "Received: from relay.shop.example by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
  "Authentication-Results: mx.google.com; spf=pass; dkim=pass; dmarc=pass header.from=shop.example",
  "From: help@shop.example",
  "",
  "Email body",
].join("\n");

// F5: a sensitivity change that leaves the label as it was must still update the thresholds the banner shows,
// without fetching headers again.
test("switching sensitivity updates the banner's thresholds even when the label stays the same", async () => {
  await withFixture(async ({ gmail, context }) => {
    let headerRequests = 0;
    await context.route(
      (url) => url.searchParams.get("view") === "om",
      (route) => {
        headerRequests++;
        return route.fulfill({ contentType: "text/html; charset=utf-8", body: "<pre>" + source + "</pre>" });
      },
    );
    await gmail.locator(".a3s a").evaluate((link) => {
      // A site that carries the sender's name: still a mismatch once Gmail's DMARC pass is read.
      link.href = "https://shop-account.example/login";
    });
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    const banner = gmail.locator(".gpc-banner");
    await banner.locator(".gpc-label").getByText("Suspicious", { exact: true }).waitFor();
    await gmail.getByRole("button", { name: "Check headers", exact: true }).click();
    await gmail.getByRole("button", { name: "Headers retrieved", exact: true }).waitFor();
    assert.equal(headerRequests, 1);
    const score = await banner.locator(".gpc-score").textContent();
    await banner
      .locator(".gpc-score-summary", { hasText: "Suspicious from 25 · Likely phishing from 65" })
      .first()
      .waitFor({ state: "attached" });

    const options = await openExtensionPage(context, gmail, "options.html");
    await options.getByLabel("Sensitivity").selectOption("high");
    await options.getByText("Settings saved.", { exact: true }).waitFor();
    await banner
      .locator(".gpc-score-summary", { hasText: "Suspicious from 15 · Likely phishing from 55" })
      .first()
      .waitFor({ state: "attached" });
    assert.equal(
      await banner.locator(".gpc-score-summary", { hasText: "Suspicious from 25 · Likely phishing from 65" }).count(),
      0,
    );
    assert.equal(await banner.locator(".gpc-label").textContent(), "Suspicious");
    assert.equal(await banner.locator(".gpc-score").textContent(), score);
    assert.equal(await gmail.getByRole("button", { name: "Headers retrieved", exact: true }).count(), 1);
    assert.equal(headerRequests, 1, "headers were fetched again");
  });
});
