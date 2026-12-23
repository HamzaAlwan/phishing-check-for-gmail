import assert from "node:assert/strict";
import test from "node:test";
import { formatReport, measure, outcomeIfNew } from "../scripts/measure.mjs";

const mail = (name, address, text, links = [], attachments = []) => ({
  sender: { name, address },
  links,
  text,
  attachments,
});
const entries = [
  {
    id: "p-caught",
    kind: "phish",
    expect: { atLeast: "Suspicious" },
    snapshot: mail("PayPal", "service@paypal-secure-login.example", "Please confirm your password.", [
      { text: "Log in", href: "https://paypal-secure-login.example/login" },
    ]),
  },
  {
    id: "p-missed",
    kind: "phish",
    expect: { atLeast: "Suspicious" },
    snapshot: mail("Ann", "ann@corp.example", "Hello there."),
  },
  {
    id: "l-clean",
    kind: "legit",
    expect: { label: "Safe" },
    snapshot: mail("Shop", "orders@shop.example", "Thanks for your order."),
  },
  {
    id: "l-alarm",
    kind: "legit",
    expect: { label: "Safe" },
    snapshot: mail("PayPal", "service@paypal-secure-login.example", "Please confirm your password.", [
      { text: "Log in", href: "https://paypal-secure-login.example/login" },
    ]),
  },
  {
    id: "oos",
    kind: "phish",
    expect: { outOfScope: true, why: "image only" },
    snapshot: mail("X", "x@x.example", "Scan the code."),
  },
];

test("measure counts misses and false alarms per sensitivity and lists unchecked entries", () => {
  const report = measure(entries);
  assert.equal(report.levels.standard.phish, 2);
  assert.equal(report.levels.standard.misses, 1);
  assert.equal(report.levels.standard.legit, 2);
  assert.equal(report.levels.standard.falseAlarms, 1);
  assert.deepEqual(report.levels.standard.missed, ["p-missed"]);
  assert.deepEqual(report.levels.standard.alarmed, ["l-alarm"]);
  assert.deepEqual(
    report.unchecked.map(({ id }) => id),
    ["oos"],
  );
  assert.deepEqual(Object.keys(report.levels), ["high", "standard"]);
});

test("measure attributes each rule code to caught phish and to legit entries it fired on", () => {
  const { rules } = measure(entries);
  const lookalike = rules.get("sender-lookalike");
  assert.equal(lookalike.caught, 1);
  assert.equal(lookalike.legitFired, 1);
  assert.ok(!rules.has("content-greeting"));
});

test("formatReport prints the per-rule table, the level totals and the unchecked list", () => {
  const text = formatReport(measure(entries));
  assert.match(text, /sender-lookalike/u);
  assert.match(text, /standard: 1\/2 phish missed, 1\/2 legit flagged/u);
  assert.match(text, /oos \(outOfScope\): image only/u);
});

test("missed phish are counted by what they read when their senders are new, brands' own domains excepted", () => {
  const link = [{ text: "Read the notes", href: "https://elsewhere.example/notes" }];
  const outcome = (address, links = link) => outcomeIfNew(mail("Ann", address, "Hello there.", links), {});
  assert.equal(outcome("ann@corp.example"), "unvouched");
  assert.equal(outcome("ann@gmail.com"), "unvouched");
  assert.equal(outcome("ann@corp.example", []), "quiet");
  assert.equal(outcome("service@paypal.com"), "quiet");
  assert.equal(outcome(""), "quiet");
  const payment = mail("Ann", "ann@corp.example", "Please pay invoice 1042 as soon as possible.");
  assert.equal(outcomeIfNew(payment, {}), "warned");
  const linked = { ...entries[1], snapshot: { ...entries[1].snapshot, links: link } };
  const report = measure([entries[1], linked]);
  assert.deepEqual(report.levels.standard.ifNew, { warned: 0, unvouched: 1, quiet: 1 });
  assert.match(formatReport(report), /are new: 0 warned, 1 “Can’t vouch for this sender”, 1 still quiet/u);
});
