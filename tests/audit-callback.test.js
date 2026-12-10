import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";

const run = (text, sender = { name: "Billing", address: "billing@invoice-desk.example" }) =>
  analyzeMessage({ sender, links: [], text, attachments: [] });
const callback = (text) => run(text).findings.some(({ code }) => code === "content-callback");

test("a charge or renewal claim plus an instruction to phone a number to cancel or dispute is a callback scam", () => {
  for (const text of [
    "Your subscription renewed for $499.99. If you did not authorize this charge call +1 800 555 0100 to cancel",
    "Invoice #4482 for $499.99 auto-renews today. Call +1 555-0100 within 24 hours to cancel.",
    "Your Norton plan was charged USD 389.00. To request a refund, please call our billing desk at (808) 555-0142.",
    "Order total: €299,00 has been debited. Not you? Dial 0800 555 0199 to stop this payment.",
  ])
    assert.ok(callback(text), text);
  assert.notEqual(
    run("Your subscription renewed for $499.99. If you did not authorize this charge call +1 800 555 0100 to cancel")
      .label,
    "Safe",
  );
});

test("ordinary receipts and support signatures with a phone number stay quiet", () => {
  for (const text of [
    "Thanks for your order of $42.10. It ships tomorrow. Questions? Call us at 1-800-555-0100, Monday to Friday.",
    "Your payment of $120.00 was received. Customer support: +44 20 7946 0958.",
    "We noticed a charge of $35.00 at a restaurant. If you did not make this transaction, call the number on the back of your card.",
    "Your appointment is on Tuesday at 10:00. Call 555-0100 to cancel or reschedule.",
    "Your subscription renewed for $9.99. You can cancel anytime in your account settings. Office: +1 212 555 0100.",
  ]) {
    assert.ok(!callback(text), text);
    assert.equal(run(text).label, "Safe", text);
  }
});

// ROADMAP 3.17 candidate B: in the genuine newsletters the rule flagged, the only reason to dispute was boilerplate:
// a copyright notice ("Any unauthorized use ... is prohibited") or the line on leaving the newsletter ("to cancel your
// subscription to this newsletter"). Those two shapes no longer count as a reason. Requiring the reason beside the
// phone number was tried and dropped: it lost ten held-back 2025 callback scams that give the reason elsewhere.
test("a price list or catalogue whose only dispute word is boilerplate is not a callback", () => {
  for (const text of [
    "This week's fares: Houston to Denver $129, Houston to Boston $189.\n" +
      "To use your miles to purchase these Specials, you must call 1-800-555-0100. There will not be an additional $20 charge.\n" +
      "Purchase your ticket online and save time.\n\n" +
      "This e-mail message and its contents are proprietary. Any unauthorized use, reproduction, or transfer of the message is prohibited.",
    "JavaServer Pages, 2nd Edition ($44.95) is completely revised. To order your copy or for more information, see our catalog or call 1-800-555-0199 or email orders@publisher.example.\n" +
      "Order Number: 5092, 656 pages.\n\n" +
      "--------------------------------\nIf you want to cancel your subscription to this newsletter, go to the preferences page.",
    "Walmart agrees to pay $5.5 million to settle alleged water violations. Washington telecommuting order signed.\n" +
      "To order a copy of the summarized article, contact 1-800-555-0177 or e-mail orders@news.example.\n" +
      "Copyright 2001. Use of this service is subject to the conditions of the license agreement. Unauthorized access or distribution is prohibited.",
  ]) {
    assert.ok(!callback(text), text.slice(0, 60));
    assert.equal(run(text).label, "Safe", text.slice(0, 60));
  }
});

test("a callback stays caught when the reason is in the sentence before or after the number, or the number has dots", () => {
  for (const text of [
    "Your order #A-77812 of $685.00 has been processed. If you did not authorize this charge, you have 24 hours.\nTo cancel, please contact our Customer Care on: +1 (818) 555-0159.",
    "We have billed $399.99 for your annual membership renewal.\nIf you did not make this purchase, contact us.\nCall +1 808 555 0147 now.",
    "Your Geek Squad subscription renewed for $499.99.\nCall +1.808.555.0147 to cancel and get a refund.",
    "Transferred Amount: $4,500.00. Transaction ID: TXN-123456789.\nIf you have questions or did not request this transfer, please contact us at (818) 555-0167.",
    "Invoice INV-5521: $349.00 charged to your card.\nPlease call (888) 555-0102 today.\nIf it wasn't you, we will cancel it and issue a full refund.",
  ])
    assert.ok(callback(text), text.slice(0, 60));
});

test("a callback relayed through a genuine invoicing platform is still a relayed request", () => {
  const result = run(
    "Geek Squad sent you an invoice for $499.99 USD.\nNote from seller: Your Geek Squad subscription renewed for $499.99. If you did not authorize this charge, call +1 808 555 0147 to cancel and get a refund.",
    { name: "service@paypal.com", address: "service@paypal.com" },
  );
  const found = result.findings.map(({ code }) => code);
  assert.ok(found.includes("content-callback"));
  assert.ok(found.includes("combo-relayed-request"));
  assert.notEqual(result.label, "Safe");
});

test("boilerplate wording used as the scam's own reason does not hide a callback", () => {
  for (const text of [
    "We detected unauthorized use of your card: $749.99 charged at an electronics store. Call +1 808 555 0147 now.",
    "Your membership renewed for $299.00. To cancel your subscription, call 1-888-555-0123 within 24 hours.",
    "Order #8812 for $499.00 has been billed. Unauthorized access to your account is suspected. Phone (808) 555-0142.",
    "Your subscription renewed for $399.99. Unauthorized use, reproduction or transfer of this message is prohibited. If you did not authorize this charge, call +1 808 555 0100.",
    "Your Norton plan was charged USD 389.00. Unauthorised use of your licence? To cancel your subscription to the plan, call (808) 555-0142.",
  ])
    assert.ok(callback(text), text.slice(0, 60));
});
