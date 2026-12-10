import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { validatePayload } from "../src/ai/payload.js";

const codes = (result) => result.findings.map(({ code }) => code);
const fromSender = (name, address, extra = {}) => analyzeMessage({ sender: { name, address }, links: [], ...extra });

test("combosquats need corroboration", () => {
  assert.ok(codes(fromSender("Account Team", "x@paypal-verify.com")).includes("sender-lookalike"));
  assert.ok(codes(fromSender("Account Team", "x@fedex-delivery.com")).includes("sender-lookalike"));
  assert.ok(codes(fromSender("Account Team", "x@paypa1-support.com")).includes("sender-lookalike"));
  assert.ok(!codes(fromSender("Sam", "hello@amazonrivers.example")).includes("sender-lookalike"));
  const dental = fromSender("Apple Valley Dental", "hello@apple-valley-dental.example");
  assert.ok(!codes(dental).some((code) => code.startsWith("sender-")));
});

test("brand domains inside subdomains are impersonation", () => {
  const result = analyzeMessage({
    sender: { name: "Sam", address: "sam@neutral.example" },
    links: [{ text: "Open", href: "https://docs.google.com.share-doc.example/x" }],
  });
  assert.ok(codes(result).includes("link-lookalike"));
});

test("typo rule no longer flags ordinary words", () => {
  for (const address of ["sales@apply.com", "sales@ample.com"]) {
    assert.ok(!codes(fromSender("Sales", address)).includes("sender-lookalike"), address);
  }
  for (const address of ["x@appel.com", "x@aple.com", "x@paypai.com"]) {
    assert.ok(codes(fromSender("Sam", address)).includes("sender-lookalike"), address);
  }
});

test("new confusables", () => {
  assert.ok(codes(fromSender("Billing", "billing@netflıx.com")).includes("sender-lookalike"));
});

test("link destinations are checked for lookalikes", () => {
  const result = analyzeMessage({
    sender: { name: "Sam", address: "sam@neutral.example" },
    links: [{ text: "Review activity", href: "https://paypa1.com/activity" }],
  });
  assert.ok(codes(result).includes("link-lookalike"));
  assert.ok(result.score >= 25);
});

test("business names that contain a brand word are not claims", () => {
  assert.ok(
    !codes(fromSender("Apple Valley Dental", "hello@applevalleydental.example")).includes("sender-brand-mismatch"),
  );
  const body = fromSender("Valley Dental", "hello@valleydental.example", {
    text: "You’re receiving this from Apple Valley Dental",
  });
  assert.ok(!codes(body).includes("content-brand-claim"));
  assert.ok(codes(fromSender("Apple Support", "x@other.example")).includes("sender-brand-mismatch"));
});

test("AI signals accept the new code", () => {
  assert.equal(
    validatePayload({
      findings: [{ code: "link-lookalike", count: "one" }],
      partial: false,
      authentication: { spf: "pass", dkim: "pass", dmarc: "pass" },
      sender: { domain: null, claimsBrand: null },
      links: { count: 0, domains: [], evidence: [] },
      attachments: { types: [] },
    }),
    true,
  );
});

test("owned content hosts are not combosquats", () => {
  const result = analyzeMessage({
    sender: { name: "Microsoft 365", address: "no-reply@sharepointonline.com" },
    links: [{ text: "Open", href: "https://contoso.sharepoint.com/x" }],
  });
  assert.ok(!codes(result).includes("link-lookalike"));
});

test("look-alike content hosts still are", () => {
  const result = analyzeMessage({
    sender: { name: "Microsoft 365", address: "alerts@other.example" },
    links: [{ text: "Open", href: "https://contoso.sharepoint-files.example/x" }],
  });
  assert.ok(codes(result).includes("link-lookalike"));
});

test("generic and short brand keys need a claim", () => {
  for (const host of [
    "live-support",
    "live-chat-help",
    "mail-support",
    "e-mail-update",
    "office-supply-help",
    "meta-help",
    "usps-delivery",
    "dhl-express",
  ]) {
    assert.ok(!codes(fromSender("Sam", `x@${host}.example`)).includes("sender-lookalike"), host);
  }
  assert.ok(codes(fromSender("Microsoft", "x@office-help.example")).includes("sender-lookalike"));
  assert.ok(codes(fromSender("USPS", "x@usps-delivery.example")).includes("sender-lookalike"));
  assert.ok(codes(fromSender("DHL", "x@dhl-express.example")).includes("sender-lookalike"));
  assert.ok(codes(fromSender("Account Team", "x@paypal-verify.com")).includes("sender-lookalike"));
});

test("brand-name claims with extra words are still claims", () => {
  for (const [name, address] of [
    ["DHL Express", "a@dhlexpress-fake.example"],
    ["Amazon Prime", "a@amazonprime-offers.example"],
    ["PayPal Credit", "a@paypalcredit-now.example"],
    ["PayPal Holdings", "a@paypalholdings.example"],
    ["Apple Valley Dental", "hello@applevalleydentalcare.example"],
  ]) {
    assert.ok(codes(fromSender(name, address)).includes("sender-brand-mismatch"), address);
  }
  for (const address of ["hello@applevalleydental.example", "hello@apple-valley-dental.example"]) {
    assert.ok(!codes(fromSender("Apple Valley Dental", address)).includes("sender-brand-mismatch"), address);
  }
});

test("support-named combosquats and content hosts as senders", () => {
  assert.ok(codes(fromSender("Apple Support", "x@apple-support.example")).includes("sender-lookalike"));
  assert.ok(codes(fromSender("Microsoft", "x@contoso.sharepoint.com")).includes("sender-brand-mismatch"));
});

test("a brand’s short or plain name on another suffix is not a look-alike by itself", () => {
  for (const address of ["ivan@mail.ru", "max@mail.de", "anna@db.com", "lee@chase.co.uk"]) {
    assert.deepEqual(
      codes(fromSender("Friend", address)).filter((code) => code.startsWith("sender-")),
      [],
      address,
    );
  }
  for (const href of [
    "https://www.google.co.uk/maps/place/x",
    "https://maps.google.de/x",
    "https://amzn.eu/d/abc123",
    "https://fb.watch/abc/",
    "https://fb.me/xyz",
    "https://www.meta.ai/",
    "https://www.dhl.ch/de/privatkunden.html",
  ]) {
    const result = analyzeMessage({
      sender: { name: "Alex", address: "alex@gmail.com" },
      links: [{ text: "here", href }],
    });
    assert.ok(!codes(result).includes("link-lookalike"), href);
    assert.equal(result.label, "Safe", href);
  }
});

test("a regional brand sender linking to its own domain is not counted twice", () => {
  const amazon = analyzeMessage({
    sender: { name: "Amazon.co.za", address: "auto-confirm@amazon.co.za" },
    links: [{ text: "View order", href: "https://www.amazon.co.za/gp/css/order-details" }],
  });
  assert.ok(!codes(amazon).includes("link-lookalike"));
  assert.notEqual(amazon.label, "Likely phishing");
  const dhl = analyzeMessage({
    sender: { name: "DHL Paket", address: "noreply@dhl.at" },
    links: [{ text: "Sendung verfolgen", href: "https://www.dhl.at/track" }],
  });
  assert.ok(!codes(dhl).includes("link-lookalike"));
  assert.notEqual(dhl.label, "Likely phishing");
});

test("look-alike lures still score", () => {
  const lure = (href) =>
    analyzeMessage({
      sender: { name: "PayPal Support", address: "alert@paypal-secure-login.example" },
      links: [{ text: "Sign in", href }],
    });
  const elsewhere = lure("https://paypal-login.example/signin");
  assert.ok(elsewhere.score >= 65, String(elsewhere.score));
  const own = lure("https://paypal-secure-login.example/login");
  assert.ok(codes(own).includes("sender-lookalike") && codes(own).includes("link-unrelated-login"));
  assert.ok(!codes(own).includes("link-lookalike"));
  assert.equal(own.label, "Likely phishing");
  const claimed = analyzeMessage({
    sender: { name: "PayPal", address: "alert@other.example" },
    links: [{ text: "Review", href: "https://paypal.example/review" }],
  });
  assert.ok(codes(claimed).includes("link-lookalike"));
  for (const address of ["x@paypa1.com", "x@arnazon.com", "x@xn--pypal-4ve.com", "x@mail-secure.example"]) {
    const expected = address !== "x@mail-secure.example";
    assert.equal(codes(fromSender("Sam", address)).includes("sender-lookalike"), expected, address);
  }
});

test("a business-name exemption does not hold with a sign-in link the brand doesn’t own", () => {
  for (const [name, address, href] of [
    ["PayPal Buyer Protection", "alerts@buyerprotection.example", "https://buyerprotection.example/login"],
    ["PayPal Buyer Protection", "alerts@paypalbuyerprotection.example", "https://paypalbuyerprotection.example/login"],
    ["Microsoft Office Suite", "alerts@officesuite.example", "https://officesuite.example/login"],
  ]) {
    const result = analyzeMessage({ sender: { name, address }, links: [{ text: "Sign in", href }] });
    assert.ok(codes(result).includes("sender-brand-mismatch"), address);
    assert.ok(codes(result).includes("link-unrelated-login"), address);
    assert.equal(result.label, "Suspicious", address);
  }
  const body = analyzeMessage({
    sender: { name: "Valley Dental", address: "hello@valleydental.example" },
    text: "You’re receiving this from Apple Valley Dental",
    links: [{ text: "Sign in", href: "https://valleydental.example/login" }],
  });
  assert.ok(codes(body).includes("content-brand-claim"));
  assert.ok(codes(body).includes("link-unrelated-login"));
  const own = analyzeMessage({
    sender: { name: "PayPal Buyer Protection", address: "alerts@buyerprotection.example" },
    links: [
      { text: "Sign in", href: "https://www.paypal.com/signin" },
      { text: "Read more", href: "https://buyerprotection.example/faq" },
    ],
  });
  assert.deepEqual(codes(own), []);
  const dental = analyzeMessage({
    sender: { name: "Apple Valley Dental", address: "office@applevalleydental.example" },
    links: [{ text: "Directions", href: "https://applevalleydental.example/visit" }],
  });
  assert.deepEqual(codes(dental), []);
});

test("booking and chase in a domain need a claim of that brand", () => {
  for (const address of [
    "noreply@salon-booking-online.example",
    "confirm@booking-service.example",
    "noreply@my-booking-app.example",
    "tickets@chase-center-tickets.example",
    "x@cooking.com",
    "x@looking.com",
    "x@hooking.com",
  ]) {
    assert.ok(!codes(fromSender("Sam", address)).includes("sender-lookalike"), address);
  }
  const link = analyzeMessage({
    sender: { name: "Sam", address: "sam@neutral.example" },
    links: [{ text: "Book a time", href: "https://salon.booking-online.example/x" }],
  });
  assert.ok(!codes(link).includes("link-lookalike"));
  assert.ok(codes(fromSender("Booking.com", "x@booking-secure-login.example")).includes("sender-lookalike"));
  assert.ok(codes(fromSender("Booking.com", "x@cooking.com")).includes("sender-lookalike"));
  assert.ok(codes(fromSender("Chase Bank", "x@chase-center-tickets.example")).includes("sender-lookalike"));
});

test("plain generic-word labels on other suffixes need a claim", () => {
  for (const address of ["info@office.de", "hello@booking.de", "team@outlook.de"]) {
    const result = analyzeMessage({ sender: { name: "Sam", address }, links: [], text: "Hi", attachments: [] });
    assert.ok(!result.findings.some(({ code }) => code === "sender-lookalike"), address);
  }
  const claimed = analyzeMessage({
    sender: { name: "Microsoft", address: "info@office.de" },
    links: [],
    text: "Hi",
    attachments: [],
  });
  assert.ok(claimed.findings.some(({ code }) => code === "sender-lookalike"));
});
