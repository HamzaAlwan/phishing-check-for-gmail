import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";

const codes = (result) => result.findings.map(({ code }) => code);
const run = (sender, text, links = [], extra = {}) => analyzeMessage({ sender, links, text, attachments: [] }, extra);
const signIn = (href) => [{ text: "Sign in", href }];

test("the fake Google Security sender with a password request and an off-domain sign-in link is Likely phishing", () => {
  const result = run(
    { name: "Google Security", address: "google.security.alerts@gmail.com" },
    "Unusual activity was detected. Please confirm your password to keep access.",
    signIn("https://account-verify.example/login"),
  );
  assert.equal(result.label, "Likely phishing", String(result.score));
});

test("a credential request with an off-domain sign-in link and pressure reaches Likely phishing without any brand", () => {
  const result = run(
    { name: "IT Helpdesk", address: "helpdesk@corp-mail.example" },
    "Your account will be suspended within 24 hours. Please confirm your password to keep your mailbox.",
    signIn("https://mailbox-renew.example/login"),
  );
  assert.ok(codes(result).includes("combo-credential-signin"));
  assert.equal(result.label, "Likely phishing", String(result.score));
  assert.ok(result.scoreParts.combination > 0);
});

test("a credential request with an off-domain sign-in link and no pressure is at least Suspicious", () => {
  const result = run(
    { name: "IT Helpdesk", address: "helpdesk@corp-mail.example" },
    "Please confirm your password.",
    signIn("https://mailbox-renew.example/login"),
  );
  assert.notEqual(result.label, "Safe");
});

test("no single signal triggers a combination", () => {
  for (const [text, links] of [
    ["Please confirm your password.", []],
    ["Your weekly summary is ready.", signIn("https://mailbox-renew.example/login")],
    ["Act within 24 hours.", signIn("https://mailbox-renew.example/login")],
  ]) {
    const result = run({ name: "Team", address: "team@corp-mail.example" }, text, links);
    assert.ok(!codes(result).some((code) => code.startsWith("combo-")), text);
  }
});

test("real sign-in pages and the sender's own domain do not count as off-domain", () => {
  for (const href of [
    "https://login.microsoftonline.com/common",
    "https://acme.okta.com/app",
    "https://accounts.google.com/signin",
    "https://portal.corp-mail.example/login",
  ]) {
    const result = run(
      { name: "IT", address: "it@corp-mail.example" },
      "Your password expires in 3 days. Please update your password.",
      signIn(href),
    );
    assert.ok(!codes(result).includes("combo-credential-signin"), href);
    assert.equal(result.label, "Safe", href);
  }
});

test("a brand claim, a credential request and a link problem add a combination", () => {
  const result = run({ name: "PayPal", address: "service@pay-notice.example" }, "Please verify your password.", [
    { text: "www.paypal.com", href: "https://pay-notice-check.example/x" },
  ]);
  assert.ok(codes(result).includes("combo-brand-credential-link"));
  assert.equal(result.label, "Likely phishing", String(result.score));
});

test("a payment request with a different-organization Reply-To or a link problem adds a combination", () => {
  const headers = {
    binding: "strong",
    context: "gmail",
    source: "From Gmail",
    replyTo: { address: "ap@other-org.example", external: true },
    methods: ["spf", "dkim", "dmarc"].map((method) => ({ method, status: "pass" })),
  };
  const result = run({ name: "Accounts", address: "ar@vendor.example" }, "Please pay invoice 1042 today.", [], {
    headers,
  });
  assert.ok(codes(result).includes("combo-payment-context"), codes(result).join());
  const plain = run({ name: "Accounts", address: "ar@vendor.example" }, "Please pay invoice 1042 today.");
  assert.ok(!codes(plain).includes("combo-payment-context"));
  assert.equal(plain.label, "Safe");
});
