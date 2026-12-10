// The frequently asked questions sit in one full-width card under the two Settings columns. Each question is a closed
// disclosure that opens with a click or the keyboard.
import assert from "node:assert/strict";
import test from "node:test";
import { openExtensionPage, withFixture } from "./harness.js";

const ready = (page) => page.waitForFunction(() => !document.querySelector("#preferences").disabled);

test("the questions card spans the grid, 16px under the longer column, at every width", async () => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "options.html");
    await ready(page);
    for (const width of [1440, 1024, 400]) {
      await page.setViewportSize({ width, height: 900 });
      const layout = await page.evaluate(() => {
        const box = (selector) => document.querySelector(selector).getBoundingClientRect();
        const grid = box(".settings-grid");
        const faq = box("#faq");
        return {
          left: faq.left - grid.left,
          right: faq.right - grid.right,
          gap: faq.top - grid.bottom,
          overflow: document.documentElement.scrollWidth - innerWidth,
          widest: Math.max(...[...document.querySelectorAll(".faq-answer")].map((answer) => answer.scrollWidth)),
        };
      });
      const note = `${width}px: ${JSON.stringify(layout)}`;
      assert.ok(Math.abs(layout.left) <= 1 && Math.abs(layout.right) <= 1, note);
      assert.ok(Math.abs(layout.gap - 16) <= 1, note);
      assert.ok(layout.overflow <= 0, note);
    }
  });
});

test("every question starts closed and opens with a click or the keyboard; a link to #faq lands on the card", async () => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "options.html");
    await ready(page);
    const items = page.locator("#faq details.faq-item");
    assert.ok((await items.count()) >= 10);
    assert.equal(await page.locator("#faq details[open]").count(), 0);
    assert.equal(await page.locator("#faq h2").innerText(), "Frequently asked questions");

    const first = items.first();
    await first.locator("summary").click();
    assert.equal(await first.evaluate((item) => item.open), true);
    assert.ok(await first.locator(".faq-answer").isVisible());
    // Opening one question leaves the others as they were.
    assert.equal(await page.locator("#faq details[open]").count(), 1);

    const second = items.nth(1);
    await second.locator("summary").focus();
    await page.keyboard.press("Enter");
    assert.equal(await second.evaluate((item) => item.open), true);
    assert.equal(
      await second.locator("summary").evaluate((summary) => getComputedStyle(summary).outlineStyle),
      "solid",
      "a question shows where keyboard focus is",
    );
    await page.keyboard.press("Enter");
    assert.equal(await second.evaluate((item) => item.open), false);

    // An answer keeps a readable line length inside the wide card.
    await page.setViewportSize({ width: 1440, height: 900 });
    const answer = await first.locator(".faq-answer").evaluate((node) => ({
      width: node.getBoundingClientRect().width,
      em: parseFloat(getComputedStyle(node).fontSize),
    }));
    assert.ok(answer.width <= 44 * 16 + 1, `answer is ${answer.width}px wide`);

    await page.evaluate(() => (location.hash = "#faq"));
    await page.waitForFunction(() => document.activeElement?.id === "faq");

    // FAQ_SCREENSHOTS=<folder> saves the card in both themes, for a look by eye.
    if (process.env.FAQ_SCREENSHOTS)
      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme });
        await page.locator("#faq").screenshot({ path: `${process.env.FAQ_SCREENSHOTS}/faq-${colorScheme}.png` });
      }
  });
});
