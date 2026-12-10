import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { defaultCatalog } from "../src/detection/catalog.js";
import { describeHostname } from "../src/detection/domains.js";
import { foldConfusables } from "../src/detection/normalize.js";

const codes = (result) => result.findings.map(({ code }) => code);

test("regional and owned brand domains are not impersonation", () => {
  const cases = [
    ["PayPal", "service@paypal.de"],
    ["PayPal", "service@paypal.co.uk"],
    ["Amazon", "auto-confirm@amazon.nl"],
    ["Amazon", "auto-confirm@amazon.com.br"],
    ["Amazon", "auto-confirm@amazon.com.mx"],
    ["DHL", "noreply@dhl.co.uk"],
    ["DHL", "noreply@dhl.nl"],
    ["Microsoft", "no-reply@sharepointonline.com"],
    ["Dropbox", "no-reply@docsend.com"],
  ];
  for (const [name, address] of cases) {
    const result = analyzeMessage({ sender: { name, address }, links: [] });
    assert.deepEqual(
      codes(result).filter((code) => code.startsWith("sender-")),
      [],
      address,
    );
  }
});

test("new lure brands are recognized", () => {
  const mismatch = (name, address, text) => codes(analyzeMessage({ sender: { name, address }, links: [], text }));
  assert.ok(mismatch("DocuSign", "dse@docs-review.example").includes("sender-brand-mismatch"));
  assert.ok(mismatch("UPS Delivery", "x@parcel.example").includes("sender-brand-mismatch"));
  assert.deepEqual(mismatch("Jane", "x@parcel.example", "ups and downs"), []);
});

test("zero-width and confusable display names still claim the brand", () => {
  for (const name of ["Pay​Pal", "Раураl"]) {
    const result = analyzeMessage({ sender: { name, address: "x@other.example" }, links: [] });
    assert.ok(codes(result).includes("sender-brand-mismatch"), name);
  }
});

test("body normalization defeats zero-width evasion", () => {
  const result = analyzeMessage({
    sender: { name: "Jane", address: "x@other.example" },
    links: [],
    text: "Please confirm your pass​word",
  });
  assert.ok(codes(result).includes("content-sensitive-request"));
});

test("ideographic dots in link text are read as dots", () => {
  const result = analyzeMessage({
    sender: { name: "Jane", address: "x@other.example" },
    links: [{ text: "paypal。com", href: "https://evil.example/" }],
  });
  assert.ok(codes(result).includes("link-domain-mismatch"));
});

test("new attachment types and trailing dots", () => {
  const check = (name) =>
    codes(
      analyzeMessage({
        sender: { name: "Jane", address: "x@other.example" },
        links: [],
        text: "",
        attachments: [name],
      }),
    );
  for (const name of ["invoice.svg", "doc.one", "setup.iso", "invoice.exe."]) {
    assert.ok(check(name).includes("attachment-risky-type"), name);
  }
  assert.deepEqual(check("logo.png"), []);
});

test("bracketed IPv4 sender is checked, not unavailable", () => {
  const result = analyzeMessage({ sender: { name: "Jane", address: "user@[192.0.2.9]" }, links: [] });
  assert.equal(result.status, "checked");
});

test("catalog integrity", () => {
  const banned = ["ups", "meta", "chase", "zoom", "steam", "booking", "wells", "teams", "office", "live", "outlook"];
  for (const brand of defaultCatalog.brands) {
    assert.ok(brand.aliases.length >= 1, brand.name);
    assert.ok(brand.domains.length >= 1, brand.name);
    for (const domain of brand.domains) {
      assert.equal(domain, domain.toLowerCase());
      assert.ok(!/[:/]/u.test(domain), domain);
      assert.equal(describeHostname(domain).organization, domain, domain);
    }
    for (const host of brand.contentHosts ?? []) {
      assert.equal(host, host.toLowerCase());
      assert.equal(describeHostname(host).organization, host, host);
      assert.ok(!brand.domains.includes(host), host);
    }
    for (const alias of brand.aliases) {
      assert.ok(!banned.includes(alias), alias);
      assert.equal(alias, alias.toLowerCase());
    }
  }
});

// Aliases are compared with folded text, so an alias that changes when folded can never match.
const unfoldedAliases = (brands) =>
  brands.flatMap(({ aliases }) => aliases.filter((alias) => foldConfusables(alias) !== alias));

test("catalog aliases are already folded", () => {
  assert.deepEqual(unfoldedAliases(defaultCatalog.brands), []);
  assert.deepEqual(unfoldedAliases([{ aliases: ["northstar", "turn bank", "office 1", "café"] }]), [
    "turn bank",
    "office 1",
    "café",
  ]);
});

test("aka.ms is a Microsoft short-link domain", () => {
  const result = analyzeMessage({
    sender: { name: "Microsoft", address: "account-security-noreply@accountprotection.microsoft.com" },
    links: [{ text: "Sign in", href: "https://aka.ms/mfasetup" }],
  });
  assert.ok(!codes(result).includes("link-unrelated-login"));
});

test("tenant-hosted SharePoint links are not treated as Microsoft", () => {
  const evil = analyzeMessage({
    sender: { name: "Microsoft 365", address: "alerts@other.example" },
    links: [{ text: "Sign in to view", href: "https://evil-tenant.sharepoint.com/x" }],
  });
  assert.ok(codes(evil).includes("link-unrelated-login"));
  const system = analyzeMessage({
    sender: { name: "Microsoft 365", address: "no-reply@sharepointonline.com" },
    links: [{ text: "Sign in to view", href: "https://contoso.sharepoint.com/:w:/s/team/abc" }],
  });
  assert.deepEqual([system.score, system.label], [24, "Safe"]);
});

test("zero-width characters cannot hide a sign-in cue", () => {
  const result = analyzeMessage({
    sender: { name: "PayPal", address: "x@paypal.com" },
    links: [{ text: "Sign\u200b in", href: "https://unrelated.example/a" }],
  });
  assert.ok(codes(result).includes("link-unrelated-login"));
});
