import assert from "node:assert/strict";
import test from "node:test";
import { openExtensionPage, withFixture } from "./harness.js";

const banner = (gmail) =>
  gmail.evaluate(() => {
    const node = document.querySelector(".gpc-banner");
    return { background: getComputedStyle(node).backgroundColor, theme: node.dataset.gpcTheme };
  });
const paint = (gmail, color) =>
  gmail.evaluate((background) => {
    for (const node of [document.body, document.querySelector("[role=main]")]) node.style.background = background;
    const probe = document.createElement("span");
    document.querySelector("[role=main]").append(probe);
    probe.remove();
  }, color);
const darken = (gmail) => paint(gmail, "rgb(31, 31, 31)");
// Mirrors the opaque background Gmail paints on its own containers.
const lighten = (gmail) => paint(gmail, "rgb(255, 255, 255)");

test("a light Gmail page keeps a light banner on a dark OS", async () => {
  await withFixture(async ({ gmail }) => {
    await gmail.emulateMedia({ colorScheme: "dark" });
    await lighten(gmail);
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await gmail.waitForFunction(() => document.querySelector(".gpc-banner")?.dataset.gpcTheme === "light");
    assert.deepEqual(await banner(gmail), { background: "rgb(255, 255, 255)", theme: "light" });
  });
});

test("a dark Gmail page gets a dark banner on a light OS", async () => {
  await withFixture(async ({ gmail }) => {
    await gmail.emulateMedia({ colorScheme: "light" });
    await darken(gmail);
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await gmail.waitForFunction(() => document.querySelector(".gpc-banner")?.dataset.gpcTheme === "dark");
    assert.deepEqual(await banner(gmail), { background: "rgb(29, 32, 28)", theme: "dark" });
  });
});

test("switching Gmail’s theme updates an open banner", async () => {
  await withFixture(async ({ gmail }) => {
    await gmail.emulateMedia({ colorScheme: "dark" });
    await lighten(gmail);
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await gmail.waitForFunction(() => document.querySelector(".gpc-banner")?.dataset.gpcTheme === "light");
    await darken(gmail);
    await gmail.waitForFunction(() => document.querySelector(".gpc-banner")?.dataset.gpcTheme === "dark");
    assert.equal((await banner(gmail)).background, "rgb(29, 32, 28)");
  });
});

test("a page without a solid background follows the canvas, not the OS", async () => {
  await withFixture(async ({ gmail }) => {
    await gmail.emulateMedia({ colorScheme: "dark" });
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await gmail.waitForFunction(() => document.querySelector(".gpc-banner")?.dataset.gpcTheme === "light");
    assert.deepEqual(await banner(gmail), { background: "rgb(255, 255, 255)", theme: "light" });
    await gmail.evaluate(() => {
      document.documentElement.style.colorScheme = "dark";
      const probe = document.createElement("span");
      document.querySelector("[role=main]").append(probe);
      probe.remove();
    });
    await gmail.waitForFunction(() => document.querySelector(".gpc-banner")?.dataset.gpcTheme === "dark");
  });
});

const labelColor = (gmail) =>
  gmail.evaluate(() => getComputedStyle(document.querySelector(".gpc-banner .gpc-label")).color);
const showsLabel = (gmail, text) =>
  gmail.waitForFunction((expected) => document.querySelector(".gpc-banner .gpc-label")?.textContent === expected, text);

test("a dark banner keeps a different color for each risk", async () => {
  await withFixture(async ({ gmail }) => {
    await gmail.emulateMedia({ colorScheme: "light" });
    await darken(gmail);
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await gmail.waitForFunction(() => document.querySelector(".gpc-banner")?.dataset.gpcTheme === "dark");
    await showsLabel(gmail, "Low risk in available checks");
    const safe = await labelColor(gmail);
    await gmail.locator(".a3s a").evaluate((link) => {
      link.href = "https://different.example/login";
    });
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await showsLabel(gmail, "Suspicious");
    assert.deepEqual([safe, await labelColor(gmail)], ["rgb(154, 231, 203)", "rgb(255, 207, 137)"]);
  });
});

test("the popup keeps the warning color in dark mode", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      await gmail.locator(".a3s a").evaluate((link) => {
        link.href = "https://different.example/login";
      });
      await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
      const control = await openExtensionPage(context, gmail, "popup.html");
      await gmail.bringToFront();
      await control.evaluate(() => chrome.action.openPopup());
      await control.waitForFunction(
        () =>
          chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector(".gpc-label")?.textContent ===
          "Suspicious",
      );
      assert.deepEqual(
        await control.evaluate(() => {
          const doc = chrome.extension.getViews({ type: "popup" })[0].document;
          return {
            dark: doc.defaultView.matchMedia("(prefers-color-scheme: dark)").matches,
            color: doc.defaultView.getComputedStyle(doc.querySelector(".gpc-label")).color,
          };
        }),
        { dark: true, color: "rgb(255, 207, 137)" },
      );
    },
    undefined,
    { args: ["--force-dark-mode"] },
  );
});
