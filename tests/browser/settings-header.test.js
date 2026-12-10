// The Settings page opens with a slim header (the icon and name on the left, Help on the right) instead of a side list
// of section links; the five sections keep their own headings and ids, so links such as "Open AI settings" still land.
import assert from "node:assert/strict";
import test from "node:test";
import { installContrast } from "./contrast.js";
import { openExtensionPage, withFixture } from "./harness.js";

const SECTIONS = ["local-settings", "sender-history", "ai-settings", "practice-settings", "feedback-notes"];

const ready = (page) => page.waitForFunction(() => !document.querySelector("#preferences").disabled);

// Colours ease between themes on some controls; measure the settled state.
const settled = (page) =>
  page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));

test("the header holds the brand and Help, and no list of section links is left", async () => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "options.html");
    await ready(page);
    assert.equal(await page.locator("nav.settings-nav, .settings-links").count(), 0);
    for (const id of SECTIONS) assert.equal(await page.locator(`a[href="#${id}"]`).count(), 0, `a link to #${id}`);

    const banner = page.getByRole("banner");
    assert.equal(await banner.count(), 1);
    assert.equal((await banner.locator(".settings-brand").innerText()).trim(), "Phishing Check");
    // The icon is decorative beside the name.
    assert.equal(await banner.locator(".settings-brand img").getAttribute("alt"), "");
    // The brand is text, not a link.
    assert.equal(await banner.locator(".settings-brand a").count(), 0);
    const help = banner.locator("#open-help");
    assert.equal(await help.getAttribute("href"), "help.html");
    assert.equal(await help.getAttribute("target"), "_blank");
    assert.equal(await help.getAttribute("rel"), "noopener");
    assert.equal(await help.innerText(), "Help");

    // One h1, in main; each section has its h2.
    assert.equal(await page.locator("h1").count(), 1);
    assert.equal(await page.locator("main#settings-main h1").count(), 1);
    for (const id of SECTIONS) assert.equal(await page.locator(`#${id} h2`).count(), 1, `${id} has an h2`);

    // Keyboard: the skip link first, then Help.
    await page.locator("body").focus();
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.className), "skip-link");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.id), "open-help");
  });
});

test("the header icon shows at 40px from a file of at least 80px, sharp on a 2x screen", async () => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "options.html");
    const icon = page.locator(".settings-header .settings-brand img");
    await icon.evaluate((image) => image.decode());
    const size = await icon.evaluate((image) => {
      const { width, height } = image.getBoundingClientRect();
      return { width, height, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight };
    });
    assert.equal(size.width, 40);
    assert.equal(size.height, 40);
    assert.ok(size.naturalWidth >= 80 && size.naturalHeight >= 80, JSON.stringify(size));
  });
});

test("options.html#ai-settings opens with the AI section at the top of the window and focused", async (t) => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "options.html");
    const deepLink = page.url() + "#ai-settings";
    // Two columns, where the AI section heads the right one, and one column, where it is third.
    for (const width of [1280, 900]) {
      await page.setViewportSize({ width, height: 700 });
      // A fresh load, as when the worker opens a new tab on this address.
      await page.goto("about:blank");
      await page.goto(deepLink);
      await ready(page);
      await page.waitForFunction(() => document.activeElement?.id === "ai-settings");
      const top = await page.evaluate(() => document.getElementById("ai-settings").getBoundingClientRect().top);
      t.diagnostic(`${width}px: AI section top at ${top.toFixed(1)}px`);
      assert.ok(top >= 0 && top <= 40, `${width}px: AI section top at ${top}px`);
    }
  });
});

test("the content keeps a capped, centred width and the header lines up with the cards", async () => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "options.html");
    await ready(page);
    for (const width of [1440, 1280, 1024, 768, 400]) {
      await page.setViewportSize({ width, height: 900 });
      const layout = await page.evaluate(() => {
        const box = (selector) => document.querySelector(selector).getBoundingClientRect();
        const shell = box(".settings-shell");
        const grid = box(".settings-grid");
        return {
          shellLeft: shell.left,
          shellRight: innerWidth - shell.right,
          gridLeft: grid.left,
          gridRight: grid.right,
          gridWidth: grid.width,
          brandLeft: box(".settings-brand").left,
          helpRight:
            box("#open-help").right - parseFloat(getComputedStyle(document.querySelector("#open-help")).paddingRight),
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      const note = `${width}px: ${JSON.stringify(layout)}`;
      assert.ok(layout.gridWidth <= 1040, note);
      assert.ok(Math.abs(layout.shellLeft - layout.shellRight) <= 1, note);
      assert.ok(Math.abs(layout.brandLeft - layout.gridLeft) <= 1, note);
      assert.ok(Math.abs(layout.helpRight - layout.gridRight) <= 1, note);
      assert.equal(layout.overflow, 0, note);
    }
    // 200% zoom of a 1280px window lays the page out at 640px.
    await page.setViewportSize({ width: 640, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  });
});

test("the quiet helper text on a card and the header text keep AA contrast in both themes", async (t) => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "options.html");
    await ready(page);
    await installContrast(page);
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      await settled(page);
      const ratios = await page.evaluate(() => ({
        hint: window.gpcContrast.text(document.querySelector("#local-settings .settings-heading .hint")),
        brand: window.gpcContrast.text(document.querySelector(".settings-brand span")),
        help: window.gpcContrast.text(document.querySelector("#open-help")),
        heading: window.gpcContrast.text(document.querySelector("h1")),
      }));
      t.diagnostic(`${colorScheme}: ${JSON.stringify(ratios)}`);
      for (const [name, ratio] of Object.entries(ratios)) assert.ok(ratio >= 4.5, `${colorScheme} ${name}: ${ratio}`);
    }
  });
});

test("the brand carries one short lime mark, and dark-theme cards take the stronger edge", async (t) => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "options.html");
    await ready(page);
    await installContrast(page);
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      await settled(page);
      const look = await page.evaluate(() => {
        const mark = getComputedStyle(document.querySelector(".settings-brand span"), "::after");
        const panel = document.querySelector("#local-settings");
        const shell = document.querySelector(".settings-shell");
        return {
          mark: { color: window.gpcContrast.rgb(mark.backgroundColor), width: mark.width, height: mark.height },
          edge: window.gpcContrast.rgb(getComputedStyle(panel).borderTopColor),
          edgeOnShell: window.gpcContrast.against(getComputedStyle(panel).borderTopColor, shell),
        };
      });
      t.diagnostic(`${colorScheme}: ${JSON.stringify(look)}`);
      assert.deepEqual(look.mark, { color: [216, 241, 69, 1], width: "24px", height: "3px" });
      // --gpc-rule in the light theme, --gpc-edge in the dark one.
      assert.deepEqual(look.edge, colorScheme === "dark" ? [58, 63, 55, 1] : [227, 230, 224, 1]);
    }
  });
});
