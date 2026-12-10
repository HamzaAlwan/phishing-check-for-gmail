import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { relayPlatform } from "../src/detection/relays.js";
import { INSTRUCTIONS } from "../src/ai/opinion.js";

const run = (name, address, text, links = [], options = {}) =>
  analyzeMessage({ sender: { name, address }, links, text, attachments: [] }, options);
const find = (result, code) => result.findings.find((finding) => finding.code === code);

const PAYPAL_CALLBACK = [
  "PayPal",
  "service@paypal.com",
  "Geek Squad sent you an invoice for $499.99 USD. Note from seller: Your Geek Squad subscription renewed for $499.99. If you did not authorize this charge, call +1 808 555 0147 to cancel and get a refund.",
  [{ text: "View and Pay Invoice", href: "https://www.paypal.com/invoice/p/#INV2-ABCD" }],
];
const DRIVE_LURE = [
  "IT Helpdesk (via Google Drive)",
  "drive-shares-dm-noreply@google.com",
  "IT Helpdesk shared a document with you. Message: Open the document and confirm your password to keep your account.",
  [{ text: "Open", href: "https://docs.google.com/document/d/1abc/edit?usp=sharing" }],
];
const DOCUSIGN_BANK = [
  "Payroll Dept via Docusign",
  "dse_NA3@docusign.net",
  "Payroll Dept sent you a document to review and sign. Please reply with your bank account number and routing number so we can update your direct deposit.",
  [{ text: "Review document", href: "https://na3.docusign.net/Signing/EmailStart.aspx?a=abc" }],
];
const QUICKBOOKS_GIFT = [
  "Northwind Supplies",
  "quickbooks@notification.intuit.com",
  "Invoice 1042 from Northwind Supplies. Message: Due to a banking issue please pay this invoice with Apple gift cards and send the codes to our billing team.",
  [{ text: "Review and pay", href: "https://connect.intuit.com/portal/app/CommerceNetwork/view/scs-v1-abc" }],
];

test("the listed services that deliver text written by their users are recognised by their sending address", () => {
  assert.equal(relayPlatform("service@paypal.com")?.name, "PayPal");
  assert.equal(relayPlatform("dse_NA3@docusign.net")?.name, "Docusign");
  assert.equal(relayPlatform("drive-shares-dm-noreply@google.com")?.name, "Google Drive");
  assert.equal(relayPlatform("drive-shares-noreply@google.com")?.name, "Google Drive");
  assert.equal(relayPlatform("quickbooks@notification.intuit.com")?.name, "QuickBooks");
  for (const address of [
    "no-reply@accounts.google.com",
    "anna@northwind.example",
    "service@paypal-help.example",
    "x@intuit.com",
    null,
  ]) {
    assert.equal(relayPlatform(address), null, String(address));
  }
});

test("platform-relayed scams are caught by their wording, with the platform named as genuine", () => {
  for (const [name, address, text, links] of [PAYPAL_CALLBACK, DRIVE_LURE, DOCUSIGN_BANK, QUICKBOOKS_GIFT]) {
    const result = run(name, address, text, links);
    assert.equal(result.label, "Suspicious", address);
    const relay = find(result, "sender-relay-platform");
    assert.equal(relay?.points, 0, address);
    assert.match(relay.details[0], /genuine/u);
    assert.match(relay.details[0], /written by someone else/u);
    assert.equal(find(result, "combo-relayed-request")?.points, 10, address);
  }
});

test("trusting the platform never lowers the wording findings", () => {
  for (const [name, address, text, links] of [PAYPAL_CALLBACK, DRIVE_LURE, DOCUSIGN_BANK, QUICKBOOKS_GIFT]) {
    const plain = run(name, address, "Dear customer, " + text, links);
    const trusted = run(name, address, "Dear customer, " + text, links, {
      allowlist: [address.slice(address.indexOf("@") + 1)],
    });
    assert.equal(trusted.score, plain.score, address);
    assert.equal(trusted.trust?.discount ?? 0, 0, address);
  }
});

test("the same platforms' ordinary notifications stay unflagged and carry no relay note", () => {
  for (const [name, address, text] of [
    [
      "PayPal",
      "service@paypal.com",
      "Contoso Design sent you an invoice for $240.00 USD. Note from seller: Thanks for your business, logo revisions included. Please pay by Friday.",
    ],
    [
      "Anna Berg (via Google Drive)",
      "drive-shares-dm-noreply@google.com",
      "Anna Berg shared a document with you. Message: Here are the notes from Tuesday.",
    ],
    [
      "Fabrikam HR via Docusign",
      "dse_NA3@docusign.net",
      "Fabrikam HR sent you a document to review and sign. Please review and sign your offer letter.",
    ],
    [
      "Northwind Supplies",
      "quickbooks@notification.intuit.com",
      "Invoice 1042 from Northwind Supplies. Balance due $1,250.00. Due date 12/15/2026. Thanks for your business!",
    ],
  ]) {
    const result = run(name, address, text);
    assert.equal(result.label, "Safe", address);
    assert.equal(find(result, "sender-relay-platform"), undefined, address);
    assert.equal(find(result, "combo-relayed-request"), undefined, address);
  }
});

// Square invoices (invoicing@messaging.squareup.com, Square staff answers on community.squareup.com) and SharePoint
// shares from people without an Exchange Online mailbox (no-reply@sharepointonline.com, Microsoft Support).
const SQUARE_GIFT = [
  "Contoso Lawn Care",
  "invoicing@messaging.squareup.com",
  "Contoso Lawn Care sent you an invoice for $180.00. Message: Our card reader is down, please pay this invoice with Target gift cards and email us the codes.",
  [{ text: "Pay invoice", href: "https://squareup.com/pay-invoice/inv:0-ChAbc123" }],
];
const SHAREPOINT_LURE = [
  "Microsoft 365",
  "no-reply@sharepointonline.com",
  "IT Support shared a file with you. Message: Your mailbox is full. Open the file and confirm your password to keep receiving mail.",
  [{ text: "Open", href: "https://contoso.sharepoint.com/:b:/s/it/EabC123" }],
];

test("Square invoices and SharePoint shares are recognised by their exact relaying address only", () => {
  assert.equal(relayPlatform("invoicing@messaging.squareup.com")?.name, "Square");
  assert.equal(relayPlatform("Invoicing@Messaging.Squareup.com")?.name, "Square");
  assert.equal(relayPlatform("no-reply@sharepointonline.com")?.name, "SharePoint");
  for (const address of [
    "receipts@messaging.squareup.com",
    "noreply@messaging.squareup.com",
    "noreply@squareup.com",
    "invoicing@squareup.com",
    "invoicing@messaging.squareup.com.example",
    "sharepoint@sharepointonline.com",
    "no-reply@contoso.sharepointonline.com",
    "no-reply@sharepoint.com",
    "no-reply@microsoft.com",
  ]) {
    assert.equal(relayPlatform(address), null, address);
  }
});

test("a scam relayed by a Square invoice or a SharePoint share is caught by its wording, with the platform named as genuine", () => {
  for (const [name, address, text, links] of [SQUARE_GIFT, SHAREPOINT_LURE]) {
    const result = run(name, address, text, links);
    assert.equal(result.label, "Suspicious", address);
    const relay = find(result, "sender-relay-platform");
    assert.equal(relay?.points, 0, address);
    assert.match(relay.details[0], /genuine/u);
    assert.equal(find(result, "combo-relayed-request")?.points, 10, address);
  }
});

test("ordinary Square invoices and receipts and ordinary SharePoint mail stay unflagged and carry no relay note", () => {
  for (const [name, address, text, links] of [
    [
      "Contoso Lawn Care",
      "invoicing@messaging.squareup.com",
      "Contoso Lawn Care sent you an invoice for $180.00. Message: Thanks for choosing us, see you next month. Please pay by December 5.",
      [{ text: "Pay invoice", href: "https://squareup.com/pay-invoice/inv:0-ChAbc123" }],
    ],
    [
      "Northwind Cafe",
      "receipts@messaging.squareup.com",
      "Receipt from Northwind Cafe. Total $12.40. Visa ending 4242. Thank you for your visit!",
      [],
    ],
    [
      "Microsoft 365",
      "no-reply@sharepointonline.com",
      "Dana shared a file with you. Message: Here is the budget for Q1.",
      [{ text: "Open", href: "https://contoso.sharepoint.com/:x:/s/finance/EabC456" }],
    ],
    [
      "Microsoft 365",
      "no-reply@sharepointonline.com",
      "Dana shared a file with you.",
      [{ text: "Sign in to view", href: "https://contoso.sharepoint.com/:w:/s/team/abc" }],
    ],
  ]) {
    const result = run(name, address, text, links);
    assert.equal(result.label, "Safe", address + ": " + text);
    assert.equal(find(result, "sender-relay-platform"), undefined, address + ": " + text);
    assert.equal(find(result, "combo-relayed-request"), undefined, address + ": " + text);
  }
});

test("SharePoint's guest verification code mail stays Safe", () => {
  const result = run(
    "Microsoft 365",
    "no-reply@sharepointonline.com",
    "Account verification code. To access the file Dana shared with you, use the following code: 482913. This code will expire in 15 minutes.",
  );
  assert.equal(result.label, "Safe");
  assert.equal(find(result, "sender-relay-platform"), undefined);
});

test("the AI is told the sender is genuine and the content was written by someone else", () => {
  assert.match(INSTRUCTIONS, /sender-relay-platform/u);
  assert.match(INSTRUCTIONS, /the sender is genuine, the content was written by someone else/u);
});
