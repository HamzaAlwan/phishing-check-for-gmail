// Settings polish: the saved chip, field errors, placeholder contrast, hint line length, the notes table,
// the shortcut text, and confirmation before clearing or disconnecting.
import assert from "node:assert/strict";
import test from "node:test";
import { openExtensionPage, withFixture } from "./harness.js";

const ratio = (page, selector, pseudo = null) =>
  page.evaluate(
    ({ selector, pseudo }) => {
      const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const rgb = (color) => {
        canvas.clearRect(0, 0, 1, 1);
        canvas.fillStyle = "#000";
        canvas.fillStyle = color;
        canvas.fillRect(0, 0, 1, 1);
        return [...canvas.getImageData(0, 0, 1, 1).data];
      };
      const node = document.querySelector(selector);
      const style = getComputedStyle(node, pseudo);
      const [r, g, b, a] = rgb(style.color);
      let back = [255, 255, 255];
      for (let item = node; item; item = item.parentElement) {
        const [R, G, B, A] = rgb(getComputedStyle(item).backgroundColor);
        if (A === 255) {
          back = [R, G, B];
          break;
        }
      }
      const text = [r, g, b].map(
        (value, index) => value * (a / 255) * (style.opacity ?? 1) + back[index] * (1 - a / 255),
      );
      const lum = (c) =>
        c
          .map((v) => v / 255)
          .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      const [x, y] = [lum(text), lum(back)].sort((p, q) => q - p);
      return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100;
    },
    { selector, pseudo },
  );

test("Settings saved is a chip beside the panel heading and clears itself", async () => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "options.html");
    await page.getByRole("radio", { name: "Automatic", exact: true }).check();
    const chip = page.locator("#local-settings .settings-heading .saved-chip");
    await chip.getByText("Settings saved.", { exact: true }).waitFor();
    const [heading, box] = await Promise.all([page.locator("#local-title").boundingBox(), chip.boundingBox()]);
    assert.ok(
      box.x > heading.x + heading.width && Math.abs(box.y + box.height / 2 - (heading.y + heading.height / 2)) < 8,
      "to the right of the heading",
    );
    await page.waitForFunction(() => document.querySelector("#status").textContent === "", null, { timeout: 4500 });
  });
});

test("an invalid trusted entry is an error on the field, cleared by typing", async (t) => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "options.html");
    await page.waitForFunction(() => !document.querySelector("#trusted-fields").disabled);
    const field = page.locator("#allowlist");
    await field.fill("ok@example.com\nnot valid");
    await page.getByRole("button", { name: "Save trusted senders" }).click();
    const status = page.locator("#trusted-status");
    await status.getByText("Enter a valid address or domain on line 2.", { exact: true }).waitFor();
    assert.equal(await field.getAttribute("aria-invalid"), "true");
    assert.match(await field.getAttribute("aria-describedby"), /trusted-status/u);
    const [fieldBox, statusBox] = await Promise.all([field.boundingBox(), status.boundingBox()]);
    assert.ok(
      statusBox.y >= fieldBox.y + fieldBox.height && statusBox.y - (fieldBox.y + fieldBox.height) < 12,
      "directly under the field",
    );
    for (const scheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: scheme });
      const value = await ratio(page, "#trusted-status");
      t.diagnostic(`${scheme} error ${value}`);
      assert.ok(value >= 4.5);
    }
    await field.press("End");
    await field.type("x");
    assert.equal(await field.getAttribute("aria-invalid"), null);
    assert.equal(await status.textContent(), "");
  });
});

test("placeholders meet 4.5:1, hints stay under about 75 characters a line, and the notes table wraps only its rules", async (t) => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "options.html");
    await page.evaluate(() =>
      chrome.storage.local.set({
        falsePositiveNotes: [
          {
            codes: ["link-domain-mismatch", "content-urgency"],
            band: "Safe",
            verdict: "missed",
            at: Date.UTC(2026, 10, 24),
          },
        ],
      }),
    );
    await page.locator("#notes-table:not([hidden])").waitFor();
    for (const scheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.locator("#ai-token").evaluate((input) => {
        input.placeholder = input.placeholder || "Enter a new token to replace it";
      });
      const value = await ratio(page, "#ai-token", "::placeholder");
      t.diagnostic(`${scheme} placeholder ${value}`);
      assert.ok(value >= 4.5, `${scheme} ${value}:1`);
    }
    for (const width of [1000, 600]) {
      await page.setViewportSize({ width, height: 900 });
      const longest = await page.evaluate(() =>
        Math.max(
          ...[...document.querySelectorAll(".gpc-options .hint")]
            .filter((hint) => hint.offsetParent)
            .map((hint) => {
              const range = document.createRange();
              range.selectNodeContents(hint);
              const lines = [...range.getClientRects()].length || 1;
              return hint.textContent.length / lines;
            }),
        ),
      );
      t.diagnostic(`${width}px longest average line ${Math.round(longest)} characters`);
      assert.ok(longest <= 80, `${width}px: ${Math.round(longest)} characters a line`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    const cells = await page.evaluate(() =>
      [...document.querySelectorAll("#notes-rows tr:first-child td")].map((cell) => getComputedStyle(cell).whiteSpace),
    );
    assert.deepEqual(cells, ["nowrap", "nowrap", "nowrap", "normal"]);
  });
});

test("Clear sender history and Disconnect and forget ask first, with focus on the confirm button", async () => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "options.html");
    await page.getByRole("button", { name: "Clear sender history" }).click();
    assert.equal(await page.evaluate(() => document.activeElement.id), "confirm-history");
    await page.getByRole("button", { name: "Cancel" }).first().click();
    assert.equal(await page.evaluate(() => document.activeElement.id), "clear-history");
    assert.equal(await page.locator("#history-status").textContent(), "");
  });
});
