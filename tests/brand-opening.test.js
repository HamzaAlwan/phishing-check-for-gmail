import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { presentResult, shortName, whyFor } from "../src/ui/guidance.js";

// A brand named only in the body (ROADMAP 3.17, candidate D2): the opening of the message presents it as coming from a
// catalog brand, the sender is not that brand, and a link with an action ("Update", "Review document", "Verify") leads
// to one to three sites that are neither the sender's nor the brand's. Shapes from the Nazario 2024 phishing mbox,
// with invented domains.
const OWN = "jo@acme-works.example";
const mail = (name, address, text, links = []) => ({ sender: { name, address }, links, text, attachments: [] });
const link = (text, href) => ({ text, href });
const codes = (result) => result.findings.map(({ code }) => code);
const run = (snapshot, sensitivity = "standard") => analyzeMessage(snapshot, { sensitivity, ownAddress: OWN });
const COMBO = "combo-brand-opening-link";

const PRIME =
  "Hi jo@acme-works.example,\nYour Amazon Prime Membership is set to renew on Wed, June 19, 2024. However, we've noticed that the payment method associated with your Prime membership is no longer valid.\nTo update the default payment method, please click on the button below.";

test("a brand named in the opening, an action link to another site: Suspicious", () => {
  for (const snapshot of [
    mail("Prime Notification", "x7f3k@recovv89-pymnts.shop-sossego.example", PRIME, [
      link("Update Information", "https://docs.google.com/drawings/d/1KSXopHxc3r/preview"),
    ]),
    mail(
      "Document Center",
      "nelda@thehendons.example",
      "You have a new document to review and sign.\nReview Document\njo@acme-works.example, please review and electronically sign by following the link above.\nPowered by DocuSign",
      [link("Review Document", "https://sign-portal.example/doc/88")],
    ),
    mail(
      "Customer service",
      "noreply@trevonilaxentar.example",
      "Your Netflix account is suspended. Please try to pay again or update your payment information.",
      [link("Update payment", "https://engine.dailyaffiliates.example/r/1"), link("Help", "https://help.netflix.com/")],
    ),
  ]) {
    const result = run(snapshot);
    assert.ok(codes(result).includes(COMBO), snapshot.text.slice(0, 40));
    assert.equal(result.label, "Suspicious", snapshot.text.slice(0, 40));
  }
});

test("the combination names the brand, the sender and the site, and explains itself", () => {
  const result = run(
    mail("Prime Notification", "x7f3k@recovv89-pymnts.shop-sossego.example", PRIME, [
      link("Update Information", "https://docs.google.com/drawings/d/1KSX/preview"),
    ]),
  );
  const finding = result.findings.find(({ code }) => code === COMBO);
  assert.equal(finding.points, 25);
  assert.match(finding.details[0], /Amazon/u);
  assert.match(finding.details[0], /shop-sossego\.example/u);
  assert.match(finding.details[0], /docs\.google\.com/u);
  assert.notEqual(shortName(COMBO), "other rule");
  assert.notEqual(whyFor(COMBO), whyFor("no-such-code"));
  const view = presentResult(result);
  assert.equal(view.why[0].code, COMBO);
  assert.ok(
    view.actions.some(({ id }) => id === "sign-in"),
    JSON.stringify(view.actions),
  );
});

test("disguised brand names and a second identical link are still caught", () => {
  for (const text of [
    PRIME.replace("Amazon", "Аmazon"), // Cyrillic А
    PRIME.replace("Amazon", "Am​azon"), // zero-width space
    PRIME.replace("Amazon", "AMAZON"),
    PRIME.replace("Your Amazon Prime Membership", "Your membership with Amazon Prime"),
  ]) {
    const result = run(
      mail("Prime", "a1@moeedapparel.example", text, [
        link("Update Information", "https://update-billing.example/a"),
        link("Update now", "https://update-billing.example/b"),
      ]),
    );
    assert.ok(codes(result).includes(COMBO), text.slice(30, 60));
  }
});

test("genuine mail that names a brand early stays quiet", () => {
  for (const snapshot of [
    // A shop naming its carrier, links to its own site.
    mail(
      "Fabrikam Shop",
      "orders@fabrikam.example",
      "Your order has shipped with DHL. Review your order or track the parcel below.",
      [link("Review your order", "https://www.fabrikam.example/orders/1"), link("Track", "https://www.dhl.com/track")],
    ),
    // Paid with PayPal, the shop's link through a listed mailing service.
    mail(
      "Fabrikam Shop",
      "orders@fabrikam.example",
      "Thanks for your order. You paid with PayPal. Review your order any time.",
      [link("Review your order", "https://u123.ct.sendgrid.net/ls/click?upn=abc")],
    ),
    // A friend mentions a brand; no action link.
    mail("Pat", "pat@gmail.com", "I paid with Revolut yesterday, here are the photos from Amazon Prime night.", [
      link("Photos", "https://photos.fabrikam.example/album"),
    ]),
    // The brand's own mail.
    mail("Amazon.com", "auto-confirm@amazon.com", PRIME, [
      link("Update Information", "https://www.amazon.com/gp/primecentral"),
    ]),
    // A newsletter about a company with links to many sites.
    mail(
      "Tech Weekly",
      "news@tech-weekly.example",
      "Microsoft announced a new Surface today. Review the specs and our verdict below.",
      ["one", "two", "three", "four"].map((name) => link(`Review ${name}`, `https://${name}-site.example/a`)),
    ),
    // The brand named far into the message.
    mail(
      "Fabrikam Club",
      "club@fabrikam.example",
      "Welcome to the club newsletter. ".repeat(12) + "Our partner Netflix offers a discount.",
      [link("Confirm your seat", "https://events-partner.example/rsvp")],
    ),
    // Internal mail from the reader's own organisation.
    mail(
      "IT Service Desk",
      "it@acme-works.example",
      "Your Microsoft 365 licence renews next week. Review your seat in the portal.",
      [link("Review", "https://portal.servicedesk-vendor.example/acme")],
    ),
  ]) {
    const result = run(snapshot);
    assert.ok(!codes(result).includes(COMBO), snapshot.text.slice(0, 50));
    assert.equal(result.label, "Safe", snapshot.text.slice(0, 50));
  }
});

test("an action link to a brand's own site, or only through an undecoded tracker, is not counted", () => {
  for (const links of [
    [
      link("Update Information", "https://www.amazon.com/gp/primecentral"),
      link("Unsubscribe", "https://lists.fabrikam.example/u"),
    ],
    [link("Update Information", "https://u123.ct.sendgrid.net/ls/click?upn=abc")],
    [link("Prime Video", "https://other-site.example/v")],
  ]) {
    const result = run(mail("Prime", "a1@moeedapparel.example", PRIME, links));
    assert.ok(!codes(result).includes(COMBO), links[0].href);
  }
});

test("four or more other sites read as a newsletter, as for mailbox notices", () => {
  const links = ["one", "two", "three", "four"].map((name) => link("Update", `https://${name}-site.example/a`));
  assert.ok(!codes(run(mail("Prime", "a1@moeedapparel.example", PRIME, links))).includes(COMBO));
});

test("a sign-in link already scored as leading away from the claimed brand is not counted twice", () => {
  const result = run(
    mail(
      "PayPal Support",
      "alerts@mail-secure.example",
      "Dear customer, your PayPal account will be suspended. Please verify your password now.",
      [link("Sign in to PayPal", "https://signin.other.example/login")],
    ),
  );
  assert.ok(codes(result).includes("link-unrelated-login"));
  assert.ok(!codes(result).includes(COMBO));
  assert.notEqual(result.label, "Safe");
});
