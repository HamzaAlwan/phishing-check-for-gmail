import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { isBannerSilent } from "../src/session/silence.js";
import { NOT_CHECKED, presentResult, threadRollup } from "../src/ui/guidance.js";

const mail = (fields = {}) => ({
  sender: { name: "Sam", address: "sam@acme.example" },
  links: [],
  text: "Here are the notes from today.",
  attachments: [],
  ...fields,
});
const elsewhere = { links: [{ text: "Read the notes", href: "https://pay.example/page" }] };
const passed = {
  source: "From Gmail",
  context: "gmail",
  methods: ["spf", "dkim", "dmarc"].map((method) => ({ method, status: "pass" })),
};
const quiet = analyzeMessage(mail());
const unvouched = analyzeMessage(mail(elsewhere), { firstContact: true });
const weak = analyzeMessage(mail({ links: [{ text: "Read the notes", href: "http://192.0.2.10/guide" }] }));
const warning = analyzeMessage(mail({ links: [{ text: "shop.example", href: "https://different.example/guide" }] }));
const automatic = { mode: "automatic", hasAsked: false };

test("a result with nothing to act on draws no banner", () => {
  assert.equal(quiet.label, "Safe");
  assert.equal(isBannerSilent(presentResult(quiet), automatic), true);
  assert.equal(weak.label, "Safe");
  assert.ok(weak.score > 0);
  assert.equal(isBannerSilent(presentResult(weak), automatic), true);
});

test("a warning, a new sender, an unread message and an unchecked one keep their banner", () => {
  assert.equal(warning.label, "Suspicious");
  assert.equal(isBannerSilent(presentResult(warning), automatic), false);
  assert.ok(unvouched.unvouched);
  assert.equal(isBannerSilent(presentResult(unvouched), automatic), false);
  assert.equal(isBannerSilent(presentResult(quiet, { healthBroken: true }), automatic), false);
  assert.equal(isBannerSilent(presentResult(null), automatic), false);
  assert.equal(isBannerSilent(presentResult(analyzeMessage({ sender: null, links: null })), automatic), false);
});

test("a check the reader asked for shows its banner, and so does Manual mode", () => {
  assert.equal(isBannerSilent(presentResult(quiet), { mode: "automatic", hasAsked: true }), false);
  assert.equal(isBannerSilent(presentResult(quiet), { mode: "manual", hasAsked: false }), false);
});

test("a banner that showed a warning stays when the warning is cleared", () => {
  assert.equal(isBannerSilent(presentResult(quiet), { ...automatic, hasWarned: true }), false);
});

test("a score shows only when something is behind it", () => {
  assert.equal(presentResult(quiet).score, "");
  assert.equal(presentResult(unvouched).score, "");
  assert.equal(presentResult(weak).score, weak.score + " / 100");
  assert.equal(presentResult(warning).score, warning.score + " / 100");
});

test("passed authentication never stands alone as good news", () => {
  const caution = "Authentication passed, but that alone does not make an email safe.";
  for (const result of [quiet, unvouched, weak, warning]) {
    assert.equal(presentResult({ ...result, authentication: passed }).authPrompt, caution);
  }
});

test("a result without a warning says what the rules never read; a warning has its own advice", () => {
  for (const result of [quiet, unvouched, weak]) assert.equal(presentResult(result).limits, NOT_CHECKED);
  assert.equal(presentResult(warning).limits, "");
  assert.equal(presentResult(null).limits, "");
});

test("the thread summary counts only messages that have something to show", () => {
  assert.equal(threadRollup(["Safe", "Safe"]), "");
  assert.equal(threadRollup(["Safe", "Safe", "Suspicious"]), "1 suspicious");
});
