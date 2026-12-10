// The banner summary states the authentication result once: never a sentence and a row that say the same thing.
import assert from "node:assert/strict";
import test from "node:test";
import { openExtensionPage, withFixture } from "./harness.js";
import { popupDoc } from "./ai-helpers.js";

const RECEIVED =
  "Received: from relay.shop.example by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000";
const source = (...lines) => [...lines, "From: help@shop.example", "", "Email body"].join("\n");

async function checkHeaders({ gmail, context }, original) {
  await context.route(
    (url) => url.searchParams.get("view") === "om",
    (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: "<pre>" + original + "</pre>" }),
  );
  await gmail.locator(".gpc-banner").waitFor({ state: "attached" });
  await gmail.getByRole("button", { name: "Check headers", exact: true }).click();
  await gmail.getByRole("button", { name: "Headers retrieved", exact: true }).waitFor();
}

async function openPopup({ gmail, context }) {
  const control = await openExtensionPage(context, gmail, "options.html");
  await gmail.bringToFront();
  await control.evaluate(() => chrome.action.openPopup());
  await control.waitForFunction(
    () => chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector(".gpc-auth-source") !== null,
  );
  return control;
}

test("an unidentified Gmail report is one sentence in the quiet banner, with the full row in the popup", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    // No Received line from Gmail, so the receiver report cannot be identified.
    await checkHeaders(fixture, source("Authentication-Results: mx.google.com; spf=pass; dkim=pass; dmarc=pass"));
    const banner = gmail.locator(".gpc-banner");
    const summary = banner.locator(".gpc-summary");
    await summary
      .getByText("Authentication unavailable: no single Gmail report was found for this message.", {
        exact: true,
      })
      .waitFor();
    assert.equal(await banner.getAttribute("data-collapsed"), "true");
    assert.equal(await summary.getByText("No matching rules.", { exact: true }).count(), 1);
    assert.equal(await banner.locator(".gpc-auth").count(), 0);
    assert.equal(await banner.getByText("Unavailable", { exact: true }).count(), 0);
    assert.equal(await banner.getByText(/single Gmail receiver report/u).count(), 0);
    assert.equal(await banner.getByText("Authentication results unavailable.", { exact: true }).count(), 0);

    const control = await openPopup(fixture);
    const popup = await popupDoc(control, (doc) => ({
      summary: doc.querySelector(".gpc-summary").innerText,
      statuses: [...doc.querySelectorAll(".gpc-auth-methods dd")].map((node) => node.textContent),
      note: doc.querySelector(".gpc-auth > .gpc-note")?.textContent ?? "",
    }));
    assert.match(popup.summary, /Authentication unavailable: no single Gmail report was found for this message\./u);
    assert.deepEqual(popup.statuses, ["Unavailable", "Unavailable", "Unavailable"]);
    assert.equal(popup.note, "No single Gmail report was found in these headers.");
  });
});

test("an identified report whose results cannot be read keeps the short sentence and no row in the quiet banner", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    await checkHeaders(fixture, source(RECEIVED, "Authentication-Results: mx.google.com; arc=none"));
    const banner = gmail.locator(".gpc-banner");
    await banner.locator(".gpc-summary").getByText("Authentication results unavailable.", { exact: true }).waitFor();
    assert.equal(await banner.locator(".gpc-auth").count(), 0);
    assert.equal(await banner.getByText("Unavailable", { exact: true }).count(), 0);
  });
});

test("passing checks in the quiet banner and the low-risk popup are shown once, as the row", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    await checkHeaders(
      fixture,
      source(RECEIVED, "Authentication-Results: mx.google.com; spf=pass; dkim=pass; dmarc=pass"),
    );
    const banner = gmail.locator(".gpc-banner");
    await banner.locator(".gpc-summary .gpc-auth-inline").waitFor();
    assert.equal(await banner.getByText("Pass", { exact: true }).count(), 3);
    assert.equal(await banner.getByText(/^Authentication passed/u).count(), 0);

    const control = await openPopup(fixture);
    const popup = await popupDoc(control, (doc) => ({
      text: doc.querySelector(".gpc-report").innerText,
      statuses: [...doc.querySelectorAll(".gpc-auth-methods dd")].map((node) => node.textContent),
    }));
    assert.deepEqual(popup.statuses, ["Pass", "Pass", "Pass"]);
    assert.doesNotMatch(popup.text, /Authentication passed/u);
  });
});

test("a collapsed warning states which checks failed, and the sentence steps aside while the row is in view", async () => {
  await withFixture(async (fixture) => {
    const { gmail } = fixture;
    await checkHeaders(
      fixture,
      source(
        RECEIVED,
        "Authentication-Results: mx.google.com; spf=fail; dkim=pass; dmarc=fail header.from=shop.example",
        "Reply-To: desk@other.example",
      ),
    );
    const sentence = "Authentication did not pass: SPF Fail, DMARC Fail.";
    const banner = gmail.locator(".gpc-banner");
    await banner.getByText("40 / 100", { exact: true }).waitFor();
    // Open by default: the row is in view, so the summary sentence is not.
    assert.equal(await banner.getAttribute("data-collapsed"), "false");
    await banner.locator(".gpc-details .gpc-auth-methods").waitFor();
    const summarySentence = banner.locator(".gpc-summary").getByText(sentence, { exact: true });
    assert.equal(await summarySentence.isVisible(), false);
    await banner.getByRole("button", { name: "Details", exact: true }).click();
    await summarySentence.waitFor();
    assert.equal(await banner.getAttribute("data-collapsed"), "true");
    await banner.getByRole("button", { name: "Details", exact: true }).click();
    await summarySentence.waitFor({ state: "hidden" });

    const control = await openPopup(fixture);
    const visible = () =>
      popupDoc(
        control,
        (doc, text) => {
          const node = [...doc.querySelectorAll(".gpc-summary-note")].find((item) => item.textContent === text);
          return Boolean(node && node.checkVisibility());
        },
        sentence,
      );
    // The popup folds the findings and the row into a closed Details, so the sentence carries the result.
    assert.equal(await visible(), true);
    await popupDoc(control, (doc) => doc.querySelector(".gpc-findings-details > summary").click());
    await control.waitForFunction(
      () => chrome.extension.getViews({ type: "popup" })[0].document.querySelector(".gpc-findings-details").open,
    );
    assert.equal(await visible(), false);
  });
});
