// Audit A3: opening a thread does not announce every message. Banner summaries are not live regions for automatic
// results; the thread summary line is. A check the user starts is announced.
import assert from "node:assert/strict";
import test from "node:test";
import { MESSAGES, withArticles } from "./contrast.js";
import { withFixture } from "./harness.js";

const watchLiveRegions = (gmail) =>
  gmail.evaluate(() => {
    window.gpcLive = [];
    const live = (node) => node?.closest?.('[role="status"], [role="alert"], [aria-live]:not([aria-live="off"])');
    new MutationObserver((records) => {
      for (const record of records) {
        const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        const region = live(target);
        if (region) window.gpcLive.push(region.className || region.id || region.tagName);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });

test("a thread that opens with three messages changes only the thread summary's live region", async (t) => {
  await withFixture(
    async ({ gmail }) => {
      await gmail.locator(".gpc-banner .gpc-label").first().waitFor({ state: "attached" });
      await watchLiveRegions(gmail);
      await gmail.evaluate(
        (html) => document.querySelector("main").insertAdjacentHTML("beforeend", html),
        MESSAGES.suspicious + MESSAGES.likely,
      );
      await gmail.locator(".gpc-banner .gpc-label", { hasText: "Likely phishing" }).waitFor();
      await gmail.locator(".gpc-rollup").waitFor();
      const state = await gmail.evaluate(() => ({
        regions: [...new Set(window.gpcLive)],
        liveSummaries: document.querySelectorAll('.gpc-summary[role="status"]').length,
      }));
      t.diagnostic(JSON.stringify(state));
      assert.equal(state.liveSummaries, 0);
      assert.deepEqual(
        state.regions.filter((name) => !/gpc-rollup/u.test(name)),
        [],
        "only the thread summary speaks",
      );
    },
    withArticles(MESSAGES.low),
    { mode: "automatic" },
  );
});

test("a check the user starts is announced, and the next automatic repaint is not", async () => {
  await withFixture(
    async ({ gmail }) => {
      const summary = gmail.locator(".gpc-banner .gpc-summary");
      assert.equal(await summary.getAttribute("role"), null);
      await gmail.evaluate(() => {
        window.gpcRoleAtChange = [];
        const node = document.querySelector(".gpc-banner .gpc-summary");
        new MutationObserver(() => window.gpcRoleAtChange.push(node.getAttribute("role"))).observe(node, {
          childList: true,
          subtree: true,
        });
      });
      await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
      await summary.locator(".gpc-label", { hasText: "Suspicious" }).waitFor();
      assert.ok((await gmail.evaluate(() => window.gpcRoleAtChange)).every((role) => role === "status"));
      // Collapsing Details is not news.
      await gmail.evaluate(() => {
        window.gpcRoleAtChange.length = 0;
      });
      await gmail.locator(".gpc-details-toggle").click();
      const changes = await gmail.evaluate(() => window.gpcRoleAtChange);
      assert.ok(changes.every((role) => role !== "status") || changes.length === 0, JSON.stringify(changes));
    },
    withArticles(MESSAGES.suspicious),
    { mode: "manual" },
  );
});
