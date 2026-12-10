import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { linkChips } from "../src/ui/link-evidence.js";
import { prepareBrands } from "../src/detection/brands.js";
import { defaultCatalog } from "../src/detection/catalog.js";

const codes = (result) => result.findings.map(({ code }) => code);
const withLink = (text, href, sender = { name: "Sam", address: "sam@neutral.example" }) =>
  analyzeMessage({ sender, links: [{ text, href }] });
const ses = (destination) => `https://abc.r.us-east-1.awstrack.me/L0/${destination}/1/x/y`;

test("SES links are unwrapped and compared", () => {
  assert.ok(
    !codes(withLink("store.example/orders", ses("https:%2F%2Fstore.example%2Forders"))).includes(
      "link-domain-mismatch",
    ),
  );
  const bad = withLink("store.example/orders", ses("https:%2F%2Fevil.example%2F"));
  assert.ok(codes(bad).includes("link-domain-mismatch"));
  assert.ok(bad.findings.find(({ code }) => code === "link-domain-mismatch").details[0].includes("evil.example"));
});

test("opaque trackers explain instead of scoring", () => {
  for (const href of [
    "https://example.r.us-west-1.awstrack.me/opaque",
    "https://shop.us1.list-manage.com/track/click?u=1",
    "https://u123.ct.sendgrid.net/ls/click?upn=x",
    "https://t.hubspotlinks.com/x",
  ]) {
    const result = withLink("Visit shop.example", href);
    assert.deepEqual(codes(result), ["link-tracked"], href);
    assert.equal(result.score, 0, href);
    assert.equal(result.unverifiedLinkCount, 1, href);
  }
});

test("Safe Links and Proofpoint are decoded", () => {
  const safe = "https://nam12.safelinks.protection.outlook.com/?url=https%3A%2F%2Fshop.example%2F&data=x";
  assert.deepEqual(codes(withLink("shop.example", safe)), []);
  const proof = withLink("shop.example", "https://urldefense.proofpoint.com/v2/url?u=https-3A__evil.example_&d=x");
  assert.ok(codes(proof).includes("link-domain-mismatch"));
  const v3 = withLink("shop.example", "https://urldefense.com/v3/__https://evil.example/a?b=1__;!!abc$");
  assert.ok(codes(v3).includes("link-domain-mismatch"));
  const wild = withLink("shop.example", "https://urldefense.com/v3/__https://evil.example/*__;!!abc$");
  assert.deepEqual(codes(wild), ["link-tracked"]);
});

test("a tracker cannot hide a branded sign-in lure", () => {
  const result = withLink("Sign in", "https://shop.us1.list-manage.com/track/click?u=1", {
    name: "PayPal",
    address: "x@other.example",
  });
  assert.ok(codes(result).includes("link-unrelated-login"));
  assert.equal(result.unverifiedLinkCount, 1);
});

test("direct links and tracker lookalikes use ordinary mismatch checks", () => {
  for (const href of ["https://other.example/path", "https://awstrack.me.other.example/path"]) {
    const result = withLink("shop.example", href);
    assert.ok(codes(result).includes("link-domain-mismatch"));
    assert.ok(!result.unverifiedLinkCount);
  }
});

test("X notifications are not a mismatch", () => {
  const result = withLink("example.com/article", "https://t.co/abc");
  assert.ok(!codes(result).includes("link-domain-mismatch"));
  assert.ok(codes(result).includes("link-shortener"));
  assert.equal(result.score, 10);
});

test("two shown domains still mismatch", () => {
  assert.ok(
    codes(withLink("www.paypal.com www.microsoft.com", "https://evil.example/")).includes("link-domain-mismatch"),
  );
});

test("file names and run-on sentences are not domains", () => {
  assert.deepEqual(codes(withLink("report.zip", "https://files.example/dl/report.zip")), []);
  assert.deepEqual(codes(withLink("README.md", "https://code.example/org/repo/blob/main/README.md")), []);
  assert.deepEqual(codes(withLink("Welcome.Shop now", "https://store.example/")), []);
});

test("chips agree with findings", () => {
  assert.deepEqual(linkChips([{ text: "portal.example.co.uk", href: "https://help.example.co.uk/" }]), []);
  assert.deepEqual(linkChips([{ text: "shop.example", href: "https://shop.us1.list-manage.com/track/click?u=1" }]), []);
  const chips = linkChips([{ text: "store.example/orders", href: ses("https:%2F%2Fevil.example%2F") }]);
  assert.equal(chips.length, 1);
  assert.equal(chips[0].host, "evil.example");
});

test("file-like text does not hide a bad destination", () => {
  assert.ok(codes(withLink("invoice.zip", "https://evil.example/")).includes("link-domain-mismatch"));
  assert.ok(codes(withLink("paypal.zip", "https://evil.example/")).includes("link-domain-mismatch"));
  assert.ok(codes(withLink("Download secure-docs.mov", "https://evil.example/x")).includes("link-domain-mismatch"));
  assert.ok(codes(withLink("Get file", "https://invoice.zip/")).includes("link-unusual-suffix"));
});

test("an opaque tracker does not wash out a brand-domain mismatch", () => {
  const tracked = "https://shop.us1.list-manage.com/track/click?u=1";
  for (const text of ["www.paypal.com", "paypal.com/signin", "https://www.paypal.com/signin"]) {
    const result = withLink(text, tracked);
    assert.ok(codes(result).includes("link-domain-mismatch"), text);
    assert.ok(result.findings[0].details[0].includes("click tracking"), text);
  }
  const amazon = withLink("amazon.com/deals", "https://u1.ct.sendgrid.net/ls/click?upn=x", {
    name: "Amazon",
    address: "store-news@amazon.com",
  });
  assert.ok(!codes(amazon).includes("link-domain-mismatch"));
  const news = withLink("shop.example", tracked, { name: "Shop", address: "news@shop.example" });
  assert.deepEqual(codes(news), ["link-tracked"]);
  const chips = linkChips([{ text: "www.paypal.com", href: tracked }], { senderAddress: "sam@neutral.example" });
  assert.equal(chips.length, 1);
  assert.deepEqual(linkChips([{ text: "www.paypal.com", href: tracked }], { senderAddress: "x@paypal.com" }), []);
});

test("brand data is parsed once per catalog, not once per link", () => {
  const first = prepareBrands(defaultCatalog.brands);
  assert.equal(prepareBrands(defaultCatalog.brands), first);
  assert.notEqual(prepareBrands([...defaultCatalog.brands]), first);
});

test("a 500-link digest still checks as Safe without stalling", () => {
  const links = Array.from({ length: 500 }, (_, index) => ({
    text: `Story ${index}`,
    href: `https://site${index}.example/story/${index}`,
  }));
  const message = {
    sender: { name: "Weekly Digest", address: "digest@news.example" },
    links,
    text: "",
    attachments: [],
  };
  const start = performance.now();
  const result = analyzeMessage(message);
  const ms = performance.now() - start;
  assert.equal(result.label, "Safe");
  // Generous bound: only a catastrophic regression should trip this, not a busy CI machine.
  assert.ok(ms < 1000, `took ${ms.toFixed(0)} ms`);
});

test("a Google wrapper inside a decoded tracker is unwrapped", () => {
  const inner = "https://www.google.com/url?q=https://evil.example/login";
  const href = "https://nam12.safelinks.protection.outlook.com/?url=" + encodeURIComponent(inner) + "&data=x";
  const result = withLink("Sign in", href, { name: "Google", address: "x@other.example" });
  assert.ok(codes(result).includes("link-unrelated-login"));
  assert.ok(result.score >= 48, String(result.score));
  assert.ok(result.findings.find(({ code }) => code === "link-unrelated-login").details[0].includes("evil.example"));
  const conflicting = "https://www.google.com/url?q=https://a.example/&url=https://b.example/";
  const unknown = withLink(
    "Open",
    "https://nam12.safelinks.protection.outlook.com/?url=" + encodeURIComponent(conflicting),
  );
  assert.deepEqual(unknown.coverage, ["1 link destination could not be checked."]);
});

test("two domains of the same catalog brand are not a mismatch", () => {
  for (const [text, href] of [
    ["paypal.de", "https://www.paypal.com/de/home"],
    ["outlook.com", "https://outlook.live.com/mail/"],
  ]) {
    const result = withLink(text, href);
    assert.deepEqual(codes(result), [], text);
    assert.deepEqual(linkChips([{ text, href }]), [], text);
  }
  assert.ok(codes(withLink("paypal.com", "https://www.microsoft.com/")).includes("link-domain-mismatch"));
  assert.ok(codes(withLink("paypal.de", "https://evil.example/")).includes("link-domain-mismatch"));
});
