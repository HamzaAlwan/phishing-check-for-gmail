import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { presentResult, shortName, whyFor } from "../src/ui/guidance.js";

// A message that addresses the reader by their own email address (ROADMAP 3.17): the address is in the opening, the
// sender is outside the reader's organisation, and a link leads to one to three sites that are neither the sender's
// nor the reader's. Shapes from the Nazario 2024 phishing mbox, with invented domains.
const OWN = "jo@acme-works.example";
const mail = (name, address, text, links = []) => ({ sender: { name, address }, links, text, attachments: [] });
const link = (text, href) => ({ text, href });
const codes = (result) => result.findings.map(({ code }) => code);
const run = (snapshot, options = {}) =>
  analyzeMessage(snapshot, { sensitivity: "standard", ownAddress: OWN, ...options });
const COMBO = "combo-reader-named-link";

const PAYROLL = mail(
  "HR",
  "hr@waventures-mail.example",
  'HR and Executive has shared "Your August Payroll Report.xlsx" With You jo@acme-works.example.\nOpen in Excel',
  [
    link("Open in Excel", "https://files.khobregan.example/x"),
    link("Download Document", "https://files.khobregan.example/y"),
  ],
);

test("the reader's address in the opening, a link to an unrelated site: Suspicious", () => {
  for (const snapshot of [
    PAYROLL,
    mail(
      "Voicemail",
      "vm@icionvend.example",
      "Hello JO@Acme-Works.example , You missed a call from (971) 265-xx19. Click PLAY AUDIO",
      [link("PLAY AUDIO", "https://candour-tankers.example/play")],
    ),
    mail(
      "Accounts Department",
      "pay@grocery-manila.example",
      "New Salary Payment Sheet Available\nDear jo@acme-works.example , We are pleased to inform you",
      [link("", "https://ipfs.io/ipfs/bafybeiexample")],
    ),
  ]) {
    const result = run(snapshot);
    assert.ok(codes(result).includes(COMBO), snapshot.text.slice(0, 40));
    assert.equal(result.label, "Suspicious", snapshot.text.slice(0, 40));
  }
});

test("the combination names the sender and the site, and explains itself", () => {
  const result = run(PAYROLL);
  const finding = result.findings.find(({ code }) => code === COMBO);
  assert.equal(finding.points, 25);
  assert.deepEqual(finding.details, [
    "The message addresses you by your email address, but it comes from waventures-mail.example, outside your organisation, and its link goes to files.khobregan.example, a site that is neither the sender’s nor yours.",
  ]);
  assert.notEqual(shortName(COMBO), "other rule");
  assert.notEqual(whyFor(COMBO), whyFor("no-such-code"));
  assert.equal(presentResult(result).why[0].code, COMBO);
});

test("without the reader's address known, or without it in the opening, nothing is added", () => {
  assert.equal(codes(run(PAYROLL, { ownAddress: undefined })).includes(COMBO), false);
  const late = { ...PAYROLL, text: "x".repeat(320) + " jo@acme-works.example" };
  assert.equal(codes(run(late)).includes(COMBO), false);
  const absent = { ...PAYROLL, text: "HR has shared a report with you." };
  assert.equal(codes(run(absent)).includes(COMBO), false);
});

test("a sender inside the reader's organisation is left alone", () => {
  const inside = { ...PAYROLL, sender: { name: "HR", address: "hr@mail.acme-works.example" } };
  assert.equal(codes(run(inside)).includes(COMBO), false);
});

test("links to the sender's own site, the reader's site or a known brand are no lure", () => {
  for (const href of [
    "https://app.waventures-mail.example/r",
    "https://intranet.acme-works.example/r",
    "https://www.paypal.com/",
  ]) {
    const snapshot = { ...PAYROLL, links: [link("Open in Excel", href)] };
    assert.equal(codes(run(snapshot)).includes(COMBO), false, href);
  }
  assert.equal(codes(run({ ...PAYROLL, links: [] })).includes(COMBO), false);
});

test("a brand's own mail is left alone", () => {
  const snapshot = mail("PayPal", "service@paypal.com", "Hello jo@acme-works.example, a partner sent you an offer.", [
    link("See the offer", "https://partner-shop.example/offer"),
  ]);
  assert.equal(codes(run(snapshot)).includes(COMBO), false);
});

test("a newsletter with many links or links to many sites is left alone", () => {
  const many = Array.from({ length: 9 }, (unused, index) =>
    link("Story " + index, "https://news-site.example/" + index),
  );
  assert.equal(codes(run({ ...PAYROLL, links: many })).includes(COMBO), false);
  const sites = ["one", "two", "three", "four"].map((name) => link("Read", `https://${name}-site.example/`));
  assert.equal(codes(run({ ...PAYROLL, links: sites })).includes(COMBO), false);
});

test("the address in a quoted reply or a subscription line does not count", () => {
  for (const text of [
    'Ok, I will buy them.\n--- "Jo" <jo@acme-works.example> wrote:\n> let me know',
    "-----Original Message-----\nFrom: sam@other.example\nTo: jo@acme-works.example\nSubject: lunch",
    "You are subscribed as: jo@acme-works.example\nThis week's specials",
    "Parimat\n8. mail 2025 kell 14.16 kirjutas Jo Standen < jo@acme-works.example > nii:\nTervist",
    "Henry\nFrom: Jo Standen <jo@acme-works.example>\nDate: Friday, 12 April 2024",
    "This message was sent to jo@acme-works.example at your request.",
  ]) {
    const snapshot = mail("Sam", "sam@other-firm.example", text, [
      link("the listing", "https://auctions-site.example/item/1"),
    ]);
    assert.equal(codes(run(snapshot)).includes(COMBO), false, text.slice(0, 30));
  }
});

test("it is not counted on top of the mailbox-notice or brand-opening combinations", () => {
  const prime = mail(
    "Prime Notification",
    "x7f3k@recovv89-pymnts.shop-sossego.example",
    "Hi jo@acme-works.example,\nYour Amazon Prime Membership is set to renew. To update the default payment method, please click on the button below.",
    [link("Update Information", "https://billing-portal.example/u")],
  );
  const result = run(prime);
  assert.ok(codes(result).includes("combo-brand-opening-link"));
  assert.equal(codes(result).includes(COMBO), false);
  assert.equal(result.scoreParts.combination, 25);
});

test("a site that carries the sender's name is the sender's own, on whatever domain", () => {
  const pairs = [
    ["notify@teamboard-mail.example", "https://app.teamboard.example/invite/1"],
    ["no-reply@teamboard.example", "https://www.teamboard-app.example/invite/1"],
    ["hello@mail.getteamboard.example", "https://teamboard.example/invite/1"],
  ];
  for (const [address, href] of pairs) {
    const snapshot = mail("Teamboard", address, "Hi jo@acme-works.example, you were invited to a board.", [
      link("Accept the invitation", href),
    ]);
    assert.equal(codes(run(snapshot)).includes(COMBO), false, address);
  }
  // A short shared fragment is no kinship: "mail" and "app" appear in unrelated names.
  const unrelated = mail("Docs", "docs@mailroom.example", "Hi jo@acme-works.example, a file was shared with you.", [
    link("Open", "https://mail-files.example/x"),
  ]);
  assert.ok(codes(run(unrelated)).includes(COMBO));
});
