import assert from "node:assert/strict";
import test from "node:test";
import {
  canvasTheme,
  detectTheme,
  parseColor,
  relativeLuminance,
  themeFromBackgrounds,
} from "../src/providers/gmail-theme.js";

test("parseColor reads computed color forms", () => {
  assert.deepEqual(parseColor("rgb(255, 255, 255)"), { r: 255, g: 255, b: 255, a: 1 });
  assert.equal(parseColor("rgba(0, 0, 0, 0)").a, 0);
  assert.equal(parseColor("rgb(31 31 31 / 0.8)").a, 0.8);
  assert.deepEqual(parseColor("transparent"), { r: 0, g: 0, b: 0, a: 0 });
  assert.equal(parseColor("red"), null);
});

test("luminance separates Gmail light and dark surfaces", () => {
  assert.equal(relativeLuminance({ r: 255, g: 255, b: 255 }), 1);
  assert.ok(relativeLuminance({ r: 0x1f, g: 0x1f, b: 0x1f }) < 0.02);
  assert.ok(relativeLuminance({ r: 0xf6, g: 0xf8, b: 0xfc }) > 0.9);
});

test("the nearest opaque background decides", () => {
  assert.equal(themeFromBackgrounds(["rgba(0, 0, 0, 0)", "rgb(31, 31, 31)", "rgb(255, 255, 255)"]), "dark");
  assert.equal(themeFromBackgrounds(["rgba(0, 0, 0, 0.3)", "rgb(255, 255, 255)"]), "light");
  assert.equal(themeFromBackgrounds(["rgba(0, 0, 0, 0)", "transparent"]), null);
});

test("detectTheme walks parents", () => {
  const parent = { parentElement: null, bg: "rgb(31, 31, 31)" };
  const child = { parentElement: parent, bg: "rgba(0, 0, 0, 0)" };
  assert.equal(
    detectTheme(child, (node) => ({ backgroundColor: node.bg })),
    "dark",
  );
});

test("canvasTheme follows the page color-scheme, using the OS only for light dark", () => {
  assert.equal(
    canvasTheme("normal", () => true),
    "light",
  );
  assert.equal(
    canvasTheme("light dark", () => true),
    "dark",
  );
  assert.equal(
    canvasTheme("light dark", () => false),
    "light",
  );
  assert.equal(
    canvasTheme("dark", () => false),
    "dark",
  );
});

test("detectTheme falls back to the page canvas, not the OS, when nothing is opaque", () => {
  const root = { parentElement: null, bg: "rgba(0, 0, 0, 0)", scheme: "normal" };
  const child = { parentElement: root, bg: "transparent", scheme: "normal" };
  const getStyle = (node) => ({ backgroundColor: node.bg, colorScheme: node.scheme });
  assert.equal(
    detectTheme(child, getStyle, () => true),
    "light",
  );
});
