import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import {
  EMAIL_BODY_LIMIT,
  LINK_FLAGS,
  buildEmailContext,
  buildPayload,
  redactSecrets,
  validatePayload,
} from "../src/ai/payload.js";
import { INSTRUCTIONS, cleanReason, requestOpinion, systemPrompt } from "../src/ai/opinion.js";

const build = (snapshot, options = {}) => buildPayload({ result: analyzeMessage(snapshot, options), snapshot });
const mail = (extra = {}) => ({
  sender: { name: "Shop", address: "news@shop.example" },
  links: [],
  text: "Hello",
  attachments: [],
  ...extra,
});

test("link evidence lists the risky destination first even after ten benign links", () => {
  const benign = Array.from({ length: 12 }, (_, index) => ({
    text: "Item " + index,
    href: `https://cdn${index}-shop.example/p`,
  }));
  const payload = build(
    mail({ links: [...benign, { text: "www.shop.example", href: "https://evil-login.example/signin" }] }),
  );
  assert.equal(payload.links.evidence[0].destination, "evil-login.example");
  assert.equal(payload.links.evidence[0].shown, "shop.example");
  assert.deepEqual(payload.links.evidence[0].flags.sort(), ["mismatch", "sign-in"]);
  assert.equal(payload.links.domains[0], "evil-login.example");
  assert.ok(payload.links.evidence.length <= 10);
  assert.equal(validatePayload(payload), true);
  const text = JSON.stringify(payload);
  for (const leak of ["/signin", "/p", "https://", "Item 3"]) assert.ok(!text.includes(leak), leak);
});

test("tracked and shortened links are flagged and keep no unreadable destination", () => {
  const payload = build(
    mail({
      links: [
        { text: "Read", href: "https://x.r.us-west-1.awstrack.me/opaque" },
        { text: "Go", href: "https://bit.ly/abc" },
      ],
    }),
  );
  const flags = payload.links.evidence.map(({ flags: list }) => list.join(","));
  assert.ok(flags.some((value) => value.includes("tracked")));
  assert.ok(flags.some((value) => value.includes("shortened")));
  assert.equal(payload.links.evidence.find(({ flags: list }) => list.includes("tracked")).destination, null);
  assert.equal(validatePayload(payload), true);
});

test("links.count counts web links only, as the link profile does", () => {
  const payload = build(
    mail({
      links: [
        { text: "Mail", href: "mailto:a@shop.example" },
        { text: "Call", href: "tel:+15550100" },
        { text: "Top", href: "#top" },
        { text: "Web", href: "https://shop.example/x" },
      ],
    }),
  );
  assert.equal(payload.links.count, 1);
});

test("findings carry the resembled brand or a fixed own-or-trusted category, never domain text", () => {
  const lookalike = build(mail({ sender: { name: "Team", address: "x@paypa1.com" } }));
  assert.deepEqual(
    lookalike.findings.find(({ code }) => code === "sender-lookalike"),
    { code: "sender-lookalike", count: "one", brand: "PayPal" },
  );
  const claim = build(mail({ sender: { name: "PayPal", address: "x@other.example" } }));
  assert.equal(claim.findings.find(({ code }) => code === "sender-brand-mismatch").brand, "PayPal");
  const own = buildPayload({
    result: analyzeMessage(mail({ sender: { name: "IT", address: "it@acme-c0rp.com" } }), {
      ownAddress: "me@acme-corp.com",
    }),
    snapshot: mail({ sender: { name: "IT", address: "it@acme-c0rp.com" } }),
  });
  const finding = own.findings.find(({ code }) => code === "sender-lookalike");
  assert.deepEqual(finding, { code: "sender-lookalike", count: "one", resembles: "own-or-trusted-domain" });
  assert.ok(!JSON.stringify(own).includes("acme-corp"));
  for (const payload of [lookalike, claim, own]) assert.equal(validatePayload(payload), true);
  assert.equal(
    validatePayload({ ...claim, findings: [{ code: "sender-lookalike", count: "one", brand: "Evil Corp" }] }),
    false,
  );
  assert.equal(
    validatePayload({ ...claim, findings: [{ code: "sender-lookalike", count: "one", resembles: "acme-corp.com" }] }),
    false,
  );
  assert.equal(
    validatePayload({
      ...claim,
      findings: [{ code: "sender-lookalike", count: "one", brand: "PayPal", resembles: "own-or-trusted-domain" }],
    }),
    false,
  );
});

test("image-only, hidden-text and first-contact signals reach the payload", () => {
  const snapshot = mail({ images: { count: 2, mostlyImages: true }, hiddenText: true });
  const payload = buildPayload({ result: analyzeMessage(snapshot, { firstContact: true }), snapshot });
  assert.deepEqual(payload.context.signals, { imagesOnly: true, hiddenText: true, firstContact: true });
  assert.equal(validatePayload(payload), true);
  assert.equal(
    validatePayload({
      ...payload,
      context: { ...payload.context, signals: { ...payload.context.signals, extra: true } },
    }),
    false,
  );
});

test("the Reply-To relationship is carried explicitly, not inferred from points", () => {
  const headers = {
    binding: "strong",
    context: "gmail",
    source: "From Gmail",
    replyTo: { address: "a@other.example", external: true },
    methods: ["spf", "dkim", "dmarc"].map((method) => ({ method, status: "pass" })),
  };
  assert.equal(build(mail(), { headers }).context.replyTo, "different-organization");
  assert.equal(
    build(mail(), { headers: { ...headers, replyTo: { address: "b@shop.example", external: false } } }).context.replyTo,
    "same-organization",
  );
});

test("long bodies send head and tail within the limit with a marker", () => {
  const body = "HEAD " + "a".repeat(30000) + " TAIL-SENTENCE";
  const email = buildEmailContext({ ...mail(), text: body }, "Subject");
  assert.ok(email.body.length <= EMAIL_BODY_LIMIT);
  assert.ok(email.body.startsWith("HEAD"));
  assert.ok(email.body.endsWith("TAIL-SENTENCE"));
  assert.match(email.body, /\[… \d[\d,]* characters omitted …\]/u);
  assert.equal(email.truncated, true);
  assert.equal(validatePayload({ ...build(mail()), email }, { includeEmail: true }), true);
});

test("labelled secrets are redacted in seven languages and never appear in the payload or the request", async () => {
  const text = [
    "Your verification code 482913 expires in 10 minutes.",
    "Password: Tr0ub4dor&3",
    "Your temporary password is Xk92-pqLm",
    "Ihr Passwort lautet Sommer2026!",
    "Bestätigungscode: 771204",
    "Votre code de vérification est 553201",
    "Mot de passe : azerty99",
    "Su contraseña es Clave#4471",
    "Código de verificación 118822",
    "A sua senha é Lisboa77",
    "La password è Roma2026x",
    "Codice di verifica: 902211",
    "Vaše heslo je Praha123",
    "Ověřovací kód 664411",
    "PIN: 7788",
    "Your one-time code is 3301",
  ].join("\n");
  const snapshot = mail({ text });
  const payload = { ...build(snapshot), email: buildEmailContext(snapshot, "Codes") };
  const json = JSON.stringify(payload);
  for (const secret of [
    "482913",
    "Tr0ub4dor&3",
    "Xk92-pqLm",
    "Sommer2026!",
    "771204",
    "553201",
    "azerty99",
    "Clave#4471",
    "118822",
    "Lisboa77",
    "Roma2026x",
    "902211",
    "Praha123",
    "664411",
    "7788",
    "3301",
  ]) {
    assert.ok(!json.includes(secret), secret);
  }
  assert.match(payload.email.body, /\[redacted\]/u);
  let sent = "";
  await requestOpinion(payload, "fixture-key-123456", {
    includeEmail: true,
    fetcher: async (_, options) => {
      sent = options.body;
      return Response.json({
        choices: [{ message: { content: '{"verdict":"uncertain","reason":"Limited evidence."}' } }],
      });
    },
  });
  for (const secret of ["482913", "Tr0ub4dor&3", "Praha123"]) assert.ok(!sent.includes(secret), secret);
  // The local rules still read the original text.
  assert.ok(analyzeMessage(snapshot).findings !== undefined && snapshot.text.includes("482913"));
});

test("evidence is left alone: order and invoice numbers, amounts, years, postcodes, phone numbers, links", () => {
  for (const line of [
    "Order #48213 has shipped.",
    "Invoice 2026-1042 is attached.",
    "Total: $499.99, renewed on 12 March 2026.",
    "Ship to 110 00 Praha 1, 10115 Berlin.",
    "Call +1 800 555 0100 to cancel.",
    "Your PIN was changed on 12 March 2026.",
    "Visit www.shop.example/help or https://shop.example/a?id=48213",
    "Use code SAVE20 at checkout for order 77812.",
    "Your password is incorrect.",
    "The code is valid for 10 minutes.",
  ])
    assert.equal(redactSecrets(line), line, line);
});

test("the prompt explains every new field, the redaction marker, the omission marker and today's date", () => {
  const prompt = systemPrompt(new Date(Date.UTC(2026, 10, 24)));
  for (const term of [
    "links.evidence",
    "shown",
    "destination",
    ...LINK_FLAGS,
    "brand",
    "own-or-trusted-domain",
    "imagesOnly",
    "hiddenText",
    "firstContact",
    "email.truncated",
    "links.count",
    "attachments.types",
    "[redacted]",
    "characters omitted",
    "2026-11-24",
  ]) {
    assert.ok(prompt.includes(term), term);
  }
  assert.ok(prompt.startsWith(INSTRUCTIONS));
});

test("URLs and phone numbers are removed from the AI's reason", () => {
  assert.equal(
    cleanReason("Call +1 (800) 555-0100 or visit https://evil.example/x now."),
    "Call [removed] or visit [removed] now.",
  );
  assert.equal(cleanReason("Go to www.evil.example or evil.example/login"), "Go to [removed] or [removed]");
  assert.equal(
    cleanReason("The sender domain mismatches the brand and asks for a password."),
    "The sender domain mismatches the brand and asks for a password.",
  );
  assert.equal(cleanReason("Order 48213 in 2026 looks routine."), "Order 48213 in 2026 looks routine.");
});

test("consent reads as Sends, To and Redacted rows, with the Settings default as one tip", async () => {
  const { SETTINGS_TIP, consentRows } = await import("../src/ui/ai-disclosure.js");
  const summary = consentRows({ includeEmail: false, route: "OpenRouter → Azure", account: "OpenRouter" });
  assert.deepEqual(
    summary.map(([label]) => label),
    ["Sends", "To"],
  );
  assert.match(summary[0][1], /No email text/u);
  assert.equal(summary[1][1], "OpenRouter → Azure. Billed to your OpenRouter account.");
  const email = consentRows({
    includeEmail: true,
    email: { body: "x".repeat(1200), truncated: true },
    route: "R",
    account: "A",
  });
  assert.deepEqual(
    email.map(([label]) => label),
    ["Sends", "To", "Redacted"],
  );
  assert.match(
    email[0][1],
    /subject, sender address and body text \(1,200 characters, shortened to its start and end\)/u,
  );
  assert.equal(email[2][1], "Labelled passwords and codes only; other secrets can remain.");
  for (const part of ["summary-only", "Include the email in AI reviews by default", "Settings"])
    assert.ok(SETTINGS_TIP.includes(part), part);
});

test("checks that passed only for another domain reach the AI as the code alone, never the domains", async () => {
  const { inspectHeaders } = await import("../src/detection/headers.js");
  const source = [
    "Received: from out.sendservice.example by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
    "Authentication-Results: mx.google.com; dkim=pass header.i=@mail.sendservice.example header.s=s1 header.b=X; " +
      'spf=pass smtp.mailfrom="bounces+1-a=b.example@bounce.otherrelay.example"',
    "From: Shop <news@shop.example>",
    "",
    "Body",
  ].join("\r\n");
  const { headers } = inspectHeaders(source, { address: "news@shop.example" }, { fromGmail: true });
  const payload = build(mail(), { headers });
  assert.ok(
    payload.findings.some(({ code }) => code === "header-other-domain"),
    JSON.stringify(payload.findings),
  );
  assert.deepEqual(payload.authentication, { spf: "pass", dkim: "pass", dmarc: "unavailable" });
  assert.equal(validatePayload(payload), true);
  const text = JSON.stringify(payload);
  for (const leak of ["sendservice", "otherrelay", "bounces"]) assert.ok(!text.includes(leak), leak);
});
