// G4: opening a long thread with many expanded messages, timed from the insertion to every banner showing its
// label, and to the last animation finishing. Used to check the motion work costs nothing measurable.
import assert from "node:assert/strict";
import test from "node:test";
import { thread, withFixture } from "./harness.js";

const message = (index) =>
  `<article class="adn ads" data-message-id="m${index}"><header class="gE"><span class="gD" name="Sender ${index}" email="s${index}@shop.example">Sender ${index}</span></header>` +
  `<div class="ii gt"><div class="a3s aiL"><p>Update ${index}: read the guide at <a href="https://${index % 3 ? "other.example/help" : "different.example/login"}">shop.example</a>.</p></div></div></article>`;

test("opening a thread of 40 expanded messages", async (t) => {
  await withFixture(
    async ({ gmail }) => {
      await gmail.locator(".gpc-banner .gpc-label").first().waitFor({ state: "attached" });
      const runs = [];
      for (let run = 0; run < 3; run++) {
        runs.push(
          await gmail.evaluate(
            (html) =>
              new Promise((resolve) => {
                document.querySelector("main").replaceChildren();
                const start = performance.now();
                document.querySelector("main").insertAdjacentHTML("beforeend", html);
                let labelled = null;
                const tick = () => {
                  const banners = document.querySelectorAll(".gpc-banner .gpc-label");
                  if (
                    labelled === null &&
                    banners.length === 40 &&
                    [...banners].every((label) => label.textContent !== "Not checked")
                  )
                    labelled = performance.now() - start;
                  if (labelled !== null && document.getAnimations().length === 0)
                    resolve({ labelled, settled: performance.now() - start });
                  else requestAnimationFrame(tick);
                };
                requestAnimationFrame(tick);
              }),
            Array.from({ length: 40 }, (_, index) => message(index)).join(""),
          ),
        );
      }
      const best = (key) => Math.min(...runs.map((run) => run[key])).toFixed(0);
      t.diagnostic(`labelled ${best("labelled")} ms, settled ${best("settled")} ms (best of 3)`);
      assert.ok(Number(best("labelled")) < 2000);
      // Every message is a warning, so the time above is that of 40 banners on screen.
      assert.equal(await gmail.locator(".gpc-banner:visible").count(), 40);
    },
    thread,
    { mode: "automatic" },
  );
});
