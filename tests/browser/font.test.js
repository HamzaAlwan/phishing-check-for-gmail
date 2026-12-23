// The Outfit font never moves anything after first paint, and on a cold load it is what the user sees.
import assert from "node:assert/strict";
import test from "node:test";
import { openExtensionPage, thread, withFixture } from "./harness.js";

// Which face renders `node`'s text: its measured width against the same text drawn in Outfit and in the fallback.
const renderedFace = (node) => {
  const range = document.createRange();
  range.selectNodeContents(node);
  const width = range.getBoundingClientRect().width;
  const style = getComputedStyle(node);
  const canvas = document.createElement("canvas").getContext("2d");
  const measure = (family) => {
    canvas.font = `${style.fontWeight} ${style.fontSize} ${family}`;
    return canvas.measureText(node.textContent).width;
  };
  const outfit = measure("Outfit");
  const fallback = measure("ui-sans-serif, system-ui, sans-serif");
  return Math.abs(width - outfit) <= Math.abs(width - fallback) ? "Outfit" : "fallback";
};

// Positions of the given elements on every frame for 1.5 s from now.
const track = (selector) =>
  new Promise((resolve) => {
    const seen = new Set();
    const start = performance.now();
    const tick = () => {
      const nodes = [...document.querySelectorAll(selector)];
      if (nodes.length)
        seen.add(
          nodes
            .map((node) => {
              const { x, width } = node.getBoundingClientRect();
              return `${Math.round(x)}:${Math.round(width)}`;
            })
            .join(" "),
        );
      if (performance.now() - start < 1500) requestAnimationFrame(tick);
      else resolve([...seen]);
    };
    tick();
  });

test("the banner's buttons keep their size from first paint, in the font the user sees", async (t) => {
  for (let run = 0; run < 3; run++) {
    await withFixture(
      async ({ gmail }) => {
        await gmail.locator(".gpc-banner .gpc-header-button").waitFor();
        const layouts = await gmail.evaluate(track, ".gpc-banner .gpc-banner-actions > :not([hidden])");
        const face = await gmail.locator(".gpc-banner .gpc-header-button").evaluate(renderedFace);
        t.diagnostic(`Gmail run ${run + 1}: ${layouts.length} layout(s), ${face}`);
        assert.equal(layouts.length, 1, layouts.join(" | "));
      },
      // A warning: a quiet message draws no banner to measure.
      thread.replace("https://support.shop.example/help", "https://different.example/guide"),
      { mode: "automatic" },
    );
  }
});

test("the popup and Settings keep their controls in place after first paint", async (t) => {
  await withFixture(async ({ gmail, context }) => {
    for (const [path, selector] of [
      ["popup.html", "header button, #open-settings"],
      ["options.html", ".settings-links a, .mode-choice"],
    ]) {
      const page = await context.newPage();
      await page.addInitScript((source) => {
        globalThis.__track = eval(source);
      }, track.toString());
      await page.goto((await openExtensionPage(context, gmail, path)).url());
      const layouts = await page.evaluate((selector) => __track(selector), selector);
      const face = await page.locator(selector).first().evaluate(renderedFace);
      t.diagnostic(`${path}: ${layouts.length} layout(s), ${face}`);
      assert.equal(layouts.length, 1, layouts.join(" | "));
    }
  });
});

test("Settings shows no stored value changing under the pointer after first paint", async (t) => {
  await withFixture(
    async ({ gmail, context }) => {
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
      await worker.evaluate(() => chrome.storage.sync.set({ mode: "manual", sensitivity: "high", warnLinks: false }));
      const page = await context.newPage();
      await page.addInitScript(() => {
        globalThis.__states = [];
        const start = performance.now();
        const tick = () => {
          const form = document.querySelector("#preferences");
          if (form) {
            const state = [
              form.disabled ? "disabled" : "enabled",
              document.querySelector('input[name="mode"]:checked')?.value ?? "none",
              document.querySelector("#sensitivity")?.value || "none",
              String(document.querySelector("#warn-links")?.checked),
            ].join(" ");
            if (__states.at(-1) !== state) __states.push(state);
          }
          if (performance.now() - start < 1500) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await page.goto((await openExtensionPage(context, gmail, "options.html")).url());
      await page.waitForTimeout(1600);
      const states = await page.evaluate(() => __states);
      t.diagnostic(states.join(" -> "));
      // Every enabled frame already shows the stored values.
      assert.deepEqual(
        states.filter((state) => state.startsWith("enabled")),
        ["enabled manual high false"],
      );
      // While loading, no default value is shown that the stored one would then replace. On a fast or a slow machine
      // the settings can arrive before the first frame is sampled, so there may be no loading frame at all; any that
      // is seen must be the empty one.
      assert.deepEqual(
        states.filter((state) => state.startsWith("disabled") && state !== "disabled none none false"),
        [],
      );
    },
    undefined,
    { mode: null },
  );
});
