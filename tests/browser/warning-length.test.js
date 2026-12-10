// An open warning reads as reasons, fits a screen at desktop width, and keeps its arithmetic at the bottom.
import assert from "node:assert/strict";
import test from "node:test";
import { MESSAGES, installContrast, paintGmailTheme, withArticles } from "./contrast.js";
import { withFixture } from "./harness.js";

const likely = withArticles(MESSAGES.likely);

test("a Likely phishing banner opens as a short list of reasons with the arithmetic last", async (t) => {
  await withFixture(
    async ({ gmail }) => {
      await gmail.setViewportSize({ width: 1280, height: 900 });
      const banner = gmail.locator(".gpc-banner");
      await banner.locator(".gpc-label", { hasText: "Likely phishing" }).waitFor();
      await gmail.waitForFunction(() => document.getAnimations().length === 0);
      const state = await banner.evaluate((node) => {
        const extra = node.querySelector(".gpc-extra");
        const points = node.querySelector(".gpc-finding .gpc-points");
        const why = node.querySelector(".gpc-finding .gpc-why");
        return {
          height: Math.round(node.getBoundingClientRect().height),
          order: [...extra.children].map((child) => child.className),
          whyLine: node.querySelector(".gpc-why-line")?.textContent ?? "",
          firstLine: node.querySelector(".gpc-finding > :first-child").textContent,
          pointsFont: getComputedStyle(points).fontFamily,
          pointsColor: getComputedStyle(points).color,
          quietColor: getComputedStyle(why).color,
          pointsDisplay: getComputedStyle(points).display,
          weak: node.querySelector(".gpc-weak")?.textContent ?? "",
          text: node.textContent,
        };
      });
      t.diagnostic(JSON.stringify({ height: state.height, order: state.order }));
      // 579 px without the reassurance line under the advice (one line) and the false-alarm action at the
      // bottom of the details (one line).
      assert.ok(state.height <= 650, `open height ${state.height}px (was 871px before the change)`);
      assert.equal(state.order[0], "gpc-why-line");
      assert.equal(state.order[1], "gpc-guidance");
      assert.deepEqual(state.order.slice(-2), ["gpc-arithmetic", "gpc-note-row"]);
      assert.match(state.whyLine, /^Why /u);
      assert.match(state.text, /Reading this message is not the risk\. Its links, attachments and replies are\./u);
      assert.match(state.firstLine, / \+24$/u, "points close the first line");
      assert.doesNotMatch(state.pointsFont, /mono/iu);
      assert.equal(state.pointsColor, state.quietColor, "points are quiet, not in the risk colour");
      assert.equal(state.pointsDisplay, "inline");
      assert.match(state.weak, /^2 weaker signs: urgent wording, generic greeting \+11$/u);
      assert.doesNotMatch(state.text, /Rule weight/u);
      assert.match(state.text, /Category caps apply, so parts can be lower than the weights above\./u);
    },
    likely,
    { mode: "automatic" },
  );
});

test("the quiet points and the Why line keep AA contrast on the tinted banner in both themes", async (t) => {
  await withFixture(
    async ({ gmail }) => {
      await gmail.locator(".gpc-banner .gpc-label", { hasText: "Likely phishing" }).waitFor();
      await installContrast(gmail);
      for (const dark of [false, true]) {
        await paintGmailTheme(gmail, dark);
        const ratios = await gmail.evaluate(() => ({
          points: window.gpcContrast.text(document.querySelector(".gpc-finding .gpc-points")),
          explanation: window.gpcContrast.text(document.querySelector(".gpc-finding .gpc-why")),
          why: window.gpcContrast.text(document.querySelector(".gpc-why-line")),
          arithmetic: window.gpcContrast.text(document.querySelector(".gpc-score-summary")),
        }));
        t.diagnostic(JSON.stringify({ dark, ...ratios }));
        for (const [name, ratio] of Object.entries(ratios)) assert.ok(ratio >= 4.5, `${name} ${ratio}:1`);
      }
    },
    likely,
    { mode: "automatic" },
  );
});
