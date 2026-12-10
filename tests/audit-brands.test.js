import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";

const codes = (result) => result.findings.map(({ code }) => code);
const check = (name, address, extra = {}) =>
  analyzeMessage({ sender: { name, address }, links: [], text: "", attachments: [], ...extra });
const linkFrom = (href, sender = { name: "Alex", address: "alex@neutral.example" }, text = "Open") =>
  analyzeMessage({ sender, links: [{ text, href }], text: "", attachments: [] });

test("a brand name on a consumer mailbox of that brand's own free mail scores like any other free mailbox", () => {
  const other = check("PayPal", "x@gmail.com");
  for (const [name, address] of [
    ["Microsoft account team", "x@outlook.com"],
    ["Apple Support", "x@icloud.com"],
    ["Google Security", "x@gmail.com"],
    ["Microsoft", "x@hotmail.com"],
  ]) {
    const result = check(name, address);
    assert.ok(codes(result).includes("sender-brand-mismatch"), address);
    assert.ok(codes(result).includes("sender-free-mail"), address);
    assert.ok(result.score >= other.score, `${address} ${result.score}`);
  }
});

test("the brand's own service subdomains are still the brand", () => {
  for (const [name, address] of [
    ["Microsoft account team", "account-security-noreply@accountprotection.microsoft.com"],
    ["Google", "no-reply@accounts.google.com"],
    ["Apple", "noreply@insideicloud.icloud.com"],
    ["Outlook Team", "no-reply@mail.outlook.com"],
  ]) {
    assert.deepEqual(
      codes(check(name, address)).filter((code) => code.startsWith("sender-")),
      [],
      address,
    );
  }
  assert.deepEqual(codes(check("Jane Doe", "jane@gmail.com")), []);
});

test("exact brand label on a country-code suffix is a weak finding that stays below Suspicious", () => {
  for (const [name, address] of [
    ["Amazon.com.be", "auto-confirm@amazon.com.be"],
    ["Amazon", "auto-confirm@amazon.ie"],
    ["PayPal", "service@paypal.at"],
    ["Netflix", "info@netflix.cz"],
  ]) {
    const result = check(name, address);
    assert.ok(!codes(result).includes("sender-lookalike"), address);
    assert.equal(result.label, "Safe", `${address} ${result.score}`);
  }
  const regional = check("Shop", "news@netflix.cz");
  assert.ok(codes(regional).includes("sender-brand-regional"));
  for (const href of [
    "https://accounts.google.de/signin",
    "https://support.google.co.uk/mail",
    "https://www.amazon.ie/gp/your-orders",
  ]) {
    const result = linkFrom(href);
    assert.ok(!codes(result).includes("link-lookalike"), href);
    assert.equal(result.label, "Safe", href);
  }
  const claimed = linkFrom(
    "https://www.paypal.at/signin",
    { name: "PayPal", address: "orders@shop-mail.example" },
    "Sign in",
  );
  assert.ok(codes(claimed).includes("link-brand-regional"));
  assert.ok(!codes(claimed).includes("link-unrelated-login"));
  // The brand's own mail linking to its regional site adds nothing.
  assert.deepEqual(
    codes(
      linkFrom(
        "https://support.google.co.uk/mail",
        { name: "Google", address: "no-reply@accounts.google.com" },
        "Help",
      ),
    ),
    [],
  );
});

test("exact brand label on a generic or watchlist suffix is strong, in senders and links", () => {
  for (const address of ["x@paypal.net", "x@netflix.xyz", "x@amazon.shop"]) {
    assert.ok(codes(check("Support", address)).includes("sender-lookalike"), address);
  }
  const link = linkFrom("https://paypal.xyz/login", undefined, "Log in");
  assert.ok(codes(link).includes("link-lookalike"));
  assert.ok(link.score >= 25, String(link.score));
});

test("typos are caught across suffixes, and visual substitutions on five-letter brands", () => {
  for (const address of ["x@paypall.net", "x@appie.com", "x@paypai.de", "x@amazom.org", "x@netfllx.co"]) {
    assert.ok(codes(check("Team", address)).includes("sender-lookalike"), address);
  }
  assert.ok(codes(linkFrom("https://paypall.net/login")).includes("link-lookalike"));
});

test("ordinary words and real domains near five-letter brands stay quiet", () => {
  for (const address of [
    "x@apply.com",
    "x@ample.com",
    "x@email.cz",
    "x@adore.com",
    "x@maple.org",
    "x@cloud.com",
    "x@cloud.de",
    "x@seznam.cz",
    "x@feder.de",
    "x@apple.ie",
  ]) {
    const result = check("Sales", address);
    assert.ok(!codes(result).includes("sender-lookalike"), address);
    assert.equal(result.label, "Safe", address);
  }
});
