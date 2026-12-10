import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { RESULT_ACTIONS, presentResult } from "../src/ui/guidance.js";

const ids = (snapshot, options) =>
  presentResult(analyzeMessage({ links: [], attachments: [], text: "", ...snapshot }, options)).actions.map(
    ({ id }) => id,
  );
const sender = { name: "Accounts", address: "ar@vendor-payments.example" };

test("E1: advice follows the findings, most important first, report last, at most four lines", () => {
  assert.deepEqual(
    ids({ sender, text: "Our bank account details have changed. Please make payment to the new account." }),
    ["pay-verify", "avoid", "report"],
  );
  assert.deepEqual(
    ids({
      sender: { name: "IT Helpdesk", address: "helpdesk@corp-mail.example" },
      text: "Your account will be suspended within 24 hours. Please confirm your password.",
      links: [{ text: "Sign in", href: "https://mailbox-renew.example/login" }],
    }),
    ["sign-in", "avoid", "verify", "report"],
  );
  assert.deepEqual(
    ids({
      sender: { name: "Ann", address: "ann@files.example" },
      text: "See the attached file.",
      attachments: ["invoice.html", "x.exe"],
    }),
    ["attachment", "verify", "report"],
  );
  assert.deepEqual(
    ids({
      sender: { name: "Billing", address: "billing@invoice-desk.example" },
      text: "Your subscription renewed for $499.99. If you did not authorize this charge call +1 800 555 0100 to cancel",
    }),
    ["callback", "avoid", "report"],
  );
  for (const actions of [
    ids({
      sender,
      text: "Please pay invoice 7. Please confirm your password. Our bank details have changed.",
      attachments: ["a.exe"],
      links: [{ text: "Sign in", href: "https://x-login.example/a" }],
    }),
  ]) {
    assert.ok(actions.length <= 4);
    assert.equal(actions.at(-1), "report");
  }
});

test("E1: generic advice stays the fallback", () => {
  const view = presentResult(
    analyzeMessage({
      sender: { name: "Shop", address: "desk@shop.example" },
      text: "Hello",
      links: [{ text: "shop.example", href: "https://different.example/guide" }],
      attachments: [],
    }),
  );
  assert.deepEqual(
    view.actions.map(({ id }) => id),
    ["avoid", "verify", "report"],
  );
  for (const action of RESULT_ACTIONS) assert.equal(typeof action.text, "string");
});
