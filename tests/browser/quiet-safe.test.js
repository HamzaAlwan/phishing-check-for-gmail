import assert from "node:assert/strict";
import test from "node:test";
import { askForCheck, assertSilent, openExtensionPage, thread, withFixture } from "./harness.js";
import { popupDoc } from "./ai-helpers.js";

const source = [
  "Received: from relay.shop.example by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
  "Authentication-Results: mx.google.com; spf=pass; dkim=pass; dmarc=pass header.from=shop.example",
  "From: help@shop.example",
  "Reply-To: desk@shop.example",
  "",
  "Email body",
].join("\n");

test("an opaque tracker shows its coverage warning in the collapsed Gmail banner and the popup", async () => {
  const tracked = thread.replace("https://support.shop.example/help", "https://example.r.us-west-1.awstrack.me/opaque");
  await withFixture(
    async ({ gmail, context, unexpected }) => {
      const banner = gmail.locator(".gpc-banner");
      await assertSilent(banner);

      const control = await openExtensionPage(context, gmail, "options.html");
      await gmail.bringToFront();
      await control.evaluate(() => chrome.action.openPopup());
      await control.waitForFunction(
        () =>
          chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector(".gpc-label")?.textContent ===
          "No strong warning signs",
      );
      assert.match(
        await popupDoc(control, (doc) => doc.querySelector(".gpc-summary").innerText),
        /Link destination unverified/u,
      );

      // Asked for, the banner opens with its details; closed again, the coverage warning stays beside the label.
      await gmail.bringToFront();
      await askForCheck(context);
      await banner.getByRole("button", { name: "Details", exact: true }).click();
      assert.equal(await banner.getAttribute("data-collapsed"), "true");
      assert.equal(await banner.getByText("Link destination unverified", { exact: true }).isVisible(), true);
      await banner.getByText(/Amazon SES click tracking/u).waitFor({ state: "hidden" });
      assert.deepEqual(unexpected, []);
    },
    tracked,
    { mode: null, settings: { autoHeaders: false } },
  );
});

// The headers come from a click on Check headers, so the automatic check is off here.
test("passing authentication and a Reply-To on the sender's own domain show no finding and no points", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      const options = await openExtensionPage(context, gmail, "options.html");
      await options.getByRole("radio", { name: "Automatic", exact: true }).check();
      await options.getByText("Settings saved.", { exact: true }).waitFor();
      await context.route(
        (url) => url.searchParams.get("view") === "om",
        (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: "<pre>" + source + "</pre>" }),
      );
      const banner = gmail.locator(".gpc-banner");
      await assertSilent(banner);
      await askForCheck(context);
      await gmail.getByRole("button", { name: "Check headers", exact: true }).click();
      await gmail.locator(".gpc-auth-source").waitFor({ state: "attached" });
      assert.equal(await banner.locator(".gpc-label").textContent(), "No strong warning signs");
      assert.equal(await banner.locator(".gpc-finding").count(), 0);
      assert.doesNotMatch(await banner.innerText(), /Reply-To|5 \/ 100/u);
      assert.equal(
        await banner.getByRole("button", { name: "Headers retrieved", exact: true }).getAttribute("aria-disabled"),
        "true",
      );
      // With nothing to list there is nothing to fold: the results are in the summary line.
      assert.equal(await banner.getByRole("button", { name: "Details", exact: true }).count(), 0);
      assert.equal(await banner.getByText("Pass", { exact: true }).count(), 3);
    },
    thread,
    { settings: { autoHeaders: false } },
  );
});
