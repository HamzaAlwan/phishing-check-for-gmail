import assert from "node:assert/strict";
import test from "node:test";
import { thread, withFixture } from "./harness.js";

// Live Gmail indents every list item on its pages by 15px (found by `npm run smoke:live` on 2026-11-26). The saved
// page has no such rule, so this page adds one, at several strengths, and the banner's lists must not move.
const hostile =
  "<style>li { margin-left: 15px } [role=main] ul li, #gmail-fixture li { margin-left: 15px; margin-right: 15px }</style>";
const page = thread
  .replace("https://support.shop.example/help", "https://different.example/login")
  .replace('<main role="main">', hostile + '<main role="main" id="gmail-fixture">');
assert.ok(page.includes(hostile) && page.includes('id="gmail-fixture"'), "the fixture took the hostile styles");

test("Gmail's own list styles do not indent the banner's list items", async () => {
  await withFixture(async ({ gmail }) => {
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    const banner = gmail.locator(".gpc-banner").first();
    await banner.locator("li").first().waitFor({ state: "attached" });
    const margins = await banner
      .locator("li")
      .evaluateAll((items) =>
        items.map((item) => [getComputedStyle(item).marginLeft, getComputedStyle(item).marginRight]),
      );
    assert.ok(margins.length >= 2, "the warning lists its steps and findings");
    for (const [left, right] of margins) assert.deepEqual([left, right], ["0px", "0px"]);
    // The page's rule really applies to other lists, so the test would notice a rule that stopped matching.
    const outside = await gmail.evaluate(() => {
      const list = document.createElement("ul");
      list.innerHTML = "<li>x</li>";
      document.querySelector("[role=main]").append(list);
      const margin = getComputedStyle(list.firstElementChild).marginLeft;
      list.remove();
      return margin;
    });
    assert.equal(outside, "15px");
  }, page);
});
