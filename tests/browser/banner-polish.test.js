// A collapsed banner ends right under its top bar, and the AI panel opens and closes with the same motion as Details.
import assert from "node:assert/strict";
import test from "node:test";
import { connectAndPreview } from "./ai-helpers.js";
import { thread, withFixture } from "./harness.js";

const mismatched = thread.replace("https://support.shop.example/help", "https://different.example/login");
const settled = (gmail) =>
  gmail.waitForFunction(
    () => document.getAnimations().length === 0 && !document.querySelector(".gpc-banner[data-motion]"),
  );

test("a collapsed banner leaves no space under its top bar", async (t) => {
  await withFixture(async ({ gmail }) => {
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    const toggle = gmail.locator(".gpc-banner .gpc-details-toggle");
    if ((await toggle.getAttribute("aria-expanded")) === "true") await toggle.click();
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    await settled(gmail);
    const sizes = await gmail.evaluate(() => {
      const banner = document.querySelector(".gpc-banner");
      const style = getComputedStyle(banner);
      const heading = banner.querySelector(".gpc-banner-heading").getBoundingClientRect();
      return {
        region: banner.querySelector(".gpc-details").getBoundingClientRect().height,
        under: banner.getBoundingClientRect().bottom - heading.bottom,
        over: heading.top - banner.getBoundingClientRect().top,
        edge: parseFloat(style.paddingBlockEnd) + parseFloat(style.borderBlockEndWidth),
      };
    });
    t.diagnostic(JSON.stringify(sizes));
    assert.equal(sizes.region, 0, "the closed details region takes no height");
    assert.ok(
      Math.abs(sizes.under - sizes.edge) <= 0.5,
      "only the banner's own padding and border sit under the top bar",
    );
    assert.ok(Math.abs(sizes.under - sizes.over) <= 0.5, "the space under the top bar equals the space above it");
  }, mismatched);
});

test("the AI panel opens and closes with a height transition, and ends closed with no height", async (t) => {
  await withFixture(
    async ({ gmail, context }) => {
      await connectAndPreview({ gmail, context }, { openPreview: false });
      await gmail.bringToFront();
      const banner = gmail.locator(".gpc-banner");
      await banner.getByRole("button", { name: "Review with AI" }).waitFor();
      // The button's label changes while the panel is open, so address it by class.
      const toggle = banner.locator(".gpc-ai-toggle");
      await settled(gmail);
      await gmail.evaluate(() => {
        window.gpcRuns = [];
        document.addEventListener(
          "transitionrun",
          (event) => {
            if (event.target.closest?.(".gpc-ai-region")) window.gpcRuns.push(event.propertyName);
          },
          true,
        );
      });
      await toggle.click();
      await gmail.waitForFunction(() => window.gpcRuns.includes("grid-template-rows"), null, { timeout: 2000 });
      await settled(gmail);
      const open = await gmail.evaluate(() => {
        const region = document.querySelector(".gpc-banner .gpc-ai-region");
        const panel = region.querySelector(".gpc-ai-inline");
        return {
          hidden: panel.hidden,
          region: region.getBoundingClientRect().height,
          panel: panel.getBoundingClientRect().height,
        };
      });
      t.diagnostic(JSON.stringify(open));
      assert.equal(open.hidden, false);
      assert.ok(open.panel > 40 && open.region >= open.panel, "the open panel is fully shown");

      await gmail.evaluate(() => {
        window.gpcRuns.length = 0;
      });
      await toggle.click();
      assert.equal(
        await banner.locator(".gpc-ai-inline").evaluate((panel) => panel.hidden),
        true,
        "the panel is marked hidden at once",
      );
      await gmail.waitForFunction(() => window.gpcRuns.includes("grid-template-rows"), null, { timeout: 2000 });
      await settled(gmail);
      const closed = await gmail.evaluate(() => {
        const region = document.querySelector(".gpc-banner .gpc-ai-region");
        return {
          region: region.getBoundingClientRect().height,
          display: getComputedStyle(region.querySelector(".gpc-ai-inline")).display,
        };
      });
      assert.deepEqual(closed, { region: 0, display: "none" });
    },
    undefined,
    { aiMotion: true },
  );
});

test("opening the AI panel on open details closes them with the toggle motion; closing the panel leaves them closed", async () => {
  await withFixture(async ({ gmail, context }) => {
    await connectAndPreview({ gmail, context }, { openPreview: false });
    await gmail.bringToFront();
    const banner = gmail.locator(".gpc-banner");
    const toggle = banner.locator(".gpc-details-toggle");
    await banner.getByRole("button", { name: "Review with AI" }).waitFor();
    if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
    await settled(gmail);
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    await gmail.evaluate(() => {
      window.gpcRuns = [];
      document.addEventListener(
        "transitionrun",
        (event) => {
          if (event.target.classList?.contains("gpc-details")) window.gpcRuns.push(event.propertyName);
        },
        true,
      );
    });
    const ai = banner.locator(".gpc-ai-toggle");
    await ai.click();
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    await gmail.waitForFunction(() => window.gpcRuns.includes("grid-template-rows"), null, { timeout: 2000 });
    await settled(gmail);
    await ai.click();
    await settled(gmail);
    assert.equal(await toggle.getAttribute("aria-expanded"), "false", "closing the panel does not reopen the details");
  }, mismatched);
});

test("the consent shows Sends, To and Redacted rows, and the three disclosures sit together with one chevron each", async () => {
  await withFixture(async ({ gmail, context }) => {
    await connectAndPreview({ gmail, context }, { openPreview: false, includeEmailByDefault: true });
    await gmail.bringToFront();
    const banner = gmail.locator(".gpc-banner");
    await banner.locator(".gpc-ai-toggle").click();
    const panel = banner.locator(".gpc-ai-inline");
    await panel.locator(".gpc-email-preview:not([hidden])").waitFor();
    const state = await panel.evaluate((node) => ({
      rows: [...node.querySelectorAll(".gpc-ai-consent dt")].map((dt) => dt.textContent),
      size: getComputedStyle(node.querySelector(".gpc-ai-consent dd")).fontSize,
      disclosures: [...node.querySelectorAll(".gpc-ai-inspect > details:not([hidden]) > summary")].map((summary) => ({
        text: summary.textContent,
        chevrons: summary.querySelectorAll(".gpc-chevron").length,
        marker: getComputedStyle(summary).listStyleType,
      })),
    }));
    assert.deepEqual(state.rows, ["Sends", "To", "Redacted"]);
    // Send is the ink-filled primary in Gmail, not lime.
    const send = await panel.locator(".gpc-ai-controls .gpc-scan-button").evaluate((node) => ({
      fill: getComputedStyle(node).backgroundColor,
      ink: getComputedStyle(node.closest(".gpc-banner")).color,
    }));
    assert.equal(send.fill, send.ink);
    assert.equal(state.size, "13px");
    assert.deepEqual(
      state.disclosures.map(({ text }) => text.replace(/ \(\d.*$/u, "")),
      ["Preview email content", "What the AI receives", "Data to send (JSON)"],
    );
    for (const item of state.disclosures) assert.deepEqual([item.chevrons, item.marker], [1, "none"]);
  }, mismatched);
});
