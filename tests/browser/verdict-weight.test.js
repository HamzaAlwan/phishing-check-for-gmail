// A warning has visual weight of its own. The banner host follows the presented verdict; Suspicious and Likely
// phishing tint the whole card and carry a shape icon, so three banners in one thread are told apart at a glance and
// without colour. Every new colour pairing is measured from computed styles in both themes.
import assert from "node:assert/strict";
import test from "node:test";
import { MESSAGES, contrastOf, installContrast, paintGmailTheme, withArticles } from "./contrast.js";
import { withFixture } from "./harness.js";

const mixed = withArticles(MESSAGES.low, MESSAGES.suspicious, MESSAGES.likely);

const readBanners = (gmail) =>
  gmail.evaluate(() =>
    [...document.querySelectorAll(".gpc-banner")].map((banner) => {
      const label = banner.querySelector(".gpc-label");
      const style = getComputedStyle(banner);
      return {
        risk: banner.dataset.risk,
        text: label.textContent,
        fontSize: getComputedStyle(label).fontSize,
        fontWeight: getComputedStyle(label).fontWeight,
        height: Math.round(label.getBoundingClientRect().height),
        shape: label.querySelector(".gpc-label-icon path")?.getAttribute("d") ?? "",
        dot: getComputedStyle(label, "::before").content,
        border: style.borderTopColor,
        background: style.backgroundColor,
        borderWidth: style.borderTopWidth,
      };
    }),
  );

test("three banners in one thread differ in risk, tint, size and shape", async (t) => {
  await withFixture(
    async ({ gmail }) => {
      await gmail.locator(".gpc-banner .gpc-label").nth(2).waitFor();
      for (const dark of [false, true]) {
        await paintGmailTheme(gmail, dark);
        const [low, suspicious, likely] = await readBanners(gmail);
        t.diagnostic(JSON.stringify({ dark, low, suspicious, likely }));
        assert.deepEqual([low.risk, suspicious.risk, likely.risk], ["safe", "suspicious", "likely-phishing"]);
        assert.equal(low.text, "Low risk in available checks");
        assert.equal(low.fontSize, "12px", "a low-risk label stays as quiet as before");
        assert.equal(low.shape, "", "a low-risk label keeps the dot");
        assert.notEqual(low.dot, "none");
        for (const warning of [suspicious, likely]) {
          assert.equal(warning.fontSize, "14px");
          assert.equal(warning.fontWeight, "600");
          assert.ok(warning.height > low.height, "a taller pill");
          assert.equal(warning.dot, "none", "the dot is replaced by a shape");
          assert.notEqual(warning.border, low.border, "a warning tints the border");
          assert.notEqual(warning.background, low.background, "a warning tints the background");
          assert.equal(warning.borderWidth, "1px", "a full hairline border, no side stripe");
        }
        assert.notEqual(suspicious.shape, likely.shape, "the two warning levels have different shapes");
        assert.notEqual(suspicious.border, likely.border);
        assert.notEqual(suspicious.background, likely.background);
      }
    },
    mixed,
    { mode: "automatic" },
  );
});

test("label, icon and quiet text keep WCAG AA contrast on the tinted banners in both themes", async (t) => {
  await withFixture(
    async ({ gmail }) => {
      await gmail.locator(".gpc-banner .gpc-label").nth(2).waitFor();
      await installContrast(gmail);
      for (const dark of [false, true]) {
        await paintGmailTheme(gmail, dark);
        for (const index of [0, 1, 2]) {
          const label = await contrastOf(gmail, ".gpc-banner .gpc-label", "color", index);
          const muted = await gmail.evaluate((i) => {
            const banner = document.querySelectorAll(".gpc-banner")[i];
            const probe = document.createElement("span");
            probe.className = "gpc-summary-note";
            probe.textContent = "probe";
            banner.querySelector(".gpc-summary").append(probe);
            const value = window.gpcContrast.text(probe);
            probe.remove();
            return value;
          }, index);
          const button = await contrastOf(gmail, ".gpc-banner .gpc-header-button", "color", index);
          t.diagnostic(JSON.stringify({ dark, index, label, muted, button }));
          assert.ok(label >= 4.5, `label text ${label}:1`);
          assert.ok(muted >= 4.5, `quiet text ${muted}:1`);
          assert.ok(button >= 4.5, `button text ${button}:1`);
        }
        for (const index of [0, 1]) {
          const iconRatio = await gmail.evaluate(
            (i) => window.gpcContrast.text(document.querySelectorAll(".gpc-label-icon")[i], "stroke"),
            index,
          );
          assert.ok(iconRatio >= 3, `shape icon ${iconRatio}:1`);
        }
      }
    },
    mixed,
    { mode: "automatic" },
  );
});

test("the shapes survive forced-colours mode", async () => {
  await withFixture(
    async ({ gmail }) => {
      await gmail.locator(".gpc-banner .gpc-label").nth(2).waitFor();
      await gmail.emulateMedia({ forcedColors: "active" });
      await gmail.waitForFunction(() => document.getAnimations().length === 0);
      const icons = await gmail.evaluate(() =>
        [...document.querySelectorAll(".gpc-label-icon")].map((svg) => {
          const box = svg.getBoundingClientRect();
          return {
            width: box.width,
            visible: getComputedStyle(svg).visibility,
            display: getComputedStyle(svg).display,
          };
        }),
      );
      assert.equal(icons.length, 2);
      for (const item of icons) assert.deepEqual(item, { width: 16, visible: "visible", display: "block" });
    },
    mixed,
    { mode: "automatic" },
  );
});

test("the tint does not animate, so a warning is fully drawn in its first frame", async () => {
  await withFixture(
    async ({ gmail }) => {
      await gmail.locator(".gpc-banner .gpc-label").nth(2).waitFor();
      const style = await gmail.evaluate(() => {
        const computed = getComputedStyle(document.querySelectorAll(".gpc-banner")[2]);
        return { durations: computed.transitionDuration, animation: computed.animationName };
      });
      assert.deepEqual(style, { durations: "0s", animation: "none" });
    },
    mixed,
    { mode: "automatic" },
  );
});
