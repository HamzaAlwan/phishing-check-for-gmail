import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { buildPayload, validatePayload } from "../src/ai/payload.js";

const snapshot = {
  sender: { name: "PayPal Support (Jane Doe)", address: "jane.doe@paypa1-secure.example.test" },
  links: [
    { text: "Log in", href: "https://login.evil-site.example.test/a/secret-path?token=abc" },
    { text: "again", href: "https://login.evil-site.example.test/b" },
    { text: "x", href: "https://bit.ly/private123" },
  ],
  text: "We are PayPal. Please confirm your password now. Contact jane.doe@example.test",
  attachments: ["Invoice private-name.PDF", "payroll.xlsm", "noext"],
};
const headers = {
  binding: "strong",
  context: "gmail",
  source: "From Gmail",
  replyTo: null,
  methods: [
    { method: "spf", status: "pass" },
    { method: "dkim", status: "fail" },
    { method: "dmarc", status: "softfail" },
  ],
};
const build = (extra = {}, options = {}) => {
  const snap = { ...snapshot, ...extra };
  return buildPayload({ result: analyzeMessage(snap, { headers: options.headers }), snapshot: snap });
};

test("the payload carries rule codes, authentication, domains and extensions but no names, addresses, URLs or filenames", () => {
  const payload = build({}, { headers });
  assert.deepEqual(payload.authentication, { spf: "pass", dkim: "fail", dmarc: "softfail" });
  assert.deepEqual(payload.sender, { domain: "example.test", claimsBrand: "PayPal" });
  assert.deepEqual(payload.links.domains, ["example.test"]);
  assert.equal(payload.links.count, 3);
  assert.deepEqual(payload.attachments.types.sort(), ["pdf", "xlsm"]);
  assert.ok(payload.findings.every(({ code, count }) => /^[a-z-]+$/u.test(code) && ["one", "several"].includes(count)));
  const text = JSON.stringify(payload);
  for (const secret of [
    "Jane",
    "Doe",
    "jane.doe",
    "secret-path",
    "token=abc",
    "https://",
    "private-name",
    "Invoice",
    "private123",
    "password now",
  ]) {
    assert.ok(!text.includes(secret), secret);
  }
  assert.equal(validatePayload(payload), true);
});

test("an unresolved tracking host is never sent as a final link domain", () => {
  const payload = build({ links: [{ text: "Shop", href: "https://x.r.us-west-1.awstrack.me/opaque" }] });
  assert.equal(payload.partial, true);
  assert.deepEqual(payload.links, {
    count: 1,
    domains: [],
    evidence: [{ shown: null, destination: null, flags: ["tracked"] }],
  });
});

test("AI context distinguishes sender links, hidden destinations and requested actions without exposing text", () => {
  const payload = build(
    {
      sender: { name: "Fixture", address: "help@shop.example" },
      links: [
        { text: "Visit", href: "https://shop.example/path-secret" },
        { text: "Sign in", href: "https://other.example/login?token=private-value" },
        { text: "Read more", href: "https://x.r.us-west-1.awstrack.me/opaque" },
      ],
      text: "Please make a payment. Please share your verification code. Body secret text.",
    },
    { headers },
  );
  assert.deepEqual(payload.context, {
    authenticationSource: "gmail",
    replyTo: "no-difference-reported",
    requests: ["credentials", "payment"],
    links: { senderDomain: 1, otherDomains: 1, unverified: 1, signIn: 1, offDomainSignIn: 1, download: 0 },
    signals: { imagesOnly: false, hiddenText: false, firstContact: false },
  });
  const outgoing = JSON.stringify(payload);
  for (const value of ["path-secret", "private-value", "Body secret text", "Please share", "help@shop.example"])
    assert.ok(!outgoing.includes(value), value);
});

test("authentication is not-checked without imported headers, and unknown statuses become unavailable", () => {
  assert.deepEqual(build().authentication, { spf: "not-checked", dkim: "not-checked", dmarc: "not-checked" });
  const odd = {
    ...headers,
    methods: [
      { method: "spf", status: "weird" },
      { method: "dkim", status: "unavailable" },
    ],
  };
  assert.deepEqual(build({}, { headers: odd }).authentication, {
    spf: "unavailable",
    dkim: "unavailable",
    dmarc: "unavailable",
  });
});

test("the brand claim names the catalog brand, and is null when none is claimed", () => {
  assert.equal(
    build({ sender: { name: "Jane", address: "jane@example.test" }, text: "Hello" }).sender.claimsBrand,
    null,
  );
  assert.equal(
    build({ sender: { name: "Jane", address: "jane@example.test" }, text: "This is Microsoft support." }).sender
      .claimsBrand,
    "Microsoft",
  );
});

test("domain and extension lists are unique and capped at ten", () => {
  const links = Array.from({ length: 25 }, (_, index) => ({ text: "l", href: `https://site${index}-x.com/p` }));
  const attachments = Array.from({ length: 25 }, (_, index) => `file${index}.e${index}x`);
  const payload = build({ links, attachments });
  assert.equal(payload.links.domains.length, 10);
  assert.equal(payload.links.count, 25);
  assert.equal(payload.attachments.types.length, 10);
  assert.equal(validatePayload(payload), true);
});

test("validatePayload rejects extra keys, bad domains, bad extensions, bad statuses and all excerpts", () => {
  const good = build({}, { headers });
  assert.equal(validatePayload(good), true);
  const bad = [
    { ...good, extra: 1 },
    { ...good, partial: "no" },
    { ...good, sender: { ...good.sender, name: "Jane" } },
    { ...good, sender: { domain: "https://evil.example.test/x", claimsBrand: null } },
    { ...good, sender: { domain: "a b.example.test", claimsBrand: null } },
    { ...good, sender: { domain: "a".repeat(250) + ".test", claimsBrand: null } },
    { ...good, sender: { domain: "example.test", claimsBrand: "Not A Brand" } },
    { ...good, links: { count: 1, domains: ["jane@example.test"], evidence: [] } },
    { ...good, links: { count: 1, domains: Array.from({ length: 11 }, (_, i) => `d${i}.test`), evidence: [] } },
    { ...good, links: { count: 1, domains: ["a.test", "a.test"], evidence: [] } },
    { ...good, links: { count: 1, domains: [], url: "x", evidence: [] } },
    { ...good, links: { ...good.links, evidence: [{ shown: null, destination: "https://x.test/a", flags: [] }] } },
    { ...good, links: { ...good.links, evidence: [{ shown: null, destination: null, flags: ["clicked"] }] } },
    { ...good, links: { ...good.links, evidence: [{ shown: null, destination: null, flags: [], url: "x" }] } },
    { ...good, attachments: { types: ["Invoice.pdf"] } },
    { ...good, attachments: { types: ["pdf", "pdf"] } },
    { ...good, attachments: { types: ["abcdefghijk"] } },
    { ...good, authentication: { ...good.authentication, spf: "maybe" } },
    { ...good, authentication: { spf: "pass", dkim: "pass" } },
    { ...good, findings: [{ code: "jane@example.test", count: "one" }] },
    { ...good, findings: [{ code: "link-shortener", count: "one", detail: "x" }] },
    { ...good, excerpt: { text: "x".repeat(2001), truncated: true } },
    { ...good, excerpt: { text: "x", truncated: "yes" } },
    { ...good, excerpt: { text: "x" } },
    { ...good, excerpt: "private string" },
    null,
    [],
    "x",
  ];
  for (const payload of bad) assert.equal(validatePayload(payload), false, JSON.stringify(payload)?.slice(0, 80));
  assert.equal(validatePayload({ ...good, excerpt: { text: "Fixture excerpt", truncated: false } }), false);
  assert.equal(validatePayload({ ...good, sender: { domain: null, claimsBrand: null } }), true);
});

test("authenticationSource has one case per value", () => {
  const source = (extra) => build({}, extra && { headers: extra }).context.authenticationSource;
  assert.equal(source(), "not-checked");
  assert.equal(source({ ...headers, binding: "weak" }), "unverified");
  assert.equal(source({ ...headers, context: "unavailable" }), "unverified");
  assert.equal(source({ ...headers, origin: "gmail" }), "gmail");
  const { source: _label, ...imported } = headers;
  assert.equal(source({ ...imported, origin: "imported" }), "imported");
  // Results from before `origin` existed keep today's rule: only the Gmail label means Gmail.
  assert.equal(source(headers), "gmail");
  assert.equal(source(imported), "imported");
});

test("authenticationSource follows the headers' origin, not the label shown for them", () => {
  const source = (extra) => build({}, { headers: { ...headers, ...extra } }).context.authenticationSource;
  assert.equal(source({ origin: "gmail", source: "Fetched from your mailbox" }), "gmail");
  assert.equal(source({ origin: "imported", source: "From Gmail" }), "imported");
});

test("the origin field never reaches the AI payload", () => {
  const payload = build({}, { headers: { ...headers, origin: "gmail" } });
  assert.equal(validatePayload(payload), true);
  assert.ok(!JSON.stringify(payload).includes("origin"));
  assert.deepEqual(payload, build({}, { headers }));
});
