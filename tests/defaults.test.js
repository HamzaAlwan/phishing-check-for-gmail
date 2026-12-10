import assert from "node:assert/strict";
import test from "node:test";
import { defaultSettings, normalizeSettings, preferenceKeys, unreadSettings } from "../src/settings.js";
import { ONE_CLICK } from "../src/ai/settings.js";
import { oneClickActive } from "../src/session/one-click.js";

test("one-click AI sending is off by default and is not a synced preference", () => {
  // A fresh profile has no consent record; a profile that only connected a provider has none either.
  assert.equal(oneClickActive(undefined, { provider: "openrouter" }), false);
  assert.equal(Object.hasOwn(defaultSettings, ONE_CLICK), false);
  assert.ok(!preferenceKeys.includes(ONE_CLICK));
  assert.ok(!preferenceKeys.some((key) => /one.?click/iu.test(key)));
});

test("a fresh install defaults to Automatic with the header check on for every opened message", () => {
  assert.equal(defaultSettings.mode, "automatic");
  assert.equal(defaultSettings.autoHeaders, true);
  assert.equal(defaultSettings.autoHeadersTargeted, false);
  assert.equal(normalizeSettings({}).autoHeadersTargeted, false);
  assert.equal(normalizeSettings({}).mode, "automatic");
});

test("the automatic header check is on unless the user stored false", () => {
  assert.equal(normalizeSettings({}).autoHeaders, true);
  assert.equal(normalizeSettings({ autoHeaders: undefined }).autoHeaders, true);
  assert.equal(normalizeSettings({ autoHeaders: true }).autoHeaders, true);
  assert.equal(normalizeSettings({ autoHeaders: false }).autoHeaders, false);
  // A stored false stays off whatever else is stored with it.
  assert.equal(normalizeSettings({ mode: "automatic", autoHeaders: false, sensitivity: "high" }).autoHeaders, false);
});

test("settings that were never read start no automatic header check", () => {
  assert.equal(unreadSettings.autoHeaders, false);
  assert.deepEqual({ ...unreadSettings, autoHeaders: true }, defaultSettings);
});

test("only an explicit manual choice stays manual", () => {
  assert.equal(normalizeSettings({ mode: "bogus" }).mode, "automatic");
  assert.equal(normalizeSettings({ mode: "manual" }).mode, "manual");
});

test("the click-time link warning is on by default and only an explicit false turns it off", () => {
  assert.equal(defaultSettings.warnLinks, true);
  assert.equal(normalizeSettings({}).warnLinks, true);
  assert.equal(normalizeSettings({ warnLinks: "no" }).warnLinks, true);
  assert.equal(normalizeSettings({ warnLinks: false }).warnLinks, false);
});

test("message-list markers are on by default, synced, and only an explicit false turns them off", () => {
  assert.equal(defaultSettings.listMarkers, true);
  assert.equal(normalizeSettings({}).listMarkers, true);
  assert.equal(normalizeSettings({ listMarkers: "no" }).listMarkers, true);
  assert.equal(normalizeSettings({ listMarkers: false }).listMarkers, false);
  assert.ok(preferenceKeys.includes("listMarkers"));
});
