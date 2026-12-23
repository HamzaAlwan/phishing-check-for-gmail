import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";

const readJson = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const manifest = await readJson("../extension/manifest.json");
const pkg = await readJson("../package.json");

test("manifest version matches package.json version", () => {
  assert.equal(manifest.version, pkg.version);
});

test("manifest permissions stay minimal", () => {
  assert.deepEqual(manifest.permissions, ["storage"]);
  assert.deepEqual(manifest.optional_host_permissions, [
    "https://openrouter.ai/*",
    "https://api.openai.com/*",
    "https://api.anthropic.com/*",
    "http://*/*",
    "https://*/*",
  ]);
  assert.equal(manifest.host_permissions, undefined);
  const directives = manifest.content_security_policy.extension_pages.split(";").map((part) => part.trim());
  assert.ok(directives.includes("connect-src https: http:"), directives.join("; "));
  for (const fixed of [
    "default-src 'self'",
    "script-src 'self'",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ])
    assert.ok(directives.includes(fixed), fixed);
  assert.equal(manifest.web_accessible_resources, undefined);
  assert.deepEqual(
    manifest.content_scripts.map((s) => s.matches),
    [["https://mail.google.com/*"]],
  );
});

const readDoc = (path) => readFile(new URL(path, import.meta.url), "utf8");
const readme = await readDoc("../README.md");
const howItWorks = await readDoc("../docs/how-it-works.md");
const ruleRows = (await readDoc("../docs/rules.md"))
  .split("\n")
  .filter((line) => line.startsWith("| ") && !line.startsWith("| Rule") && !line.startsWith("| ---"));

test("the docs describe one feedback button and autosaved settings", () => {
  assert.ok(
    howItWorks.includes(
      "one feedback button (**Missed phishing** on a result without a warning, **False alarm** otherwise)",
    ),
  );
  for (const text of [readme, howItWorks]) assert.ok(!text.includes("save the mode"));
});

test("rule rows in docs/rules.md put the triggering example first", () => {
  assert.ok(ruleRows.length >= 20);
  for (const row of ruleRows) {
    const trigger = row.split("|")[2];
    assert.doesNotMatch(trigger, /\badds? 0 points\b|(?<!\d)0 \/ 100/u, row);
  }
  assert.ok(
    ruleRows.find((row) => row.startsWith("| File-name link text")).includes("path ends in the same file name"),
  );
});

test("rule examples in docs/rules.md match the detector", () => {
  const score = (name, address, links = []) =>
    analyzeMessage({ sender: { name, address }, links, text: "", attachments: [] }).score;
  const link = (text, href) => [{ text, href }];
  const neutral = ["Sam", "sam@neutral.example"];
  assert.equal(score("PayPal", "service@other.example"), 24);
  assert.equal(score("PayPal", "service@paypal.de"), 0);
  assert.equal(score(...neutral, link("your account", "https://paypal-verify.com/login")), 28);
  assert.equal(score(...neutral, link("Maps", "https://www.google.co.uk/maps")), 0);
  const own = analyzeMessage({
    sender: { name: "Sam", address: "a@paypal-verify.com" },
    links: link("Open", "https://paypal-verify.com/login"),
  });
  assert.ok(!own.findings.some(({ code }) => code === "link-lookalike"));
  assert.equal(score(...neutral, link("paypal.de", "https://www.paypal.com/de/home")), 0);
  const safeLinks =
    "https://nam12.safelinks.protection.outlook.com/?url=" + encodeURIComponent("https://evil.example/") + "&data=x";
  assert.equal(score(...neutral, link("shop.example", safeLinks)), 25);
  assert.equal(score(...neutral, link("www.paypal.com", "https://shop.us1.list-manage.com/track/click?u=1")), 25);
  assert.equal(score(...neutral, link("Read more", "https://shop.us1.list-manage.com/track/click?u=1")), 0);
  assert.equal(score(...neutral, link("report.zip", "https://other.example/")), 25);
  assert.equal(score(...neutral, link("report.zip", "https://files.example/dl/report.zip")), 0);
  assert.equal(score(...neutral, link("report.pdf", "https://other.example/")), 0);
  assert.equal(score("Apple Dental", "hello@appledental.example"), 24);
  assert.equal(score("Apple Valley Dental Group", "hello@applevalleydentalgroup.example"), 0);
  const signIn = analyzeMessage({
    sender: { name: "Apple Valley Dental Group", address: "hello@applevalleydentalgroup.example" },
    links: link("Sign in", "https://applevalleydentalgroup.example/login"),
  });
  assert.ok(signIn.findings.some(({ code, points }) => code === "sender-brand-mismatch" && points === 24));
});

test("every CI action is pinned to a full commit SHA", async () => {
  const ci = await readFile(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
  const uses = ci.split("\n").filter((line) => /\buses:/u.test(line));
  assert.ok(uses.length > 0);
  for (const line of uses) assert.match(line, /@[0-9a-f]{40}\b/u);
});
