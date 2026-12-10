// F7/G2: Settings panels stack directly under each other in each column, whatever their heights; one column below
// the 1040px breakpoint in document order.
import assert from "node:assert/strict";
import test from "node:test";
import { openExtensionPage, withFixture } from "./harness.js";

const ORDER = ["local-settings", "sender-history", "ai-settings", "practice-settings", "feedback-notes"];
const GAP = 16;

const panels = (page) =>
  page.evaluate(
    (ids) =>
      ids.map((id) => {
        const { left, top, bottom } = document.getElementById(id).getBoundingClientRect();
        return { id, left: Math.round(left), top, bottom };
      }),
    ORDER,
  );

// Distance from each panel to the one above it in the same column.
function gaps(rects) {
  const columns = Map.groupBy(rects, ({ left }) => left);
  return [...columns.values()].flatMap((column) =>
    column
      .sort((a, b) => a.top - b.top)
      .slice(1)
      .map((panel, index) => ({ id: panel.id, gap: panel.top - column[index].bottom })),
  );
}

test("Settings panels leave no blank space in either column, before and after running the samples", async (t) => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "options.html");
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.waitForFunction(() => !document.querySelector("#preferences").disabled);
    for (const stage of ["default", "after Run sample checks"]) {
      if (stage !== "default") {
        await page.getByRole("button", { name: "Run sample checks" }).click();
        await page.locator(".practice-case").first().waitFor();
      }
      const rects = await panels(page);
      assert.equal(new Set(rects.map(({ left }) => left)).size, 2, "two columns at 1400px");
      const measured = gaps(rects);
      const ends = await page.evaluate(() =>
        [...document.querySelectorAll(".settings-column")].map((column) =>
          Math.round(column.lastElementChild.getBoundingClientRect().bottom),
        ),
      );
      t.diagnostic(`${stage}: column ends ${ends.join(" / ")}`);
      t.diagnostic(`${stage}: ` + measured.map(({ id, gap }) => `${id} ${gap.toFixed(1)}px`).join(", "));
      for (const { id, gap } of measured)
        assert.ok(Math.abs(gap - GAP) <= 2, `${stage}: ${id} sits ${gap.toFixed(1)}px below the panel above it`);
    }
  });
});

test("below the breakpoint the panels form one column in the original order", async () => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "options.html");
    await page.setViewportSize({ width: 900, height: 900 });
    const rects = await panels(page);
    assert.equal(new Set(rects.map(({ left }) => left)).size, 1);
    assert.deepEqual(
      [...rects].sort((a, b) => a.top - b.top).map(({ id }) => id),
      ORDER,
    );
    for (const { id, gap } of gaps(rects)) assert.ok(Math.abs(gap - GAP) <= 2, `${id} gap ${gap.toFixed(1)}px`);
    // Keyboard order follows the same sequence.
    const focusOrder = await page.evaluate((ids) => {
      const all = [...document.querySelectorAll(".settings-panel")].map(({ id }) => id);
      return ids.map((id) => all.indexOf(id));
    }, ORDER);
    assert.deepEqual(focusOrder, [0, 1, 2, 3, 4]);
    // A section reached from a link while using the pointer shows no ring that could read as an error; after a key
    // press, the ring shows where focus went (P3).
    await page.waitForFunction(() => !document.querySelector("#preferences").disabled);
    await page.locator("#manual-label").click();
    await page.evaluate(() => (location.hash = "#ai-settings"));
    await page.waitForFunction(() => document.activeElement?.id === "ai-settings");
    assert.equal(
      await page.evaluate(() => getComputedStyle(document.querySelector("#ai-settings")).outlineStyle),
      "none",
    );
    await page.keyboard.press("Shift");
    await page.evaluate(() => (location.hash = "#local-settings"));
    await page.waitForFunction(() => document.activeElement?.id === "local-settings");
    assert.equal(
      await page.evaluate(() => getComputedStyle(document.querySelector("#local-settings")).outlineStyle),
      "solid",
    );
  });
});
