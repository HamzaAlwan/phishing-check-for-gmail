// Audit A1, A4, A5, B8: the click warning fits small windows, the destination tooltip is dismissible and hoverable,
// and the flagged-link mark and floating borders keep their contrast on a dark page.
import assert from "node:assert/strict";
import test from "node:test";
import { installContrast, paintGmailTheme, withArticles } from "./contrast.js";
import { forgetAllSenders, withFixture } from "./harness.js";

const LONG = "secure-login.account-verification.customer-support-portal.billing.different-domain-name.example";
const page = (top = 0) =>
  withArticles(
    `<article class="adn ads"><header class="gE"><span class="gD" name="Sam" email="sam@neutral.example">Sam</span></header>` +
      `<div class="ii gt" data-message-id="#msg-f:5001"><div class="a3s aiL">` +
      `<p style="margin-top:${top}px"><a id="bad" href="https://${LONG}/login?${"step=verify&amp;".repeat(20)}">paypal.com</a></p>` +
      `<p><a id="good" href="https://neutral.example/notes">Notes</a></p></div></div></article>`,
  );

for (const [width, height, top] of [
  [640, 320, 120],
  [360, 420, 260],
  [360, 240, 40],
]) {
  test(`the click warning keeps both controls reachable inside a ${width}x${height} window`, async (t) => {
    await withFixture(
      async ({ gmail }) => {
        await gmail.setViewportSize({ width, height });
        await gmail.locator("#bad[data-gpc-flag]").waitFor({ state: "attached" });
        await gmail.locator("#bad").scrollIntoViewIfNeeded();
        await gmail.locator("#bad").click();
        const dialog = gmail.getByRole("alertdialog");
        await dialog.waitFor();
        const boxes = await dialog.evaluate((node) => {
          const box = (element) => {
            const rect = element.getBoundingClientRect();
            return { top: Math.round(rect.top), bottom: Math.round(rect.bottom) };
          };
          // A dialog taller than the window scrolls inside itself; scroll each control into view to reach it.
          const reached = (selector) => {
            const control = node.querySelector(selector);
            control.scrollIntoView({ block: "nearest" });
            return box(control);
          };
          return {
            dialog: box(node),
            cancel: reached(".gpc-link-cancel"),
            address: reached(".gpc-link-address"),
            window: innerHeight,
            scrolls: node.scrollHeight > node.clientHeight,
          };
        });
        t.diagnostic(JSON.stringify(boxes));
        assert.ok(
          boxes.dialog.top >= 8 && boxes.dialog.bottom <= boxes.window - 8 + 1,
          "the dialog is inside the window",
        );
        for (const button of [boxes.cancel, boxes.address]) {
          assert.ok(button.top >= 0 && button.bottom <= boxes.window, "each control can be seen");
        }
      },
      page(top),
      { mode: "automatic" },
    );
  });
}

test("the destination tooltip can be hovered, and Escape hides it without moving focus", async () => {
  await withFixture(
    async ({ gmail }) => {
      await gmail.setViewportSize({ width: 1000, height: 700 });
      await gmail.locator("#bad[data-gpc-flag]").waitFor({ state: "attached" });
      const tip = gmail.locator(".gpc-link-tip");
      await gmail.locator("#bad").hover();
      await tip.waitFor();
      // Move the pointer slowly from the link onto the tip.
      const link = await gmail.locator("#bad").boundingBox();
      const box = await tip.boundingBox();
      await gmail.mouse.move(box.x + 10, box.y + box.height / 2, { steps: 12 });
      assert.equal(await tip.isVisible(), true, "the tip stays while the pointer rests on it");
      await gmail.mouse.move(link.x + 600, link.y + 300);
      await tip.waitFor({ state: "hidden" });

      await gmail.locator("#bad").focus();
      await tip.waitFor();
      await gmail.keyboard.press("Escape");
      await tip.waitFor({ state: "hidden" });
      assert.equal(await gmail.evaluate(() => document.activeElement.id), "bad", "focus stays on the link");
      assert.equal(await gmail.getByRole("alertdialog").count(), 0);
      // Leaving and returning shows it again.
      await gmail.locator("#good").focus();
      await gmail.locator("#bad").focus();
      await tip.waitFor();
    },
    page(),
    { mode: "automatic" },
  );
});

test("the flagged-link mark keeps 3:1 on a dark message, and floating borders separate from the page", async (t) => {
  await withFixture(
    async ({ gmail }) => {
      await gmail.locator("#bad[data-gpc-flag]").waitFor({ state: "attached" });
      await installContrast(gmail);
      for (const dark of [false, true]) {
        await paintGmailTheme(gmail, dark);
        await gmail.waitForFunction(
          (tone) => document.querySelector("#bad").getAttribute("data-gpc-flag-theme") === tone,
          dark ? "dark" : "light",
        );
        const mark = await gmail.evaluate(() => {
          const link = document.querySelector("#bad");
          const style = getComputedStyle(link);
          const page = window.gpcContrast.background(link.parentElement);
          const tint = window.gpcContrast.background(link);
          const color = window.gpcContrast.rgb(style.textDecorationColor);
          // Compare the mark with the page behind the link and with the link's own tint.
          const lum = ([r, g, b]) =>
            [r, g, b]
              .map((v) => v / 255)
              .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
              .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
          const contrast = (a, b) => {
            const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
            return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100;
          };
          return { page: contrast(color, page), tint: contrast(color, tint) };
        });
        await gmail.locator("#bad").hover();
        await gmail.locator(".gpc-link-tip").waitFor();
        const border = await gmail.evaluate(() =>
          window.gpcContrast.against(
            getComputedStyle(document.querySelector(".gpc-link-tip")).borderTopColor,
            document.querySelector(".a3s"),
          ),
        );
        await gmail.mouse.move(1, 1);
        t.diagnostic(JSON.stringify({ dark, mark, border }));
        assert.ok(mark.page >= 3, `mark against the page ${mark.page}:1`);
        assert.ok(mark.tint >= 3, `mark against its tint ${mark.tint}:1`);
        assert.ok(border >= 3, `floating border ${border}:1`);
      }
    },
    page(),
    { mode: "automatic" },
  );
});

test("the new sender's mark is neutral, not the finding's red wave, and keeps 3:1 in both themes", async (t) => {
  await withFixture(
    async ({ gmail, context }) => {
      await forgetAllSenders(gmail, context);
      await gmail.locator('#good[data-gpc-flag="new-sender"]').waitFor({ state: "attached" });
      await installContrast(gmail);
      for (const dark of [false, true]) {
        await paintGmailTheme(gmail, dark);
        await gmail.waitForFunction(
          (tone) => document.querySelector("#good").getAttribute("data-gpc-flag-theme") === tone,
          dark ? "dark" : "light",
        );
        const mark = await gmail.evaluate(() => {
          const link = document.querySelector("#good");
          const style = getComputedStyle(link);
          return {
            line: style.textDecorationStyle,
            color: window.gpcContrast.rgb(style.textDecorationColor).slice(0, 3),
            contrast: window.gpcContrast.against(style.textDecorationColor, link),
          };
        });
        t.diagnostic(JSON.stringify({ dark, mark }));
        assert.equal(mark.line, "dotted");
        // The blue-grey of the "Can’t vouch for this sender" banner (report.css, --gpc-risk).
        assert.deepEqual(mark.color, dark ? [181, 201, 229] : [69, 93, 123]);
        assert.ok(mark.contrast >= 3, `mark contrast ${mark.contrast}:1`);
      }
    },
    withArticles(
      '<article class="adn ads"><header class="gE"><span class="gD" name="Ann" email="ann@acme-billing.example">Ann</span></header>' +
        '<div class="ii gt" data-message-id="#msg-f:5002"><div class="a3s aiL">' +
        '<p><a id="good" href="https://acme-billing.example/account">Sign in</a></p>' +
        '<p><a href="https://notes.example/story">Our notes</a></p></div></div></article>',
    ),
    { mode: "automatic", settings: { autoHeaders: false } },
  );
});
