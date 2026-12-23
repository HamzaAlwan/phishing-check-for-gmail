// ROADMAP 2.16: measuring the rules on the owner's own Gmail export (a Google Takeout .mbox file). Every message here
// is invented, with .example domains; files are written to the system temporary folder only.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { splitMbox } from "../scripts/eml.mjs";
import {
  MAX_MESSAGE,
  allowedOutput,
  createTally,
  formatMailboxReport,
  formatSummary,
  groupOf,
  measureStream,
  newSenderCounts,
  parseOptions,
  prepareMessage,
  readMbox,
} from "../scripts/measure-mailbox.mjs";

// A message as a Google Takeout export holds it: Gmail's labels, the delivery address, Gmail's own receipt and
// authentication report, then the sender's headers. `auth` is the text after "mx.google.com;".
function takeout({
  labels = "Inbox",
  from = "Ann Example <ann@shop.example>",
  date = "Mon, 6 Jan 2025 04:37:05 +0000",
  subject = "Hello",
  auth = null,
  html = "<p>Hello.</p>",
} = {}) {
  return [
    "X-GM-THRID: 1790000000000000001",
    ...(labels === null ? [] : [`X-Gmail-Labels: ${labels}`]),
    "Delivered-To: owner@home.example",
    "Received: by 2002:a05:6000:1:b0:1 with SMTP id x; " + date,
    ...(auth
      ? [
          "Received: from mail.sender.example (mail.sender.example. [192.0.2.1]) by mx.google.com with ESMTPS id y; " +
            date,
          `Authentication-Results: mx.google.com; ${auth}`,
        ]
      : []),
    `From: ${from}`,
    "To: owner@home.example",
    `Subject: ${subject}`,
    ...(date === null ? [] : [`Date: ${date}`]),
    "MIME-Version: 1.0",
    "Content-Type: text/html; charset=utf-8",
    "",
    html,
    "",
  ].join("\r\n");
}

async function collect(chunks, options) {
  const messages = [];
  for await (const message of readMbox(chunks, options)) messages.push(message);
  return messages;
}

const envelope = (n) => `From 17${n}@xxx Mon Jan  6 04:37:05 +0000 2025`;
const small = (n, eol = "\n") =>
  [envelope(n), `From: Sender ${n} <s${n}@shop.example>`, `Subject: Note ${n}`, "", `Body ${n}.`, ""].join(eol);

const shapes = {
  lf: [
    "From sender@one.example Mon Jan  6 04:37:05 2025 +0000",
    "From: One <sender@one.example>",
    "",
    "Hello.",
    ">From the desk of the manager: not a new message.",
    ">>From two levels quoted.",
    "From here on this body line is unquoted but is not an envelope.",
    "",
    "From other@two.example Tue Feb 11 10:00:00 2025",
    "From: Two <other@two.example>",
    "",
    "Second body.",
    "",
  ].join("\n"),
  crlf: small(1, "\r\n") + small(2, "\r\n") + small(3, "\r\n"),
  noTrailingNewline: small(1) + small(2).trimEnd(),
  blankMessage: small(1) + envelope(2) + "\n\n\n" + small(3),
  noEnvelope: "From: Ann <ann@example.org>\n\nHi\nFrom someone Mon Jan  6 04:37:05 2025\nstill one message\n",
  empty: "",
};

test("2.16: the streaming mbox reader yields exactly what splitMbox does, for every shape", async () => {
  for (const [name, text] of Object.entries(shapes)) {
    const expected = splitMbox(text);
    const whole = await collect([Buffer.from(text, "latin1")]);
    assert.deepEqual(
      whole.map(({ source }) => source),
      expected,
      name,
    );
  }
});

test("2.16: a separator line split across chunks at every offset still splits the same way", async () => {
  for (const [name, text] of Object.entries(shapes)) {
    const expected = splitMbox(text);
    for (let cut = 0; cut <= text.length; cut++) {
      const chunks = [text.slice(0, cut), text.slice(cut)].map((part) => Buffer.from(part, "latin1"));
      const got = await collect(chunks);
      assert.deepEqual(
        got.map(({ source }) => source),
        expected,
        `${name} cut at ${cut}`,
      );
    }
    // One byte at a time is the hardest case: every line arrives in pieces.
    const bytes = [...Buffer.from(text, "latin1")].map((byte) => Buffer.from([byte]));
    assert.deepEqual(
      (await collect(bytes)).map(({ source }) => source),
      expected,
      `${name} byte by byte`,
    );
  }
});

test("2.16: thousands of messages stream through one at a time, and all are counted", async () => {
  const total = 5000;
  let produced = 0;
  async function* source() {
    for (let n = 0; n < total; n++) {
      produced++;
      yield Buffer.from(small(n), "latin1");
    }
  }
  let count = 0;
  let mostAhead = 0;
  for await (const { source: text } of readMbox(source())) {
    count++;
    assert.match(text, new RegExp(`^From: Sender ${count - 1} `, "u"));
    // A message is handed over once the next one's envelope arrives: the reader never holds more than that.
    mostAhead = Math.max(mostAhead, produced - count);
  }
  assert.equal(count, total);
  assert.ok(mostAhead <= 1, `reader ran ${mostAhead} messages ahead`);
});

test("2.16: a message over the size limit is reported as too large and its text is never kept", async () => {
  assert.equal(MAX_MESSAGE, 25 * 1024 * 1024);
  const huge = envelope(2) + "\nFrom: Big <big@shop.example>\n\n" + "x".repeat(300) + "\n" + "y".repeat(500) + "\n";
  const text = small(1) + huge + small(3);
  const chunks = text.match(/[\s\S]{1,37}/gu).map((part) => Buffer.from(part, "latin1"));
  const got = await collect(chunks, { maxMessage: 200 });
  assert.equal(got.length, 3);
  const expected = splitMbox(text);
  assert.equal(got[0].source, expected[0]);
  assert.deepEqual(got[1], { tooLarge: true });
  assert.equal(got[2].source, expected[2]);
  // A single line longer than the limit, with no line break, is cut off the same way.
  const oneLine = small(1) + envelope(2) + "\n" + "z".repeat(1000);
  assert.deepEqual(
    (await collect([Buffer.from(oneLine, "latin1")], { maxMessage: 200 })).map((item) => item.tooLarge ?? false),
    [false, true],
  );
});

const today = new Date("2026-11-26T12:00:00Z");
const root = "/repo";

test("2.16: options have safe defaults: two years back, a dated report in reports/, no limit", () => {
  assert.deepEqual(parseOptions(["mail.mbox"], { today, root }), {
    files: ["mail.mbox"],
    since: "2024-11-26",
    limit: Infinity,
    out: "/repo/reports/mailbox-2026-11-26.md",
    own: [],
  });
});

test("2.16: every option is read, --own repeats, and the output may go to the temporary folder", () => {
  const out = join(tmpdir(), "mailbox-test.md");
  const options = parseOptions(
    ["a.mbox", "--since", "2025-01-31", "--limit", "300", "--own", "Home.example", "b.mbox", "--own", "@work.example"],
    { today, root },
  );
  assert.deepEqual(options.files, ["a.mbox", "b.mbox"]);
  assert.equal(options.since, "2025-01-31");
  assert.equal(options.limit, 300);
  assert.deepEqual(options.own, ["home.example", "work.example"]);
  assert.equal(parseOptions(["a.mbox", "--out", out], { today, root }).out, out);
});

test("2.16: unknown or malformed arguments are rejected, and so is a report outside reports/ or the temporary folder", () => {
  for (const argv of [
    [],
    ["--limit", "5"],
    ["a.mbox", "--headers"],
    ["a.mbox", "-x"],
    ["a.mbox", "--since"],
    ["a.mbox", "--since", "2025-02-30"],
    ["a.mbox", "--since", "25-01-01"],
    ["a.mbox", "--limit", "0"],
    ["a.mbox", "--limit", "ten"],
    ["a.mbox", "--own", "not a domain"],
    ["a.mbox", "--out", "/repo/README.md"],
    ["a.mbox", "--out", "/repo/reports/../src/x.md"],
    ["a.mbox", "--out", "/repo/reports"],
    ["a.mbox", "--out", "/etc/mailbox.md"],
  ]) {
    assert.throws(() => parseOptions(argv, { today, root }), undefined, argv.join(" "));
  }
  assert.ok(allowedOutput("/repo/reports/sub/x.md", { root }));
  assert.ok(allowedOutput(join(tmpdir(), "x", "y.md"), { root }));
  assert.ok(!allowedOutput("/repo/mail-samples/x.md", { root }));
});

test("2.16: each message falls in one group, first match in a fixed order", () => {
  for (const [labels, group] of [
    [["Spam", "Category Promotions"], "Spam"],
    [["Trash", "Category Updates"], "Trash"],
    [["Inbox", "Category Promotions", "Unread"], "Promotions"],
    [["Category Updates", "Inbox"], "Updates"],
    [["Category Social"], "Social"],
    [["Category Forums", "Important"], "Forums"],
    [["Category Personal"], "Primary"],
    [["Inbox", "Important", "Opened"], "Primary"],
    [["Archived", "Family"], "Other"],
    [[], "Other"],
  ]) {
    assert.equal(groupOf(labels), group, labels.join());
  }
});

test("2.16: own writing, own domains, missing dates and old mail are skipped, each for its reason", () => {
  const options = { since: "2025-01-01", own: ["home.example"] };
  const reason = (fields) => prepareMessage(takeout(fields), options).skip;
  assert.equal(reason({ labels: "Sent" }), "ownWriting");
  assert.equal(reason({ labels: "Drafts,Opened" }), "ownWriting");
  assert.equal(reason({ labels: "Chat" }), "ownWriting");
  assert.equal(reason({ from: "Me <me@home.example>" }), "ownDomain");
  assert.equal(reason({ from: "Me <me@mail.home.example>" }), "ownDomain");
  assert.equal(reason({ from: "Someone <me@notmyhome.example>", date: "Fri, 3 Jan 2025 09:00:00 +0000" }), undefined);
  assert.equal(reason({ from: "Nobody" }), "noSender");
  assert.equal(reason({ date: null }), "noDate");
  assert.equal(reason({ date: "sometime last week" }), "noDate");
  assert.equal(reason({ date: "Tue, 31 Dec 2024 23:59:59 +0000" }), "beforeSince");
  const kept = prepareMessage(takeout({ labels: null, from: "Ann <ann@news.shop.example>" }), options);
  assert.equal(kept.group, "Other", "a message with no label header is measured as Other");
  assert.equal(kept.domain, "shop.example");
  assert.deepEqual(kept.labels, []);
});

// ---------------------------------------------------------------- the analysis and the report

const aligned =
  "dkim=pass header.i=@shop.example header.s=s1; spf=pass (google.com: domain of b@shop.example designates 192.0.2.1 " +
  "as permitted sender) smtp.mailfrom=b@shop.example; dmarc=pass (p=NONE sp=NONE dis=NONE) header.from=shop.example";
const viaService =
  "dkim=pass header.i=@sendgrid.example header.s=s1; spf=pass (google.com: domain of bounces@em.sendgrid.example " +
  "designates 192.0.2.9 as permitted sender) smtp.mailfrom=bounces+1@em.sendgrid.example; dmarc=none header.from=garden.example";
const failing =
  "dkim=none; spf=softfail smtp.mailfrom=alert@secure-notice.example; dmarc=fail header.from=secure-notice.example";
const brandAligned =
  "dkim=pass header.i=@brandmail.example; spf=pass smtp.mailfrom=b@brandmail.example; dmarc=pass header.from=brandmail.example";

const sample = {
  legit: takeout({
    labels: "Inbox,Important",
    from: "Ann Example <ann@shop.example>",
    auth: aligned,
    html: '<p>See you Tuesday.</p><a href="https://www.shop.example/orders/1">Your order</a>',
  }),
  newsletter: takeout({
    labels: "Inbox,Category Promotions",
    from: "Garden News <news@garden.example>",
    auth: viaService,
    html: '<p>Our autumn bulbs are here.</p><a href="https://www.garden.example/autumn">Shop bulbs</a>',
  }),
  phish: takeout({
    labels: "Spam,Category Updates",
    from: "Account Team <alert@secure-notice.example>",
    auth: failing,
    html:
      "<p>Your account is on hold. Please confirm your password within 24 hours.</p>" +
      '<a href="https://login-check.example/session/abc">www.paypal.com</a>',
  }),
  shop: takeout({
    labels: "Inbox,Category Promotions,Unread",
    from: "Brand Deals <deals@brandmail.example>",
    auth: brandAligned,
    html: '<p>New arrivals this week.</p><a href="https://click.brandmail.example/c/abc123">Shop Brand.example</a>',
  }),
  invoice: takeout({
    labels: "Category Updates",
    from: "Billing <billing@supplies.example>",
    html: "<p>Dear customer, please pay the attached invoice today.</p>",
  }),
  sent: takeout({ labels: "Sent", from: "Owner <owner@home.example>" }),
  old: takeout({ date: "Sat, 5 Oct 2002 10:00:00 +0000" }),
};

const asMbox = (messages) =>
  messages.map((message, n) => `From 17${n}@xxx Mon Jan  6 04:37:05 +0000 2025\n${message}`).join("\n");

async function measureSample(messages, options = {}) {
  const tally = createTally();
  tally.files.push("All mail Including Spam and Trash.mbox");
  const text = asMbox(messages);
  const chunks = text.match(/[\s\S]{1,4096}/gu).map((part) => Buffer.from(part, "utf8"));
  await measureStream(tally, chunks, { since: "2024-11-26", own: [], limit: Infinity, ...options });
  return tally;
}

test("2.16: each message is measured at Standard and High with Gmail's report read, and counted in its group", async () => {
  const tally = await measureSample(Object.values(sample));
  assert.equal(tally.measured, 5);
  assert.equal(tally.skipped.ownWriting, 1);
  assert.equal(tally.skipped.beforeSince, 1);
  assert.deepEqual(Object.fromEntries(tally.groups), {
    Primary: { messages: 1, standard: 0, high: 0, likely: 0 },
    Promotions: { messages: 2, standard: 1, high: 1, likely: 0 },
    Spam: { messages: 1, standard: 1, high: 1, likely: 1 },
    Updates: { messages: 1, standard: 0, high: 1, likely: 0 },
  });
  assert.equal(tally.firstDate, Date.parse("2025-01-06T04:37:05Z"));
  assert.deepEqual(tally.rules.get("link-domain-mismatch").get("Promotions"), { fired: 1, flagged: 1 });
  assert.deepEqual(tally.rules.get("link-domain-mismatch").get("Spam"), { fired: 1, flagged: 1 });
  assert.deepEqual(tally.rules.get("header-other-domain").get("Promotions"), { fired: 1, flagged: 0 });
  assert.deepEqual(
    tally.flagged.standard.map(({ group, domain, label }) => [group, domain, label]),
    [
      ["Spam", "secure-notice.example", "Likely phishing"],
      ["Promotions", "brandmail.example", "Suspicious"],
    ],
  );
  assert.deepEqual(tally.flagged.highOnly, [
    {
      group: "Updates",
      domain: "supplies.example",
      score: 15,
      label: "Suspicious",
      rules: "content-sensitive-request 12, content-greeting 3",
    },
  ]);
});

test("2.16: question 1 splits the link-text rule by own destination, catalog brand and sole finding", async () => {
  const tally = await measureSample(Object.values(sample));
  assert.deepEqual(Object.fromEntries(tally.linkText), {
    Spam: { fired: 1, ownDestination: 0, brandShown: 1, only: 0 },
    Promotions: { fired: 1, ownDestination: 1, brandShown: 0, only: 1 },
  });
});

test("2.16: question 2 counts Gmail reports, the other-domain finding, its signers and its companions", async () => {
  const tally = await measureSample(Object.values(sample));
  assert.deepEqual(tally.otherDomain.get("Promotions"), {
    messages: 2,
    report: 2,
    finding: 1,
    brand: 0,
    request: 0,
    link: 0,
  });
  assert.equal(tally.otherDomain.get("Updates").report, 0, "a message without Gmail's receipt has no readable report");
  assert.deepEqual([...tally.signing], [["sendgrid.example", 1]]);
  // The same finding with a brand claim, a request and a link finding beside it.
  const lure = takeout({
    labels: "Spam",
    from: "PayPal <service@paypal-billing.example>",
    auth: viaService.replace("garden.example", "paypal-billing.example"),
    html: "<p>Please confirm your password.</p>" + '<a href="https://login-check.example/s">www.paypal.com</a>',
  });
  const both = await measureSample([lure]);
  assert.deepEqual(both.otherDomain.get("Spam"), { messages: 1, report: 1, finding: 1, brand: 1, request: 1, link: 1 });
});

test("2.16: the report has every section in order, with question 3's Spam ratio and the ground-truth warning", async () => {
  const tally = await measureSample(Object.values(sample));
  const report = formatMailboxReport(tally, { since: "2024-11-26", generated: new Date("2026-11-26T00:00:00Z") });
  const headings = report.split("\n").filter((line) => line.startsWith("#"));
  assert.deepEqual(headings, [
    "# Rules measured on your own mail (ROADMAP 2.16)",
    "## Flags per group",
    "## New senders",
    "## Rules per group",
    "## Flagged messages",
    "### Flagged at Standard: 2",
    "### Flagged only at High: 1",
    "## Question 1: link text naming another site (`link-domain-mismatch`)",
    "## Question 2: authentication passed only for another domain (`header-other-domain`)",
    "## Question 3: the weights against Gmail's Spam label",
  ]);
  assert.match(report, /Files read: All mail Including Spam and Trash\.mbox\./u);
  assert.match(
    report,
    /Measured 5 messages dated 2025-01-06 to 2025-01-06 \(from 2024-11-26 on\)\. Skipped 2: 1 the owner's own writing \(Sent, Drafts or Chat\); 1 older than --since\./u,
  );
  assert.match(report, /\*\*Privacy\.\*\* This report holds no subject, no text, no name and no address/u);
  assert.match(report, /\| Spam \| 1 \| 1 \| 1 \| 1 \|/u);
  assert.match(
    report,
    /\| Rule \| Spam \| Promotions \| Updates \| Primary \|[\s\S]*\| `link-domain-mismatch` \| 1 \(1\) \| 1 \(1\) \| 0 \| 0 \|/u,
    "rules per group in group order",
  );
  assert.match(report, /\| Promotions \| brandmail\.example \| 25 \| Suspicious \| link-domain-mismatch 25 \|/u);
  assert.match(report, /\| Promotions \| 1 \| 1 \| 0 \| 1 \|/u, "question 1 row");
  assert.match(report, /\| sendgrid\.example \| 1 \|/u);
  assert.match(report, /Gmail's Spam label is not ground truth/u);
  // link-domain-mismatch: 1 of 1 Spam message (100%), 1 of 4 elsewhere (25%), ratio 4.
  assert.match(report, /\| `link-domain-mismatch` \| 1 \| 100\.0% \| 1 \| 25\.0% \| 4\.00 \|/u);
  assert.match(report, /\| `header-dmarc` \| 1 \| 100\.0% \| 0 \| 0\.0% \| only in Spam \|/u);
  assert.equal(
    formatSummary(tally, "/tmp/r.md"),
    "Measured 5 messages from 1 file(s); skipped 2.\nFlagged at Standard: 2 (1 Likely phishing); at High: 3.\nCan’t vouch for this sender: 0 of 0 unflagged messages (0.0%), after two weeks of history.\nReport: /tmp/r.md",
  );
});

test("2.16: --limit stops after that many measured messages", async () => {
  const tally = await measureSample(Object.values(sample), { limit: 2 });
  assert.equal(tally.measured, 2);
});

test("2.16: no subject, name, address, link path, own label or body text reaches the report or the terminal", async () => {
  const marker = "Zqxmarker";
  const messages = [
    takeout({
      labels: `Inbox,${marker} family,Category Promotions`,
      from: `"${marker} Shop" <${marker.toLowerCase()}.deals@brandmail.example>`,
      subject: `${marker} subject line`,
      auth: brandAligned,
      html: `<p>${marker} body text.</p><a href="https://click.brandmail.example/${marker}/path?u=${marker}">Shop Brand.example</a>`,
    }),
    takeout({
      labels: "Spam",
      from: `${marker} Person <${marker.toLowerCase()}.person@gmail.com>`,
      subject: `=?UTF-8?Q?${marker}_encoded?=`,
      html:
        `<p>Dear customer, ${marker}: please confirm your password within 24 hours.</p>` +
        `<a href="https://login-check.example/${marker}">www.paypal.com</a>`,
    }),
  ];
  const tally = await measureSample(messages);
  assert.equal(tally.measured, 2);
  const report = formatMailboxReport(tally, { since: "2024-11-26" });
  const summary = formatSummary(tally, join(tmpdir(), "mailbox.md"));
  for (const output of [report, summary]) {
    assert.ok(!output.toLowerCase().includes(marker.toLowerCase()), output);
    assert.ok(!output.includes("@"), "no address");
  }
  assert.match(
    report,
    /\| Spam \| gmail\.com \| \d+ \| Likely phishing \|/u,
    "a free-mail sender is shown by its domain only",
  );
});

// ---------------------------------------------------------------- the command

const run = promisify(execFile);
const command = new URL("../scripts/measure-mailbox.mjs", import.meta.url).pathname;

test("new senders are counted in date order, after two weeks, once each and only on unflagged messages", () => {
  const DAY = 86400000;
  const contact = (day, sender, fields) => ({
    date: day * DAY,
    sender,
    isUnflagged: true,
    isUnvouched: true,
    ...fields,
  });
  const contacts = [
    contact(20, "a.example"),
    contact(0, "a.example"),
    contact(5, "early.example"),
    contact(15, "b.example"),
    contact(16, "b.example"),
    contact(17, "flagged.example", { isUnflagged: false }),
    contact(18, "plain.example", { isUnvouched: false }),
  ];
  assert.deepEqual(newSenderCounts(contacts), { unflagged: 4, unvouched: 1 });
  assert.deepEqual(newSenderCounts([]), { unflagged: 0, unvouched: 0 });
});

test("2.16: the command reads .mbox files from disk, writes the report and prints its summary", async () => {
  const folder = await mkdtemp(join(tmpdir(), "mailbox-"));
  try {
    const marker = "Zqxmarker";
    const first = join(folder, `${marker}-first.mbox`);
    const second = join(folder, "second.mbox");
    await writeFile(first, asMbox([sample.legit, sample.newsletter, sample.sent]), "utf8");
    await writeFile(second, asMbox([sample.phish, sample.shop]), "utf8");
    const out = join(folder, "report.md");
    const { stdout } = await run(process.execPath, [command, first, second, "--out", out, "--since", "2024-01-01"]);
    assert.deepEqual(stdout.trim().split("\n"), [
      "Measured 4 messages from 2 file(s); skipped 1.",
      "Flagged at Standard: 2 (1 Likely phishing); at High: 2.",
      "Can’t vouch for this sender: 0 of 0 unflagged messages (0.0%), after two weeks of history.",
      `Report: ${out}`,
    ]);
    const report = await readFile(out, "utf8");
    assert.match(report, new RegExp(`Files read: ${marker}-first\\.mbox, second\\.mbox\\.`, "u"), "base names only");
    assert.ok(!report.includes(folder), "no folder path in the report");
    const limited = await run(process.execPath, [
      command,
      first,
      second,
      "--out",
      out,
      "--limit",
      "1",
      "--since",
      "2024-01-01",
    ]);
    assert.match(limited.stdout, /^Measured 1 messages from 1 file\(s\); skipped 0\./u);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("2.16: the command refuses unknown arguments, missing files and a report outside reports/ or temp", async () => {
  for (const argv of [
    ["x.mbox", "--eml", "mail-samples"],
    [join(tmpdir(), "no-such-mailbox.mbox")],
    ["x.mbox", "--out", "README.md"],
  ]) {
    await assert.rejects(
      run(process.execPath, [command, ...argv]),
      (error) => {
        assert.equal(error.code, 1);
        assert.ok(error.stderr.trim().length > 0);
        return true;
      },
      argv.join(" "),
    );
  }
});
