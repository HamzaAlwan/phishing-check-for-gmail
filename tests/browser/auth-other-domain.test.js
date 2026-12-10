// Mail whose checks passed only for a mailing service's domain (Gmail's "via" note) says so in one sentence and one
// zero-point finding under Authentication, and keeps its low-risk label.
import assert from "node:assert/strict";
import test from "node:test";
import { withFixture } from "./harness.js";

const original = [
  "Received: from out.sendservice.example by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
  "Authentication-Results: mx.google.com; dkim=pass header.i=@sendservice.example header.s=s1 header.b=X; " +
    "spf=pass (google.com: domain of bounces+1-a=b.example@sendservice.example designates 192.0.2.1 as permitted sender) " +
    'smtp.mailfrom="bounces+1-a=b.example@sendservice.example"',
  "From: help@shop.example",
  "",
  "Email body",
].join("\n");

test("checks that passed only for another domain are one sentence in the collapsed banner and a finding in Details", async () => {
  await withFixture(async ({ gmail, context }) => {
    await context.route(
      (url) => url.searchParams.get("view") === "om",
      (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: "<pre>" + original + "</pre>" }),
    );
    const banner = gmail.locator(".gpc-banner");
    await banner.waitFor({ state: "attached" });
    await gmail.getByRole("button", { name: "Check headers", exact: true }).click();
    await gmail.getByRole("button", { name: "Headers retrieved", exact: true }).waitFor();

    const summary = banner.locator(".gpc-summary");
    await summary
      .getByText("Authentication passed for sendservice.example, not for shop.example.", { exact: true })
      .waitFor();
    assert.equal(await banner.getAttribute("data-collapsed"), "true");
    assert.equal(await banner.locator(".gpc-label").textContent(), "Low risk in available checks");
    assert.equal(await summary.getByText("No matching rules.", { exact: true }).count(), 0);

    await banner.getByRole("button", { name: "Details", exact: true }).click();
    const block = banner.locator(".gpc-details .gpc-group-block", {
      has: gmail.locator(".gpc-group", { hasText: "Authentication" }),
    });
    await block
      .getByText(
        "SPF and DKIM passed for sendservice.example, not for shop.example. A mailing service may have sent this email for the sender. These results do not confirm the From address.",
        { exact: true },
      )
      .waitFor();
    assert.match(await block.locator(".gpc-why").first().textContent(), /“via”/u);
    assert.deepEqual(await block.locator(".gpc-auth-methods dd").allTextContents(), ["Pass", "Pass", "Unavailable"]);
    assert.equal(await banner.locator(".gpc-label").textContent(), "Low risk in available checks");
  });
});
