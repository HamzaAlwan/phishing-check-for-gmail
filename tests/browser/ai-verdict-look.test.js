// The AI's low risk is a plain circle-check on neutral colours with a fixed caveat; a disagreement shows the
// "differ" mark; quiet text and evidence tags inside the card keep AA contrast in both themes.
import assert from "node:assert/strict";
import test from "node:test";
import { connectAndPreview } from "./ai-helpers.js";
import { installContrast, paintGmailTheme } from "./contrast.js";
import { withFixture } from "./harness.js";
import { ICONS } from "../../src/ui/icons.js";

for (const [name, suspicious, shape] of [
  ["agreeing", false, "circle-check"],
  ["disagreeing", true, "differ"],
]) {
  test(`an AI low-risk card (${name}) has no shield, is never green, and carries the caveat line`, async (t) => {
    await withFixture(async (fixture) => {
      const { gmail } = fixture;
      if (suspicious)
        await gmail.locator("article a").evaluate((anchor) => {
          anchor.href = "https://different.example";
        });
      await connectAndPreview(fixture, {
        openPreview: false,
        // A markup string the email might plant in the answer is dropped; only the extension's labels show.
        reply: JSON.stringify({
          verdict: "low-risk",
          reason: "Nothing stands out.",
          evidence: ["authentication", "<b>Click here</b>", "sender-identity"],
        }),
      });
      await gmail.bringToFront();
      const banner = gmail.locator(".gpc-banner");
      await banner.locator(".gpc-ai-toggle").click();
      await banner.getByRole("button", { name: "Send summary for AI review" }).click();
      const card = banner.locator(".gpc-ai-verdict");
      await card.waitFor();
      assert.deepEqual(
        await card
          .locator(".gpc-ai-verdict-icon path")
          .evaluateAll((paths) => paths.map((path) => path.getAttribute("d"))),
        ICONS[shape],
      );
      assert.equal(
        await card.locator(".gpc-ai-caveat").textContent(),
        "An opinion on the data it was sent, not a guarantee.",
      );
      const tags = card.getByRole("list", { name: "Evidence the AI named" });
      assert.deepEqual(await tags.getByRole("listitem").allTextContents(), ["Authentication", "Sender identity"]);
      // Gmail's own page styles indent ul and li, so the tags use neither, and a visible lead-in says what they are.
      assert.equal(await card.locator(".gpc-ai-evidence :is(ul, li)").count(), 0);
      assert.equal(await card.locator(".gpc-ai-evidence").evaluate((list) => list.tagName), "DIV");
      assert.equal(await card.locator(".gpc-ai-evidence-lead").textContent(), "Based on");
      assert.equal(await tags.locator("b, a, img").count(), 0);
      assert.equal(
        await card.locator(".gpc-ai-reason").evaluate((reason) => reason.nextElementSibling?.className),
        "gpc-ai-evidence",
        "the tags sit straight under the reason",
      );
      await installContrast(gmail);
      for (const dark of [false, true]) {
        await paintGmailTheme(gmail, dark);
        const colors = await card.evaluate((node) => {
          const back = window.gpcContrast.background(node).map(Math.round);
          return {
            back,
            caveat: window.gpcContrast.text(node.querySelector(".gpc-ai-caveat")),
            scope: window.gpcContrast.text(node.querySelector(".gpc-review-scope")),
            label: window.gpcContrast.text(node.querySelector(".gpc-ai-verdict-label")),
            reason: window.gpcContrast.text(node.querySelector(".gpc-ai-reason")),
            tag: window.gpcContrast.text(node.querySelector('.gpc-ai-evidence [role="listitem"]')),
            lead: window.gpcContrast.text(node.querySelector(".gpc-ai-evidence-lead")),
          };
        });
        t.diagnostic(JSON.stringify({ name, dark, ...colors }));
        const [r, g, b] = colors.back;
        assert.ok(!(g > r + 12 && g > b + 6), "never painted green");
        for (const key of ["caveat", "scope", "label", "reason", "tag", "lead"])
          assert.ok(colors[key] >= 4.5, `${key} ${colors[key]}:1`);
      }
      // The kept card does not replay its entry animation when the panel opens again.
      assert.equal(await card.getAttribute("data-animate"), "true");
      await banner.getByRole("button", { name: "Hide AI review", exact: true }).click();
      await banner.locator(".gpc-ai-inline").waitFor({ state: "hidden" });
      assert.equal(await card.getAttribute("data-animate"), "false");
      await banner.getByRole("button", { name: "AI review ready", exact: true }).click();
      await card.waitFor();
      assert.equal(await card.getAttribute("data-animate"), "false");
    });
  });
}
