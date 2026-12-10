// A low-risk banner above a link that asks before opening says so beside its label, with no extra render.
import assert from "node:assert/strict";
import test from "node:test";
import { article as message, withArticles } from "./contrast.js";
import { withFixture } from "./harness.js";

const article = (links) =>
  withArticles(message("Sam", "sam@neutral.example", `<p>Hi Dana, the notes are here: ${links}</p>`, "6001"));

for (const [count, links, text] of [
  [1, '<a href="http://192.0.2.10/guide">Read the notes</a>', "1 link asks before opening"],
  [
    2,
    '<a href="http://192.0.2.10/guide">Read the notes</a> <a href="http://192.0.2.11/more">More notes</a>',
    "2 links ask before opening",
  ],
]) {
  test(`a low-risk banner names ${count} flagged link${count > 1 ? "s" : ""} beside its label`, async () => {
    await withFixture(
      async ({ gmail }) => {
        const banner = gmail.locator(".gpc-banner");
        await banner.locator(".gpc-label", { hasText: "Low risk in available checks" }).waitFor();
        await gmail.waitForFunction(() => document.querySelectorAll("a[data-gpc-flag]").length > 0);
        await banner.locator(".gpc-summary .gpc-flagged-note", { hasText: text }).waitFor();
        assert.equal(await banner.locator(".gpc-summary .gpc-flagged-note").count(), 1);
        // No render loop: the summary stays still once painted.
        const changes = await banner.evaluate(
          (node) =>
            new Promise((resolve) => {
              let seen = 0;
              const observer = new MutationObserver((records) => {
                seen += records.length;
              });
              observer.observe(node.querySelector(".gpc-summary"), {
                childList: true,
                subtree: true,
                characterData: true,
              });
              setTimeout(() => {
                observer.disconnect();
                resolve(seen);
              }, 400);
            }),
        );
        assert.equal(changes, 0);
      },
      article(links),
      { mode: "automatic" },
    );
  });
}
