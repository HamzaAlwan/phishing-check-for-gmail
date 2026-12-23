import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { checkContent } from "../src/detection/content.js";
import { presentResult, shortName, whyFor } from "../src/ui/guidance.js";

// Fake mailbox notices (ROADMAP 3.17, candidate 1): the wording is weak alone; it reaches a label only with evidence
// that the reader's own mail system did not send it. The wording below is taken from the shapes seen in the Nazario
// 2024 phishing mbox, with invented domains.
const OWN = "jo@acme-works.example";
const mail = (name, address, text, links = []) => ({ sender: { name, address }, links, text, attachments: [] });
const link = (text, href) => ({ text, href });
const codes = (result) => result.findings.map(({ code }) => code);
const run = (snapshot, sensitivity = "standard", ownAddress = OWN) =>
  analyzeMessage(snapshot, { sensitivity, ownAddress });
const notice = (text) =>
  checkContent(text, null, null, []).findings.find(({ code }) => code === "content-mailbox-notice");

const NOTICES = [
  "The password to your mailbox jo@acme-works.example has expired. To keep using your current password, kindly use the button below.",
  "Your password for jo@acme-works.example is set to expire today. Connect below to keep the same password.",
  "Keep and continue with the same password using the below portal.",
  "Alternatively, you can retain and continue using your existing passwогd for your sign in.",
  "You have (8) Pending incoming messages. Click Confirmation Here to retrieve them.",
  "You have pending incoming emails that failed to process and deliver.",
  "Most of the mail you receive will be put on hold. After re-verifying your email account, all pending emails will be sent.",
  "Your 4 important incoming emails are stuck on the email server.",
  "Due to DNS server errors, some emails are failing to reach your inbox.",
  "Your mailbox is 98% Full. Follow the link to increase your mailbox storage.",
  "Your account has exceeded the allocated storage limit and requires your immediate attention.",
  "You have reached your email storage bandwidth limit.",
  "Our server is holding your incoming messages. Click here to cancel de-activation.",
  "Failure to do so will lead to the deactivation of your email account.",
  "Click below for your mailbox update to be completed.",
  "Please verify email address for jo@acme-works.example to prevent login interruption.",
  "Your credentials for jo@acme-works.example expires in 2 day(s).",
  "Email delivery failed. Due to our new spam policy, your emails will not be delivered to your recipients.",
  "Roundcube has prevented the delivery of 7 new emails to your inbox.",
  "Your account has exceeded its limit. Kindly upgrade your email address NOW!",
  "You need to verify your mail account to continue using our service.",
  "To avoid losing your mailbox and data, you must verify your user to continue using your mailbox.",
];

for (const text of NOTICES) {
  test(`mailbox-notice wording: ${text.slice(0, 60)}`, () => {
    const finding = notice(text);
    assert.ok(finding, "no content-mailbox-notice");
    assert.equal(finding.points, 0);
  });
}

const ORDINARY = [
  "Your password was changed. If this wasn't you, contact us.",
  "Our new password manager makes strong passwords easy.",
  "The invoice is pending approval by finance.",
  "Your order is on hold until the payment clears.",
  "Your card ending in 1234 is expiring soon, so we are sending a new one.",
  "Please verify your email address to finish creating your account.",
  "We held a meeting about the storage room yesterday.",
  "Your subscription will be closed at the end of the month.",
];

for (const text of ORDINARY) {
  test(`ordinary wording is not a mailbox notice: ${text.slice(0, 60)}`, () => {
    assert.equal(notice(text), undefined);
  });
}

test("a newsletter with mailbox wording, your address and links to many sites gets no combination", () => {
  const sites = ["one", "two", "three", "four", "five"].map((name) => link(name, `https://${name}-site.example/a`));
  const result = run(
    mail(
      "Tech Weekly",
      "news@tech-weekly.example",
      "This week in tech. ".repeat(80) +
        "Tip: does your password expire every 90 days? Keep the same password if it is strong. " +
        "This issue was sent to jo@acme-works.example.",
      sites,
    ),
  );
  assert.ok(codes(result).includes("content-mailbox-notice"));
  assert.ok(!codes(result).includes("combo-mailbox-notice"), codes(result).join());
  assert.equal(result.label, "Safe");
});

test("the notice is still caught after 20,000 characters of padding and with look-alike letters", () => {
  const text =
    "Office news. ".repeat(1600) + "Your mailbox jo@acme-works.example is full. Increase your mailbox storage below.";
  const snapshot = mail("Mail Admin", "a@elsewhere.example", text, [
    link("Upgrade", "https://unrelated-site.example/u"),
  ]);
  assert.equal(run(snapshot).label, "Suspicious");
  const lookalike = { ...snapshot, text: text.replace(/[aeo]/gu, (c) => ({ a: "а", e: "е", o: "о" })[c]) };
  assert.equal(run(lookalike).label, "Suspicious");
});

// Now caught.
test("own-organisation sender name, mailbox notice and a link to a page anyone can publish: Suspicious", () => {
  const result = run(
    mail(
      "acme-works.example",
      "support@mail-network.example",
      "Your account jo@acme-works.example password will expire soon. Please use the button below to continue with the same password.",
      [link("Keep Same Password", "https://ipfs.io/ipfs/bafkreiexample#jo@acme-works.example")],
    ),
  );
  assert.equal(result.label, "Suspicious");
  assert.ok(codes(result).includes("combo-mailbox-notice"), codes(result).join());
  assert.equal(result.findings.find(({ code }) => code === "combo-mailbox-notice").points, 25);
  assert.equal(result.score, 40);
});

test("a generic sender name that names the reader's address and links to an unrelated site: Suspicious", () => {
  const result = run(
    mail(
      "IT Support",
      "account@tukachina.example",
      "Hello jo, The password to your mailbox ( jo@acme-works.example ) is set to expire soon. Kindly click below link to keep using your existing password.",
      [link("Keep Using Existing Password", "https://garden-studio.example/.well-known/keep.html")],
    ),
  );
  assert.equal(result.label, "Suspicious");
  assert.equal(result.score, 25);
  const combo = result.findings.find(({ code }) => code === "combo-mailbox-notice");
  assert.match(combo.details[0], /tukachina\.example/u);
  assert.match(combo.details[0], /garden-studio\.example/u);
});

test("the combination alone never reaches Likely phishing", () => {
  const result = run(
    mail("Mail Admin", "a@elsewhere.example", "Your mailbox jo@acme-works.example is full. Upgrade storage below.", [
      link("Upgrade", "https://unrelated-site.example/u"),
    ]),
    "high",
  );
  assert.equal(result.label, "Suspicious");
  assert.ok(result.score < 55);
});

// Still not flagged.
const STAYS_LOW = [
  [
    "a real password-expiry notice from the reader's own domain, linking to its own sign-in",
    mail(
      "IT Service Desk",
      "it@acme-works.example",
      "Your password for jo@acme-works.example expires in 3 days. Please change it as soon as possible, or keep using your current password until then.",
      [link("Change password", "https://sso.acme-works.example/password")],
    ),
  ],
  [
    "a real password-expiry notice from the reader's own domain, linking to Okta",
    mail(
      "IT",
      "it@acme-works.example",
      "Your password expires in 3 days. Sign in to choose a new one before it expires.",
      [link("Sign in", "https://acme-works.okta.com/signin")],
    ),
  ],
  [
    "a real password-expiry notice from the reader's own domain, linking to Microsoft",
    mail(
      "IT Service Desk",
      "it@acme-works.example",
      "Your password will expire in 5 days. Update it immediately at the Microsoft sign-in page.",
      [link("Sign in", "https://login.microsoftonline.com/common")],
    ),
  ],
  [
    "an IT notice sent by the organisation's helpdesk platform, linking to its own portal",
    mail(
      "Acme IT",
      "support@acmeworks.zendesk.com",
      "Ticket #4471: Your mailbox is full. We have increased your mailbox storage to 100 GB; no action is needed.",
      [link("View ticket", "https://acmeworks.zendesk.com/hc/requests/4471")],
    ),
  ],
  [
    "a quarantine digest from a mail-security vendor's own domain",
    mail(
      "Quarantine Digest",
      "digest@mailguard-vendor.example",
      "You have 3 messages held in quarantine for jo@acme-works.example. Review them below; held messages are deleted after 14 days.",
      [
        link("Release", "https://portal.mailguard-vendor.example/release?id=1"),
        link("Review all", "https://portal.mailguard-vendor.example/digest"),
      ],
    ),
  ],
  [
    "a newsletter mentioning password expiry in its first lines, linking to its own site",
    mail(
      "Security Weekly",
      "news@security-weekly.example",
      "Should your password expire every 90 days? Most guidance now says no. This issue was sent to jo@acme-works.example.",
      [link("Read more", "https://security-weekly.example/password-expiry")],
    ),
  ],
];

for (const [name, snapshot] of STAYS_LOW) {
  test(`stays unflagged at Standard: ${name}`, () => {
    const result = run(snapshot);
    assert.equal(result.label, "Safe", `${result.score} ${codes(result).join()}`);
    assert.ok(!codes(result).includes("combo-mailbox-notice"), codes(result).join());
  });
}

test("Gmail, Outlook and iCloud storage-full notices from their own domains stay unflagged", () => {
  const cases = [
    [
      "me@gmail.com",
      mail("Google", "no-reply@google.com", "Your Google storage is full. You can't send or receive email in Gmail.", [
        link("Get more storage", "https://one.google.com/storage"),
      ]),
    ],
    [
      "me@outlook.com",
      mail(
        "Outlook.com",
        "no-reply@microsoft.com",
        "Your mailbox is almost full. You will soon be unable to send or receive messages.",
        [link("Manage storage", "https://outlook.live.com/mail/0/options/general/storage")],
      ),
    ],
    [
      "me@icloud.com",
      // Apple sends these from email.apple.com; a brand name on a consumer @icloud.com mailbox is flagged by design.
      mail(
        "iCloud",
        "noreply@email.apple.com",
        "Your iCloud storage is full. Your mailbox has exceeded its storage limit.",
        [link("Upgrade", "https://www.icloud.com/settings/")],
      ),
    ],
  ];
  for (const [ownAddress, snapshot] of cases) {
    const result = run(snapshot, "standard", ownAddress);
    assert.equal(result.label, "Safe", `${ownAddress}: ${result.score} ${codes(result).join()}`);
    assert.ok(!codes(result).includes("combo-mailbox-notice"), ownAddress);
  }
});

test("weak mailbox wording with urgency and a generic greeting stays below Suspicious at Standard", () => {
  const snapshot = mail(
    "Mail Admin",
    "admin@elsewhere.example",
    "Dear user, your mailbox is full. Act now: messages are held immediately.",
    [],
  );
  const result = run(snapshot);
  assert.ok(codes(result).includes("content-mailbox-notice"));
  assert.equal(result.label, "Safe", `${result.score} ${codes(result).join()}`);
});

test("mailbox wording with urgency stays below Suspicious at High too", () => {
  const snapshot = mail(
    "IT Service Desk",
    "it@acme-works.example",
    "Your password expires today. Change it immediately.",
    [],
  );
  const result = run(snapshot, "high");
  assert.ok(codes(result).includes("content-mailbox-notice"));
  assert.equal(result.label, "Safe", `${result.score} ${codes(result).join()}`);
});

test("without the reader's address the combination needs the own-organisation name", () => {
  const snapshot = mail("Mail Admin", "admin@elsewhere.example", "Your mailbox storage is full. Upgrade below.", [
    link("Upgrade", "https://unrelated-site.example/u"),
  ]);
  assert.ok(!codes(run(snapshot, "standard", undefined)).includes("combo-mailbox-notice"));
  assert.ok(!codes(run(snapshot)).includes("combo-mailbox-notice"));
});

test("the warning explains both findings and advises signing in without the link", () => {
  const result = run(
    mail("IT Support", "account@elsewhere.example", "Your mailbox is full: jo@acme-works.example.", [
      link("Upgrade", "https://unrelated-site.example/u"),
    ]),
  );
  const view = presentResult(result);
  assert.ok(
    view.actions.some(({ id }) => id === "sign-in"),
    JSON.stringify(view.actions),
  );
  assert.equal(view.why[0].code, "combo-mailbox-notice");
  for (const code of ["content-mailbox-notice", "combo-mailbox-notice"]) {
    assert.notEqual(whyFor(code), whyFor("no-such-code"), code);
    assert.notEqual(shortName(code), "other rule", code);
  }
});
