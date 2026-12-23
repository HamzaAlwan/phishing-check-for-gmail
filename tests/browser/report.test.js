import assert from "node:assert/strict";
import test from "node:test";
import { askForCheck, assertSilent, openExtensionPage, thread, withFixture } from "./harness.js";
import { whyFor } from "../../src/ui/guidance.js";

const mismatched = thread.replace("https://support.shop.example/help", "https://different.example/login");
const check = (gmail) => gmail.getByRole("button", { name: "Check this message", exact: true });

async function popupDocument(context, gmail) {
  const control = await openExtensionPage(context, gmail, "popup.html");
  await gmail.bringToFront();
  await control.evaluate(() => chrome.action.openPopup());
  await control.waitForFunction(
    () =>
      chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector(".gpc-label")?.textContent ===
      "Suspicious",
  );
  return control;
}

const inPopup = (control, fn) => control.evaluate(`(${fn})(chrome.extension.getViews({ type: "popup" })[0].document)`);

test("findings show their points at the end of the line and their reason as visible text", async () => {
  await withFixture(async ({ gmail, context }) => {
    await check(gmail).click();
    const control = await popupDocument(context, gmail);
    const state = await inPopup(control, (document) => ({
      text: document.querySelector(".gpc-finding")?.textContent ?? "",
      titled: document.querySelectorAll(".gpc-findings [title]").length,
    }));
    assert.match(state.text, /different\.example \+25/u);
    assert.doesNotMatch(state.text, /Rule weight/u);
    assert.ok(state.text.includes(whyFor("link-domain-mismatch")));
    assert.equal(state.titled, 0);
  }, mismatched);
});

test("the link finding compares the displayed text and destination in one row", async () => {
  await withFixture(async ({ gmail, context }) => {
    await check(gmail).click();
    const control = await popupDocument(context, gmail);
    const state = await inPopup(control, (document) => ({
      comparison: document.querySelector(".gpc-link-comparison")?.textContent,
      count: document.querySelectorAll(".gpc-link-comparison").length,
    }));
    assert.equal(state.comparison, "Link text shop.example · Destination different.example");
    assert.equal(state.count, 1);
  }, mismatched);
});

async function automatic(context, gmail) {
  const options = await openExtensionPage(context, gmail, "options.html");
  await options.getByRole("radio", { name: "Automatic", exact: true }).check();
  await options.getByText("Settings saved.", { exact: true }).waitFor();
  await gmail.locator(".gpc-banner[data-collapsed='true']").waitFor({ state: "attached" });
}

test("a Safe result in Automatic mode draws no banner; asked for, it is two short lines", async () => {
  await withFixture(async ({ gmail, context }) => {
    await automatic(context, gmail);
    const banner = gmail.locator(".gpc-banner");
    await assertSilent(banner);
    await askForCheck(context);
    await gmail.getByText("Authentication was not checked.", { exact: true }).waitFor();
    assert.equal(await banner.getByRole("button", { name: "Details", exact: true }).isVisible(), false);
    // The label's line, and under it what the rules never read.
    const limits = banner.getByText(
      "Not checked: attachment contents, the pages behind links, and text inside images.",
    );
    assert.equal(await limits.isVisible(), true);
    const tops = await banner.evaluate((node) =>
      [".gpc-label", ".gpc-limits"].map((selector) => node.querySelector(selector).getBoundingClientRect().top),
    );
    assert.ok(tops[1] > tops[0], "the line sits under the label");
    assert.ok((await banner.evaluate((node) => node.getBoundingClientRect().height)) <= 90);
  });
});

test("a simple Safe result, asked for, shows its notes in the summary", async () => {
  await withFixture(async ({ gmail, context }) => {
    await automatic(context, gmail);
    await assertSilent(gmail.locator(".gpc-banner"));
    await askForCheck(context);
    await gmail.getByText("No matching rules.", { exact: true }).waitFor();
    assert.equal(await gmail.getByText("Authentication was not checked.", { exact: true }).isVisible(), true);
  });
});

test("a warning puts Why first, then what to do, and can be collapsed", async () => {
  await withFixture(async ({ gmail }) => {
    await check(gmail).click();
    await gmail.locator(".gpc-banner .gpc-extra > .gpc-guidance").waitFor();
    assert.equal(await gmail.locator(".gpc-banner .gpc-extra > :first-child").getAttribute("class"), "gpc-why-line");
    assert.equal(await gmail.locator(".gpc-banner .gpc-extra > :nth-child(2)").getAttribute("class"), "gpc-guidance");
    const hide = gmail.getByRole("button", { name: "Details", exact: true });
    assert.equal(await hide.getAttribute("aria-expanded"), "true");
    await hide.click();
    assert.equal(await hide.getAttribute("aria-expanded"), "false");
    assert.equal(await gmail.locator(".gpc-banner").getAttribute("data-collapsed"), "true");
    assert.equal(await gmail.locator(".gpc-banner .gpc-label").isVisible(), true);
    await gmail.locator(".gpc-banner .gpc-extra").waitFor({ state: "hidden" });
    assert.equal(await gmail.locator(".gpc-banner .gpc-summary-score").innerText(), "25 / 100");
  }, mismatched);
});

test("a collapsed banner reopens when the risk rises", async () => {
  await withFixture(async ({ gmail, context }) => {
    await automatic(context, gmail);
    assert.equal(await gmail.locator(".gpc-banner").getAttribute("data-collapsed"), "true");
    await gmail.locator("a").evaluate((anchor) => {
      anchor.href = "https://different.example/login";
    });
    await gmail.waitForFunction(() => document.querySelector(".gpc-banner")?.dataset.collapsed === "false");
    assert.equal(await gmail.locator(".gpc-banner .gpc-actions").isVisible(), true);
  });
});

test("a tracked newsletter draws no banner; asked for, it keeps its 0-point finding under Details", async () => {
  const tracked = thread.replace(
    "https://support.shop.example/help",
    "https://shop.us1.list-manage.com/track/click?u=1",
  );
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await options.getByRole("radio", { name: "Automatic", exact: true }).check();
    await options.getByText("Settings saved.", { exact: true }).waitFor();
    const banner = gmail.locator(".gpc-banner");
    const points = banner.locator(".gpc-finding .gpc-points");
    await points.waitFor({ state: "attached" });
    await assertSilent(banner);
    assert.equal(await banner.getByText(/\d+ \/ 100/u).count(), 0, "a score of 0 is not shown");
    // Asking opens the details; the finding goes away with them and comes back.
    await askForCheck(context);
    const details = gmail.getByRole("button", { name: "Details", exact: true });
    await details.click();
    await points.waitFor({ state: "hidden" });
    await details.click();
    assert.equal(await points.textContent(), "0");
    assert.equal(await points.isVisible(), true);
  }, tracked);
});

test("a warning keeps its score beside the label at one size, open or closed, and the details keep the thresholds", async () => {
  await withFixture(async ({ gmail }) => {
    await check(gmail).click();
    const banner = gmail.locator(".gpc-banner");
    const score = banner.locator(".gpc-summary .gpc-summary-score");
    const size = () => score.evaluate((node) => getComputedStyle(node).fontSize);
    assert.equal(await score.innerText(), "25 / 100");
    const open = await size();
    await banner.getByRole("button", { name: "Details", exact: true }).click();
    assert.equal(await score.innerText(), "25 / 100");
    assert.equal(await size(), open);
    await banner.getByRole("button", { name: "Details", exact: true }).click();
    assert.equal(await banner.getByText("25 / 100", { exact: true }).count(), 1, "the score is shown once");
    assert.match(
      await banner.locator(".gpc-score-summary").innerText(),
      /^Suspicious from 25 · Likely phishing from 65\./u,
    );
  }, mismatched);
});
