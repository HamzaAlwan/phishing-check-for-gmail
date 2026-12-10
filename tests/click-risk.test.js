import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { linkWarning } from "../src/detection/click-risk.js";
import { splitHost } from "../src/ui/host.js";

const neutral = { name: "Sam", address: "sam@neutral.example" };

function warnings(links, sender = neutral) {
  const result = analyzeMessage({ sender, links, text: "Hello", attachments: [] });
  return links.map((link) => linkWarning(link, result, { senderAddress: sender.address }));
}

test("a link whose text shows another domain is interrupted and names both", () => {
  const [warning] = warnings([{ text: "paypal.com", href: "https://evil-site.net/login" }]);
  assert.equal(warning.kind, "mismatch");
  assert.equal(warning.shown, "paypal.com");
  assert.equal(warning.destination, "evil-site.net");
  assert.match(warning.reason, /paypal\.com/u);
  assert.match(warning.reason, /evil-site\.net/u);
});

test("ordinary links are never interrupted, even next to a flagged one", () => {
  const [bad, good, plain] = warnings([
    { text: "paypal.com", href: "https://evil-site.net/login" },
    { text: "shop.example", href: "https://shop.example/help" },
    { text: "Read more", href: "https://news.example/story" },
  ]);
  assert.ok(bad);
  assert.equal(good, null);
  assert.equal(plain, null);
});

test("a link to a look-alike of a known brand is interrupted", () => {
  const [warning] = warnings([{ text: "Open your account", href: "https://paypa1.com/account" }]);
  assert.equal(warning.kind, "lookalike");
  assert.equal(warning.destination, "paypa1.com");
  assert.match(warning.reason, /PayPal/u);
});

// Some look-alikes count only because the sender claims that brand; the click warning agrees with the report.
test("a look-alike that counts because the sender claims the brand is interrupted too", () => {
  for (const [name, href, brand] of [
    ["Microsoft Outlook", "https://outlook-secure.example/x", /Microsoft/u],
    ["Chase Bank", "https://chasse.com/x", /Chase/u],
    ["PayPal", "https://paypa1.com/x", /PayPal/u],
  ]) {
    const [warning] = warnings([{ text: "Read the message", href }], { name, address: "x@neutral.example" });
    assert.equal(warning?.kind, "lookalike", name);
    assert.match(warning.reason, brand, name);
  }
});

test("a link to a bare IP address is interrupted", () => {
  const [warning] = warnings([{ text: "View invoice", href: "http://192.0.2.10/invoice" }]);
  assert.equal(warning.kind, "ip");
  assert.equal(warning.destination, "192.0.2.10");
});

test("a sign-in link away from the claimed brand is interrupted; the brand's own sign-in link is not", () => {
  const sender = { name: "PayPal", address: "service@paypal-alerts.example" };
  const [away, own] = warnings(
    [
      { text: "Sign in", href: "https://secure-check.example/session" },
      { text: "Sign in", href: "https://www.paypal.com/signin" },
    ],
    sender,
  );
  assert.equal(away.kind, "signin");
  assert.equal(away.destination, "secure-check.example");
  assert.equal(own, null);
});

test("weak link signals alone never interrupt", () => {
  const [shortener, suffix] = warnings([
    { text: "Details", href: "https://bit.ly/abc" },
    { text: "Details", href: "https://shop.zip/abc" },
  ]);
  assert.equal(shortener, null);
  assert.equal(suffix, null);
});

test("an opaque click tracker is not interrupted because its destination is unknown", () => {
  const [warning] = warnings([{ text: "paypal.com", href: "https://example.r.us-west-1.awstrack.me/opaque" }]);
  assert.equal(warning, null);
});

test("nothing is interrupted without a checked result", () => {
  const link = { text: "paypal.com", href: "https://evil-site.net/login" };
  assert.equal(linkWarning(link, null, {}), null);
  assert.equal(linkWarning(link, { status: "unavailable", findings: [] }, {}), null);
  assert.equal(linkWarning({ text: "x", href: "mailto:a@b.example" }, { status: "checked", findings: [] }, {}), null);
});

test("a warning carries the registrable domain and marks cut link text", () => {
  const long = "secure-login.account-verification.customer-support-portal.billing.different-domain-name.example";
  assert.ok(long.length >= 90);
  const [mismatch] = warnings([{ text: "paypal.com", href: `https://${long}/login` }]);
  assert.equal(mismatch.destination, long);
  assert.equal(mismatch.registrable, "different-domain-name.example");
  const [ip] = warnings([{ text: "View the invoice " + "for October ".repeat(10), href: "http://192.0.2.10/invoice" }]);
  assert.equal(ip.registrable, "192.0.2.10");
  assert.ok(ip.text.length <= 80);
  assert.ok(ip.text.endsWith("…"));
  const [short] = warnings([{ text: "View invoice", href: "http://192.0.2.10/invoice" }]);
  assert.equal(short.text, "View invoice");
  const [brand] = warnings([{ text: "paypal.com", href: "https://paypal.com.account-verify.example/login" }]);
  assert.equal(brand.registrable, "account-verify.example");
});

test("splitHost singles out the registrable domain, including internationalised and IP hosts", () => {
  assert.deepEqual(splitHost("paypal.com.account-verify.example", "account-verify.example"), {
    prefix: "paypal.com.",
    domain: "account-verify.example",
  });
  assert.deepEqual(splitHost("xn--pypal-4ve.example", "xn--pypal-4ve.example"), {
    prefix: "",
    domain: "xn--pypal-4ve.example",
  });
  assert.deepEqual(splitHost("login.xn--pypal-4ve.example", "xn--pypal-4ve.example"), {
    prefix: "login.",
    domain: "xn--pypal-4ve.example",
  });
  assert.deepEqual(splitHost("192.0.2.10", "192.0.2.10"), { prefix: "", domain: "192.0.2.10" });
  assert.deepEqual(splitHost("odd.example", ""), { prefix: "", domain: "odd.example" });
});

// The hosts the report names in its link-lookalike details ("A link goes to <host>, which imitates <brand>.").
function lookalikeHosts(result) {
  const finding = result.findings.find(({ code, points }) => code === "link-lookalike" && points > 0);
  return new Set(
    (finding?.details ?? [])
      .map((detail) => /^A link goes to (\S+), which imitates /u.exec(detail)?.[1])
      .filter(Boolean),
  );
}

test("every link the report flags as a look-alike gets a warning, also when the links imitate different brands", () => {
  const sender = { name: "Chase Bank", address: "x@neutral.example" };
  const links = [
    { text: "Read", href: "https://paypa1.com/x" },
    { text: "Read", href: "https://chasse.com/x" },
  ];
  const result = analyzeMessage({ sender, links, text: "Hello", attachments: [] });
  assert.deepEqual([...lookalikeHosts(result)], ["paypa1.com", "chasse.com"]);
  const [paypal, chase] = links.map((link) => linkWarning(link, result, { senderAddress: sender.address }));
  assert.equal(paypal?.kind, "lookalike");
  assert.match(paypal.reason, /looks like PayPal/u);
  assert.equal(chase?.kind, "lookalike");
  assert.match(chase.reason, /looks like Chase/u);
});

test("for every corpus message and its evasion variants, each link behind a link-lookalike finding gets a warning", async () => {
  const { corpus, corpusOptions } = await import("./fixtures/corpus.js");
  const { variants } = await import("./fixtures/evasions.js");
  const { inspectLink } = await import("../src/detection/links.js");
  const { defaultCatalog } = await import("../src/detection/catalog.js");
  const { senderDomain } = await import("../src/detection/domains.js");
  const cases = [
    ...corpus.map((entry) => ({ entry, key: entry.id, snapshot: entry.snapshot })),
    ...Array.from(variants(corpus), ({ entry, key, snapshot }) => ({ entry, key, snapshot })),
  ];
  let flagged = 0;
  for (const { entry, key, snapshot } of cases) {
    const result = analyzeMessage(snapshot, corpusOptions(entry));
    const hosts = lookalikeHosts(result);
    if (!hosts.size) continue;
    const senderAddress = snapshot.sender?.address;
    const senderOrganization = senderDomain(senderAddress)?.organization;
    for (const link of snapshot.links ?? []) {
      const host = inspectLink(link, defaultCatalog, { senderOrganization }).destination?.host;
      if (!hosts.has(host)) continue;
      flagged++;
      assert.notEqual(linkWarning(link, result, { senderAddress }), null, `${key}: ${link.href}`);
    }
  }
  assert.ok(flagged > 0, `the corpus holds look-alike links (${flagged})`);
});
