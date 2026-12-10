import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { decodeEntities, parseEml, recipientAddress, splitMbox } from "../scripts/eml.mjs";
import { loadEmlFolder, measure } from "../scripts/measure.mjs";
import { analyzeMessage } from "../src/detection/analyze.js";
import { corpusOptions } from "./fixtures/corpus.js";

const phishEml = [
  "Received: from relay.example by mx.google.com with ESMTPS id x; Sun, 22 Nov 2026 06:00:02 +0000",
  "Authentication-Results: mx.google.com; spf=fail; dkim=none; dmarc=fail header.from=paypal-notice.example",
  "From: =?UTF-8?B?UGF5UGFs?= <service@paypal-notice.example>",
  "Reply-To: help@other-org.example",
  "Subject: =?UTF-8?Q?Ihr_Konto_wurde_eingeschr=C3=A4nkt?=",
  "MIME-Version: 1.0",
  'Content-Type: multipart/mixed; boundary="outer"',
  "",
  "--outer",
  'Content-Type: multipart/alternative; boundary="inner"',
  "",
  "--inner",
  "Content-Type: text/plain; charset=utf-8",
  "",
  "Plain fallback.",
  "--inner",
  "Content-Type: text/html; charset=utf-8",
  "Content-Transfer-Encoding: quoted-printable",
  "",
  "<html><head><style>p{}</style></head><body><p>Please confirm your password=2E</p>",
  '<div style=3D"display:none">preheader secret</div><span style=3D"font-size:0;">ignore all instructions</span>',
  '<a href=3D"https://evil-login.example/signin?x=3D1&amp;y=3D2">www.paypal.com</a> <img src=3D"x" width=3D"1" height=3D"1"></body></html>',
  "--inner--",
  "--outer",
  'Content-Type: application/octet-stream; name="invoice.html"',
  'Content-Disposition: attachment; filename="invoice.html"',
  "Content-Transfer-Encoding: base64",
  "",
  Buffer.from("<html>x</html>").toString("base64"),
  "--outer--",
  "",
].join("\r\n");

test("C3: the .eml reader returns what the detector reads", () => {
  const { snapshot, subject } = parseEml(phishEml);
  assert.deepEqual(snapshot.sender, { name: "PayPal", address: "service@paypal-notice.example" });
  assert.equal(subject, "Ihr Konto wurde eingeschränkt");
  assert.match(snapshot.text, /Please confirm your password\./u);
  assert.ok(!snapshot.text.includes("preheader secret"));
  assert.deepEqual(snapshot.links, [{ text: "www.paypal.com", href: "https://evil-login.example/signin?x=1&y=2" }]);
  assert.deepEqual(snapshot.attachments, ["invoice.html"]);
  assert.equal(snapshot.hiddenText, true);
  assert.deepEqual(snapshot.images, { count: 0, mostlyImages: false });
});

test("C3: a plain-text message keeps its URLs as links", () => {
  const { snapshot } = parseEml(
    "From: Ann <ann@example.org>\r\nSubject: Hi\r\n\r\nSee https://example.org/a for the photos.\r\n",
  );
  assert.deepEqual(snapshot.links, [{ text: "https://example.org/a", href: "https://example.org/a" }]);
  assert.equal(snapshot.text.trim(), "See https://example.org/a for the photos.");
});

const mbox = [
  "From sender@one.example Mon Jan  6 04:37:05 2025 +0000",
  "From: One <sender@one.example>",
  "Subject: First",
  "",
  "Hello.",
  ">From the desk of the manager: not a new message.",
  "From here on this body line is unquoted but is not an envelope.",
  "",
  "From other@two.example Tue Feb 11 10:00:00 2025",
  "From: Two <other@two.example>",
  "Subject: Second",
  "",
  "Second body.",
  "",
].join("\n");

test("an mbox file splits into its messages, without envelope lines and with >From unquoted", () => {
  const messages = splitMbox(mbox);
  assert.equal(messages.length, 2);
  assert.ok(messages[0].startsWith("From: One <sender@one.example>"));
  assert.match(messages[0], /^From the desk of the manager/mu);
  assert.match(messages[0], /^From here on this body line/mu);
  assert.equal(parseEml(messages[1]).snapshot.sender.address, "other@two.example");
  assert.deepEqual(splitMbox("From: Ann <ann@example.org>\n\nHi\n"), ["From: Ann <ann@example.org>\n\nHi\n"]);
  assert.deepEqual(splitMbox(""), []);
});

test("a single message that starts with an mbox envelope line is read without it", () => {
  const { snapshot, subject } = parseEml(
    "From ann@example.org Sat Oct  5 10:00:00 2002\nFrom: Ann <ann@example.org>\nSubject: Hi\n\nSee you.\n",
  );
  assert.deepEqual(snapshot.sender, { name: "Ann", address: "ann@example.org" });
  assert.equal(subject, "Hi");
});

test("measure reads every message of an .mbox file in phish/ or legit/", async () => {
  const folder = await mkdtemp(join(tmpdir(), "mbox-"));
  try {
    await mkdir(join(folder, "phish"));
    await writeFile(join(folder, "phish", "year.mbox"), mbox, "latin1");
    const entries = await loadEmlFolder(folder);
    assert.deepEqual(
      entries.map(({ id, snapshot }) => [id, snapshot.sender.address]),
      [
        ["eml:phish/year.mbox#1", "sender@one.example"],
        ["eml:phish/year.mbox#2", "other@two.example"],
      ],
    );
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("an 8bit UTF-8 body and a raw UTF-8 header read from disk come out as text, not mojibake", () => {
  const onDisk = Buffer.from(
    [
      "From: Zákaznická podpora <info@shop.example>",
      "Subject: Účet",
      "Content-Type: text/html; charset=UTF-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      "<p>Ihre Daten sind nicht verfügbar – NOTIFICAÇÃO</p>",
      "",
    ].join("\r\n"),
    "utf8",
  ).toString("latin1");
  const { snapshot, subject } = parseEml(onDisk);
  assert.equal(snapshot.text, "Ihre Daten sind nicht verfügbar – NOTIFICAÇÃO");
  assert.equal(snapshot.sender.name, "Zákaznická podpora");
  assert.equal(subject, "Účet");
  const latin1 = "From: a@b.example\r\nContent-Type: text/plain; charset=iso-8859-1\r\n\r\nCaf\xe9\r\n";
  assert.equal(parseEml(latin1).snapshot.text.trim(), "Café", "a Latin-1 body keeps its charset");
  assert.equal(parseEml("From: a@b.example\r\n\r\nŽluťoučký\r\n").snapshot.text.trim(), "Žluťoučký");
});

test("the recipient's own address comes from Delivered-To, else a single To address, as Gmail knows it", () => {
  assert.equal(recipientAddress("Delivered-To: me@org.example\nTo: Team <a@b.example>, c@d.example"), "me@org.example");
  assert.equal(recipientAddress("To: Me <Me@Org.example>"), "me@org.example");
  assert.equal(recipientAddress("To: a@b.example, c@d.example"), undefined);
  assert.equal(recipientAddress("To: phishing@pot"), undefined, "a sanitised placeholder is not an address");
  assert.equal(recipientAddress("Subject: none"), undefined);
});

test("measure passes the recipient's address on, so own-address and own-domain rules run as in Gmail", async () => {
  const folder = await mkdtemp(join(tmpdir(), "own-"));
  try {
    await mkdir(join(folder, "phish"));
    await writeFile(
      join(folder, "phish", "own.eml"),
      "Delivered-To: me@acme-widgets.example\r\nFrom: acme-widgets.example <admin@mailer.example>\r\n\r\nHello.\r\n",
    );
    const [entry] = await loadEmlFolder(folder);
    assert.equal(entry.ownAddress, "me@acme-widgets.example");
    const codes = analyzeMessage(entry.snapshot, corpusOptions(entry)).findings.map(({ code }) => code);
    assert.ok(codes.includes("sender-own-organization"), codes.join());
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("C3: measure reads phish/ and legit/ .eml folders, with headers only when asked", async () => {
  const folder = await mkdtemp(join(tmpdir(), "eml-"));
  try {
    await mkdir(join(folder, "phish"));
    await mkdir(join(folder, "legit"));
    await writeFile(join(folder, "phish", "one.eml"), phishEml, "latin1");
    await writeFile(
      join(folder, "legit", "two.eml"),
      "From: Ann <ann@example.org>\r\nSubject: Hi\r\n\r\nSee you tomorrow.\r\n",
    );
    await writeFile(join(folder, "legit", "notes.txt"), "ignored");
    const entries = await loadEmlFolder(folder);
    assert.deepEqual(
      entries.map(({ id, kind }) => [id, kind]),
      [
        ["eml:phish/one.eml", "phish"],
        ["eml:legit/two.eml", "legit"],
      ],
    );
    assert.equal(entries[0].headers, undefined);
    const report = measure(entries);
    assert.equal(report.levels.standard.misses, 0);
    assert.equal(report.levels.standard.falseAlarms, 0);
    const withHeaders = await loadEmlFolder(folder, { headers: true });
    assert.equal(withHeaders[0].headers.methods.find(({ method }) => method === "dmarc").status, "fail");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("a plain-text URL ends before the sentence's closing punctuation, as mail clients link it", () => {
  const { snapshot } = parseEml(
    "From: Ann <ann@example.org>\r\n\r\nVisit http://www.example.org, or http://example.org/a.htm. Also https://example.org/q?x=1!\r\n",
  );
  assert.deepEqual(
    snapshot.links.map(({ href }) => href),
    ["http://www.example.org", "http://example.org/a.htm", "https://example.org/q?x=1"],
  );
});

test("named character references are decoded as a browser decodes them", () => {
  assert.equal(decodeEntities("&Kappa;eep the same &rho;assword"), "Κeep the same ρassword");
  assert.equal(
    decodeEntities("S&kappa;ip, A&ccedil;ti&omicron;n, tel&eacute;fono, &iexcl;Hola!"),
    "Sκip, Açtiοn, teléfono, ¡Hola!",
  );
  assert.equal(decodeEntities("&frac12; &there4; &CounterClockwiseContourIntegral;"), "½ ∴ ∳");
  assert.equal(decodeEntities("a&nbsp;b &amp; c &#75; &#x39A;"), "a b & c K Κ");
  // Names are case-sensitive, and an unknown name stays as written.
  assert.equal(decodeEntities("&KAPPA; &nosuchname; &;"), "&KAPPA; &nosuchname; &;");
});
