// SPF, DKIM and DMARC explain themselves in plain words on hover and on keyboard focus.
import assert from "node:assert/strict";
import test from "node:test";
import { thread, withFixture } from "./harness.js";

// The link leaves for a site that carries the sender's name, so it stays a mismatch after Gmail's DMARC pass is read.
const mismatched = thread.replace("https://support.shop.example/help", "https://shop-account.example/login");

const settled = (gmail) =>
  gmail.waitForFunction(
    () => document.getAnimations().length === 0 && !document.querySelector(".gpc-banner[data-motion]"),
  );

const source = [
  "Received: from relay.shop.example by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
  "Authentication-Results: mx.google.com; spf=pass; dkim=pass; dmarc=pass header.from=shop.example",
  "From: help@shop.example",
  "",
  "Body",
].join("\n");

// The row sits in the top bar when no rule matched, and at the bottom of the details when one did.
for (const [place, fixture, reduced] of [
  ["in the top bar", thread, false],
  ["at the bottom of the details", mismatched, false],
  ["at the bottom of the details with reduced motion, after closing and reopening Details", mismatched, true],
])
  test(`SPF, DKIM and DMARC ${place} each explain themselves on hover and on keyboard focus, unclipped`, async (t) => {
    await withFixture(async ({ gmail, context }) => {
      if (reduced) await gmail.emulateMedia({ reducedMotion: "reduce" });
      await context.route(
        (url) => url.searchParams.get("view") === "om",
        (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: "<pre>" + source + "</pre>" }),
      );
      await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
      const banner = gmail.locator(".gpc-banner");
      await banner.getByRole("button", { name: "Check headers", exact: true }).click();
      await banner.getByRole("button", { name: "Headers retrieved", exact: true }).waitFor();
      const toggle = banner.locator(".gpc-details-toggle");
      if ((await toggle.isVisible()) && (await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
      if (reduced) {
        // Audit A2: with no transition, nothing may leave the banner marked as moving.
        await toggle.click();
        await toggle.click();
        assert.equal(await toggle.getAttribute("aria-expanded"), "true");
      }
      await settled(gmail);
      assert.equal((await banner.locator(".gpc-details .gpc-auth").count()) === 1, fixture === mismatched);
      assert.deepEqual(await banner.locator(".gpc-auth-methods dt").allTextContents(), ["SPF", "DKIM", "DMARC"]);
      // Each term is a real button inside its <dt>, at least 24px tall, still three tab stops.
      const terms = banner.locator(".gpc-auth-methods dt > button");
      assert.equal(await terms.count(), 3);
      for (const height of await terms.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height)))
        assert.ok(height >= 24);
      for (const [index, words] of [
        [0, /allowed to send mail/u],
        [1, /valid signature/u],
        [2, /forged From address/u],
      ]) {
        const term = terms.nth(index);
        const tip = gmail.locator("#" + (await term.getAttribute("aria-describedby")));
        assert.equal(await tip.getAttribute("role"), "tooltip");
        assert.equal(await tip.evaluate((node) => getComputedStyle(node).visibility), "hidden");
        await term.hover();
        await gmail.waitForFunction(
          (id) => getComputedStyle(document.getElementById(id)).opacity === "1",
          await tip.getAttribute("id"),
        );
        assert.match(await tip.textContent(), words);
        assert.match(await tip.textContent(), /Pass: the check succeeded/u);
        // Every corner of the tip is really painted and reachable: not clipped by the details region, inside the window.
        const shown = await tip.evaluate((node) => {
          const { left, top, right, bottom } = node.getBoundingClientRect();
          // Six pixels in: a point closer to the corner lies outside the tip's 8px rounding.
          const inside = [
            [left + 6, top + 6],
            [right - 6, top + 6],
            [left + 6, bottom - 6],
            [right - 6, bottom - 6],
          ].every(([x, y]) => node.contains(document.elementFromPoint(x, y)));
          return {
            inside,
            inWindow: left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight,
            width: right - left,
          };
        });
        t.diagnostic(JSON.stringify(shown));
        assert.deepEqual({ inside: shown.inside, inWindow: shown.inWindow }, { inside: true, inWindow: true });
        await gmail.mouse.move(0, 0);
        await gmail.waitForFunction(
          (id) => getComputedStyle(document.getElementById(id)).visibility === "hidden",
          await tip.getAttribute("id"),
        );
      }
      const dmarc = terms.nth(2);
      const tipId = await dmarc.getAttribute("aria-describedby");
      await dmarc.focus();
      await gmail.waitForFunction(
        (id) => getComputedStyle(document.getElementById(id)).visibility === "visible",
        tipId,
      );
      await gmail.keyboard.press("Escape");
      await gmail.waitForFunction((id) => getComputedStyle(document.getElementById(id)).visibility === "hidden", tipId);
      assert.equal(
        await gmail.evaluate(() => document.activeElement.textContent),
        "DMARC",
        "Escape keeps focus on the term",
      );
      // A slow pointer can travel from the term onto the tip without losing it.
      await dmarc.hover();
      await gmail.waitForFunction(
        (id) => getComputedStyle(document.getElementById(id)).visibility === "visible",
        tipId,
      );
      const termBox = await dmarc.boundingBox();
      const tipBox = await gmail.locator("#" + tipId).boundingBox();
      await gmail.mouse.move(termBox.x + 4, tipBox.y + 12, { steps: 15 });
      assert.equal(await gmail.locator("#" + tipId).evaluate((node) => getComputedStyle(node).visibility), "visible");
      // A tip opened by hover alone, with focus elsewhere, also closes on Escape (WCAG 1.4.13).
      await gmail.mouse.move(0, 0);
      await gmail.evaluate(() => document.activeElement.blur());
      const spf = terms.nth(0);
      const spfTip = await spf.getAttribute("aria-describedby");
      await spf.hover();
      await gmail.waitForFunction(
        (id) => getComputedStyle(document.getElementById(id)).visibility === "visible",
        spfTip,
      );
      assert.equal(await gmail.evaluate(() => document.activeElement === document.body), true);
      // Gmail's own Escape (close compose, close search) still gets the key: the tip only closes.
      await gmail.evaluate(() => {
        window.bodyKeys = [];
        document.body.addEventListener("keydown", (event) => {
          // Read after the other listeners ran.
          setTimeout(() => window.bodyKeys.push({ key: event.key, prevented: event.defaultPrevented }));
        });
      });
      await gmail.keyboard.press("Escape");
      await gmail.waitForFunction(
        (id) => getComputedStyle(document.getElementById(id)).visibility === "hidden",
        spfTip,
      );
      await gmail.waitForFunction(() => window.bodyKeys.length > 0, null, { timeout: 2000 }).catch(() => {});
      assert.deepEqual(await gmail.evaluate(() => window.bodyKeys), [{ key: "Escape", prevented: false }]);
      // It shows again once the pointer leaves and comes back.
      await gmail.mouse.move(0, 0);
      await spf.hover();
      await gmail.waitForFunction(
        (id) => getComputedStyle(document.getElementById(id)).visibility === "visible",
        spfTip,
      );
    }, fixture);
  });
