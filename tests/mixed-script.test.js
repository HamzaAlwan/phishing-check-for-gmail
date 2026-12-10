import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { linkWarning } from "../src/detection/click-risk.js";
import { mixedScript } from "../src/detection/scripts.js";
import { senderDomain } from "../src/detection/domains.js";

const send = (address, links = []) =>
  analyzeMessage({ sender: { name: "Accounts", address }, links, text: "Please see the update.", attachments: [] });
const codes = (result) => result.findings.map(({ code }) => code);
const domainOf = (host) => senderDomain("a@" + host);

test("Latin mixed with look-alike Cyrillic or Greek in one label is found, for a company not in the catalog", () => {
  for (const host of ["nоrthwind.example", "northwіnd-traders.com", "fabrikαm.net", "mail.cоntoso.org"]) {
    const found = mixedScript(domainOf(host));
    assert.ok(found, host);
    assert.equal(found.kind, "mixed", host);
  }
});

test("a label wholly in another alphabet that reads as Latin is found on a Latin suffix", () => {
  assert.equal(mixedScript(domainOf("xn--80ak6aa92e.com"))?.kind, "whole");
  assert.equal(mixedScript(domainOf("аррӏе.com"))?.kind, "whole");
  assert.equal(mixedScript(domainOf("сосо.com"))?.kind, "whole");
});

test("genuine single-alphabet international domains are not flagged", () => {
  for (const host of [
    "münchen.de",
    "bücher.example",
    "пример.рф",
    "президент.рф",
    "кот.рф",
    "почта.бел",
    "ελληνικά.gr",
    "παράδειγμα.ελ",
    "例え.jp",
    "日本語.jp",
    "中文网.cn",
    "한국어.kr",
    "straße.de",
    "café.fr",
    "xn--mnchen-3ya.de",
    "kot.example",
    "northwind.example",
    "сайт.com",
    "яндекс.com",
    "κατι.eu",
    "кот.eu",
    "ırmak.com.tr",
  ]) {
    assert.equal(mixedScript(domainOf(host)), null, host);
  }
});

test("a mixed-alphabet sender adds 28 and reaches Suspicious, not Likely phishing, alone", () => {
  const result = send("billing@nоrthwind-traders.example");
  assert.ok(codes(result).includes("sender-mixed-script"));
  assert.equal(result.findings.find(({ code }) => code === "sender-mixed-script").points, 28);
  assert.match(result.findings.find(({ code }) => code === "sender-mixed-script").details[0], /Latin and Cyrillic/u);
  assert.equal(result.label, "Suspicious");
});

test("a catalog look-alike stays one sender finding", () => {
  const result = send("service@pаypal.com");
  assert.ok(codes(result).includes("sender-lookalike"));
  assert.ok(!codes(result).includes("sender-mixed-script"));
});

test("a mixed-alphabet link adds 28 and interrupts a click", () => {
  const link = { text: "Open the shared folder", href: "https://fabrikαm.net/folder" };
  const result = send("anna@contoso.example", [link]);
  const finding = result.findings.find(({ code }) => code === "link-mixed-script");
  assert.equal(finding?.points, 28);
  assert.equal(result.label, "Suspicious");
  const warning = linkWarning(link, result, { senderAddress: "anna@contoso.example" });
  assert.equal(warning?.kind, "mixed-script");
  assert.match(warning.reason, /another alphabet/u);
  assert.match(warning.reason, /fabrikαm\.net/u);
});

test("links to genuine international domains are untouched", () => {
  const result = send("news@contoso.example", [
    { text: "Stadtplan", href: "https://münchen.de/plan" },
    { text: "Пример", href: "https://пример.рф/" },
  ]);
  assert.equal(result.score, 0);
});
