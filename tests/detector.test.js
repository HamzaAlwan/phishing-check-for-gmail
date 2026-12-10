import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";

test("a routine message with an affiliated link has no findings", () => {
  const result = analyzeMessage({
    sender: { name: "PayPal Support", address: "support@paypal.com" },
    links: [{ text: "paypal.com", href: "https://www.paypal.com/help" }],
  });

  assert.deepEqual(result, {
    status: "checked",
    score: 0,
    label: "Safe",
    coverage: [],
    findings: [],
  });
});

test("a known brand name and unrelated sender address produce a sender finding", () => {
  const result = analyzeMessage({
    sender: { name: "PayPal Support", address: "support@unrelated.example" },
    links: [],
  });

  assert.equal(result.score, 24);
  assert.deepEqual(
    result.findings.map(({ code }) => code),
    ["sender-brand-mismatch"],
  );
});

test("sensitivity changes the label without changing a message's score", () => {
  const message = { sender: { name: "PayPal", address: "desk@other.example" }, links: [] };
  const standard = analyzeMessage(message);
  const high = analyzeMessage(message, { sensitivity: "high" });
  assert.deepEqual([standard.score, standard.label], [24, "Safe"]);
  assert.deepEqual([high.score, high.label], [24, "Suspicious"]);
});

test("a free-mail address adds risk when its display name claims a company", () => {
  const claim = analyzeMessage({ sender: { name: "PayPal Billing", address: "contact@gmail.com" }, links: [] });
  const personal = analyzeMessage({ sender: { name: "Jamie", address: "contact@gmail.com" }, links: [] });
  const affiliated = analyzeMessage({ sender: { name: "Google Support", address: "contact@gmail.com" }, links: [] });
  assert.deepEqual([claim.score, claim.label], [36, "Suspicious"]);
  assert.equal(claim.findings[1]?.code, "sender-free-mail");
  assert.equal(personal.score, 0);
  // A Gmail mailbox is not Google speaking, so it scores like any other brand claim on free mail.
  assert.deepEqual(
    affiliated.findings.map(({ code, points }) => [code, points]),
    [
      ["sender-brand-mismatch", 24],
      ["sender-free-mail", 12],
    ],
  );
});

test("normalizes Unicode, punycode and common typos before checking a sender lookalike", () => {
  const catalog = {
    brands: [
      { name: "Northstar", aliases: ["northstar"], domains: ["northstar.example"] },
      { name: "Metro", aliases: ["metro"], domains: ["metro.example"] },
    ],
    freeMail: new Set(),
  };

  for (const domain of [
    "n0rthstar.example",
    "rnetro.example",
    "nоrthstar.example",
    "xn--nrthstar-nbh.example",
    "norhtstar.example",
  ]) {
    const result = analyzeMessage(
      {
        sender: { name: "Jamie", address: `mail@${domain}` },
        links: [],
      },
      { catalog },
    );
    assert.equal(result.score, 28, domain);
    assert.equal(result.findings[0].code, "sender-lookalike");
  }
  for (const domain of ["the-northstar.example", "news.northstar.example", "café.example"]) {
    const result = analyzeMessage(
      {
        sender: { name: "Jamie", address: `mail@${domain}` },
        links: [],
      },
      { catalog },
    );
    assert.equal(result.score, 0, domain);
  }
});

test("displayed link domains are compared at the registrable-domain boundary", () => {
  const sender = { name: "Jamie", address: "jamie@shop.example" };
  const mismatch = analyzeMessage({
    sender,
    links: [
      { text: "Visit portal.example.co.uk", href: "https://other.co.uk/path" },
      { text: "docs.github.io", href: "https://different.github.io" },
      { text: "Visit portal.example.co.uk", href: "https://other.co.uk/path#duplicate" },
    ],
  });
  const control = analyzeMessage({
    sender,
    links: [
      { text: "portal.example.co.uk", href: "https://help.example.co.uk" },
      { text: "Contact jamie@portal.example.co.uk", href: "https://another.example" },
      { text: "Read report.pdf", href: "https://another.example/documents/report.pdf" },
    ],
  });
  assert.deepEqual([mismatch.score, mismatch.label], [25, "Suspicious"]);
  assert.deepEqual(mismatch.findings[0].details, [
    "Link says “portal.example.co.uk” but goes to “other.co.uk”.",
    "Link says “docs.github.io” but goes to “different.github.io”.",
  ]);
  assert.equal(control.score, 0);
});

test("a known shortener produces a finding even when the label is generic", () => {
  const sender = { name: "Jamie", address: "jamie@shop.example" };
  const catalog = { brands: [], shorteners: new Set(["short.example"]) };
  const short = analyzeMessage(
    { sender, links: [{ text: "Read more", href: "https://short.example/a" }] },
    { catalog },
  );
  const ordinary = analyzeMessage(
    { sender, links: [{ text: "Read more", href: "https://shop.example/a" }] },
    { catalog },
  );
  assert.deepEqual(
    short.findings.map(({ code, points }) => [code, points]),
    [["link-shortener", 10]],
  );
  assert.equal(ordinary.score, 0);
});

test("literal IPv4 and IPv6 addresses count once per rule", () => {
  const result = analyzeMessage({
    sender: { name: "Jamie", address: "jamie@shop.example" },
    links: [
      { text: "Details", href: "https://192.0.2.10" },
      { text: "Details", href: "https://[2001:db8::10]" },
      { text: "Details", href: "https://shop.example/192.0.2.10" },
    ],
  });
  assert.equal(result.score, 15);
  assert.deepEqual(result.findings[0].details, [
    "Link uses the IP address 192.0.2.10 instead of a domain name.",
    "Link uses the IP address [2001:db8::10] instead of a domain name.",
  ]);
});

test("an unusual suffix and a random-looking domain are weak signals with a shared cap", () => {
  const sender = { name: "Jamie", address: "jamie@shop.example" };
  const catalog = { brands: [], unusualSuffixes: new Set(["example"]) };
  const suspicious = analyzeMessage(
    {
      sender,
      links: [{ text: "Details", href: "https://q4w7t9y1p3s6d8f2.example" }],
    },
    { catalog },
  );
  const ordinary = analyzeMessage(
    {
      sender,
      links: [{ text: "Details", href: "https://shop.test/?ref=q4w7t9y1p3s6d8f2" }],
    },
    { catalog },
  );
  assert.equal(suspicious.score, 10);
  assert.deepEqual(
    suspicious.findings.map(({ code, points }) => [code, points]),
    [
      ["link-unusual-suffix", 6],
      ["link-random-domain", 6],
    ],
  );
  assert.equal(ordinary.score, 0);
});

test("a branded sign-in link can raise a sender and link combination to likely phishing", () => {
  const catalog = {
    brands: [
      {
        name: "Northstar",
        aliases: ["northstar"],
        domains: ["northstar.example"],
        signInDomains: ["identity.example"],
      },
    ],
    freeMail: new Set(),
  };
  const strong = analyzeMessage(
    {
      sender: { name: "Northstar Support", address: "desk@n0rthstar.example" },
      links: [{ text: "Sign in at northstar.example", href: "https://signin.other.example" }],
    },
    { catalog },
  );
  const expectedDestinations = analyzeMessage(
    {
      sender: { name: "Northstar Support", address: "desk@northstar.example" },
      links: [
        { text: "Sign in", href: "https://sso.identity.example" },
        { text: "Log in", href: "https://help.northstar.example/login" },
        { text: "Read our statement", href: "https://news.example" },
      ],
    },
    { catalog },
  );
  assert.deepEqual([strong.score, strong.label], [97, "Likely phishing"]);
  assert.ok(strong.findings.some(({ code }) => code === "link-unrelated-login"));
  assert.equal(expectedDestinations.score, 0);
});

test("a known link wrapper is decoded locally and ambiguous destinations reduce coverage", () => {
  const sender = { name: "Jamie", address: "jamie@shop.example" };
  const result = analyzeMessage({
    sender,
    links: [
      { text: "shop.example", href: "https://www.google.com/url?q=https%3A%2F%2Fshop.example%2Fhelp" },
      { text: "shop.example", href: "https://www.google.com/url?url=https%3A%2F%2Fother.example" },
      {
        text: "shop.example",
        href: "https://www.google.com/url?q=https%3A%2F%2Fshop.example&url=https%3A%2F%2Fother.example",
      },
      { text: "Contact us", href: "mailto:jamie@shop.example" },
      { text: "Jump down", href: "#details" },
    ],
  });
  assert.deepEqual([result.status, result.score], ["checked", 25]);
  assert.deepEqual(result.coverage, ["1 link destination could not be checked."]);
  assert.deepEqual(result.findings[0].details, ["Link says “shop.example” but goes to “other.example”."]);
});

test("missing evidence is distinguished from a readable message with no web links", () => {
  const sender = { name: "Jamie", address: "jamie@shop.example" };
  const unavailable = analyzeMessage({ sender: null, links: null });
  const partial = analyzeMessage({ sender: null, links: [{ text: "Read", href: "https://shop.example" }] });
  const noLinks = analyzeMessage({ sender, links: [] });
  assert.deepEqual(unavailable, {
    status: "unavailable",
    score: null,
    label: "Unable to check",
    coverage: ["Sender address unavailable.", "Message links unavailable."],
    findings: [],
  });
  assert.deepEqual(partial.coverage, ["Sender address unavailable."]);
  assert.equal(noLinks.score, 0);
  assert.deepEqual(noLinks.coverage, []);
  const contactOnly = analyzeMessage({ sender: null, links: [{ text: "Email", href: "mailto:help@shop.example" }] });
  assert.equal(contactOnly.status, "unavailable");
});

test("message text distinguishes sensitive requests and pressure from ordinary mentions", () => {
  const base = { sender: { name: "Jamie", address: "jamie@shop.example" }, links: [] };
  const pressure = analyzeMessage({
    ...base,
    text: "Dear customer,\nAct within 24 hours or your account will be suspended.",
  });
  assert.deepEqual(
    pressure.findings.map(({ code }) => code),
    ["content-urgency", "content-greeting"],
  );
  assert.equal(pressure.score, 11);
  for (const text of [
    "Send us your verification code.",
    "Please make a payment.",
    "Buy gift cards for the team.",
    "Provide your Social Security number.",
    "To continue, please enter your password.",
    "Pay now.",
  ]) {
    assert.equal(analyzeMessage({ ...base, text }).findings[0]?.code, "content-sensitive-request", text);
  }
  for (const text of [
    "Hello Jamie, the office closes at 5 on Friday.",
    "Never share your password. Do not send us your verification code.",
    "Your payment was received. This week's promotion features gift cards.",
  ])
    assert.equal(analyzeMessage({ ...base, text }).score, 0, text);
});

test("a brand claim in the body scores once when the sender also claims the brand", () => {
  const message = {
    sender: { name: "Jamie", address: "jamie@shop.example" },
    links: [],
    text: "We are PayPal's billing team.",
  };
  assert.equal(analyzeMessage(message).score, 12);
  assert.equal(analyzeMessage({ ...message, sender: { ...message.sender, name: "PayPal Billing" } }).score, 24);
  assert.equal(analyzeMessage({ ...message, text: "Our newsletter mentions PayPal this week." }).score, 0);
});

test("risky and macro filenames and an explicitly protected archive produce separate reasons", () => {
  const base = { sender: { name: "Jamie", address: "jamie@shop.example" }, links: [] };
  const result = analyzeMessage({
    ...base,
    attachments: [
      "report.pdf.exe",
      "screen.scr",
      "script.js",
      "statement.HTML",
      "report.xlsm",
      "archive.zip",
      "report.pdf.exe",
    ],
    text: "The archive is password-protected.",
  });
  assert.deepEqual(
    result.findings.map(({ code, details }) => [code, details.length]),
    [
      ["attachment-risky-type", 4],
      ["attachment-macro", 1],
      ["attachment-archive-claim", 1],
    ],
  );
  assert.equal(result.score, 35);
  assert.equal(
    analyzeMessage({
      ...base,
      attachments: ["report.pdf", "slides.pptx", "archive.zip"],
      text: "Never share your account password.",
    }).score,
    0,
  );
  assert.equal(
    analyzeMessage({ ...base, attachments: ["archive.zip"], text: "The ZIP is not password-protected." }).score,
    0,
  );
});

test("trust is an exact match and discounts only weak findings in a complete scan", () => {
  const base = {
    sender: { name: "Jamie", address: "Jamie@SHOP.example" },
    links: [],
    text: "Dear customer, here is your digest.",
    attachments: [],
  };
  const options = { allowlist: ["shop.example"] };
  const trusted = analyzeMessage(base, options);
  assert.deepEqual(trusted.trust, { entry: "shop.example", discount: 3 });
  assert.equal(trusted.score, 0);
  assert.equal(trusted.findings[0].code, "content-greeting");
  assert.equal(analyzeMessage(base, { allowlist: ["jamie@shop.example"] }).trust, undefined);
  assert.equal(analyzeMessage(base, { allowlist: ["Jamie@SHOP.EXAMPLE"] }).trust?.entry, "Jamie@shop.example");
  // A trusted domain covers its subdomains, never a longer name that merely ends the same way.
  assert.equal(
    analyzeMessage({ ...base, sender: { ...base.sender, address: "Jamie@sub.shop.example" } }, options).trust?.entry,
    "shop.example",
  );
  for (const address of ["Jamie@nextshop.example", "Jamie@shop.example.evil.example"]) {
    assert.equal(analyzeMessage({ ...base, sender: { ...base.sender, address } }, options).trust, undefined);
  }
  assert.equal(
    analyzeMessage(
      { ...base, sender: { ...base.sender, address: "other@shop.example" } },
      { allowlist: ["jamie@shop.example"] },
    ).trust,
    undefined,
  );
  const protectedScan = analyzeMessage({ ...base, attachments: ["report.docm"] }, options);
  assert.deepEqual(protectedScan.trust, { entry: "shop.example", discount: 0 });
  assert.equal(protectedScan.score, 28);
  assert.equal(
    analyzeMessage(
      {
        ...base,
        links: [{ text: "shop.example", href: "https://different.example" }],
      },
      options,
    ).score,
    28,
  );
  assert.equal(analyzeMessage({ ...base, links: null }, options).score, 3);
});

test("a look-alike link keeps a trusted sender from getting a discount", () => {
  const result = analyzeMessage(
    {
      sender: { name: "Jamie", address: "jamie@shop.example" },
      links: [{ text: "Review activity", href: "https://paypa1.com/activity" }],
      text: "Dear customer, please review the activity.",
      attachments: [],
    },
    { allowlist: ["shop.example"] },
  );
  assert.ok(result.findings.some(({ code }) => code === "link-lookalike"));
  assert.deepEqual(result.trust, { entry: "shop.example", discount: 0 });
  assert.equal(result.score, 31);
});

test("a brand look-alike sender domain and a brand-name mismatch both count in full", () => {
  const result = analyzeMessage({
    sender: { name: "Netflix", address: "billing@netf1ix-help.com" },
    links: [],
    text: "",
    attachments: [],
  });
  assert.deepEqual(
    result.findings.map(({ code }) => code),
    ["sender-brand-mismatch", "sender-lookalike"],
  );
  assert.equal(result.score, 52);
  assert.equal(result.label, "Suspicious");
});
