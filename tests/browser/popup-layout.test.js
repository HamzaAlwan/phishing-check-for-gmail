// In the popup a warning keeps advice, score and the AI panel near the top, findings sit in a closed Details,
// the action bar stops being sticky while More actions is open, and paste import waits for a failed header check.
import assert from "node:assert/strict";
import test from "node:test";
import { MESSAGES, withArticles } from "./contrast.js";
import { openExtensionPage, withFixture } from "./harness.js";

test("a Likely phishing result in the popup folds its findings and keeps the AI panel in the first 600px", async (t) => {
  await withFixture(
    async ({ gmail, context }) => {
      await gmail.locator(".gpc-banner .gpc-label", { hasText: "Likely phishing" }).waitFor();
      const control = await openExtensionPage(context, gmail, "popup.html");
      await gmail.bringToFront();
      await control.evaluate(() => chrome.action.openPopup());
      await control.waitForFunction(() =>
        chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector("#ai-panel:not([hidden])"),
      );
      const state = await control.evaluate(() => {
        const doc = chrome.extension.getViews({ type: "popup" })[0].document;
        const top = (selector) =>
          Math.round(doc.querySelector(selector).getBoundingClientRect().top + doc.defaultView.scrollY);
        const fold = doc.querySelector("#result .gpc-findings-details");
        const ai = top("#ai-panel");
        const score = top("#result .gpc-summary-score");
        doc.querySelector("#more-actions").hidden = false;
        doc.querySelector("#more-actions").open = true;
        const position = doc.defaultView.getComputedStyle(doc.querySelector("#popup-actions")).position;
        return {
          open: fold?.open,
          summary: fold?.querySelector("summary").textContent,
          chevron: Boolean(fold?.querySelector("summary .gpc-chevron")),
          inside: Boolean(fold?.querySelector(".gpc-findings")),
          outside: [...doc.querySelectorAll("#result .gpc-extra > :not(details)")].map((node) => node.className),
          ai,
          score,
          position,
          importHidden: doc.querySelector("#import-headers").hidden,
        };
      });
      t.diagnostic(JSON.stringify(state));
      assert.deepEqual([state.open, state.summary, state.chevron, state.inside], [false, "Details", true, true]);
      assert.deepEqual(state.outside, ["gpc-why-line", "gpc-guidance"]);
      assert.ok(state.score < 600 && state.ai < 600, "advice, score and the AI panel start in the first 600px");
      assert.equal(state.position, "static", "the bar is not sticky while More actions is open");
      assert.equal(state.importHidden, true, "paste import waits for a failed header check");
    },
    withArticles(MESSAGES.likely),
    { mode: "automatic" },
  );
});
