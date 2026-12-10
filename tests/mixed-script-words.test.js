import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { mixedWords } from "../src/detection/scripts.js";
import { groupOf, shortName, whyFor } from "../src/ui/guidance.js";

// Latin words written with look-alike Cyrillic or Greek letters ("Bаnk", "ρassword"): a disguise that genuine mail has
// no use for (ROADMAP 3.17). Shapes from the Nazario 2024 phishing mbox.
const mail = (name, text, links = []) => ({
  sender: { name, address: "notice@plain-sender.example" },
  links,
  text,
  attachments: [],
});
const codes = (result) => result.findings.map(({ code }) => code);
const NAME = "sender-name-mixed-script";
const TEXT = "content-mixed-script";

test("mixedWords finds Latin words with Cyrillic or Greek letters inside, each once", () => {
  assert.deepEqual(mixedWords("Chase Bаnk and Bаnk again, your ρassword"), ["Bаnk", "ρassword"]);
  assert.deepEqual(mixedWords("w​іll kіndlу"), ["wіll", "kіndlу"]);
});

test("mixedWords leaves genuine text alone", () => {
  for (const text of [
    "A plain English sentence about a password.",
    "Привет, это обычное письмо на русском языке.",
    "Καλημέρα, αυτό είναι ένα κανονικό μήνυμα.",
    // A Cyrillic word with one Latin letter typed by mistake is not a Latin word in disguise.
    "Это cтол и это oкно.",
    // Units and short symbols.
    "5 μm, 10 μg, Ωm, αx + βy",
    // A name or word typed half in the Latin keyboard layout: "м" and "н" are no twins of Latin letters.
    "Poмaн написал про MонSтром.",
    // A Latin abbreviation with a Russian ending.
    "Пришлите SMSку и два PDFа, VIPам скидка.",
    "Используйте Wi-Fi и email-адрес для входа в Gmail.",
    "",
  ])
    assert.deepEqual(mixedWords(text), [], text);
  assert.deepEqual(mixedWords(null), []);
});

test("a sender name with a mixed-alphabet word is Suspicious alone", () => {
  for (const sensitivity of ["standard", "high"]) {
    const result = analyzeMessage(mail("Сhаsе Ваnk Support", "Please see the shared item."), { sensitivity });
    const finding = result.findings.find(({ code }) => code === NAME);
    assert.equal(finding.points, 28);
    assert.match(finding.details[0], /“Сhаsе”/u);
    assert.match(finding.details[0], /Cyrillic/u);
    assert.equal(result.label, "Suspicious");
  }
});

test("two mixed-alphabet words in the text or the link text are Suspicious alone", () => {
  const inText = analyzeMessage(mail("Billing", "We wіll suspend the account. Kіndlу follow the steps below."));
  const finding = inText.findings.find(({ code }) => code === TEXT);
  assert.equal(finding.points, 25);
  assert.match(finding.details[0], /“wіll”, “Kіndlу”/u);
  assert.equal(inText.label, "Suspicious");
  const inLinks = analyzeMessage(
    mail("Billing", "See below.", [{ text: "Κeep the same ρassword", href: "https://plain-sender.example/keep" }]),
  );
  assert.ok(codes(inLinks).includes(TEXT));
});

test("one mixed word in the text is not enough, and genuine mail in another alphabet scores nothing", () => {
  const one = analyzeMessage(mail("Billing", "We wіll suspend the account."));
  assert.equal(codes(one).includes(TEXT), false);
  const russian = analyzeMessage(mail("Иван Петров", "Привет! Используйте Wi-Fi и email для входа. Это cтол."));
  assert.equal(codes(russian).includes(TEXT), false);
  assert.equal(codes(russian).includes(NAME), false);
  assert.equal(russian.score, 0);
});

test("trust does not discount the disguise, and both codes are explained", () => {
  const result = analyzeMessage(mail("Billing", "Dear customer, we wіll suspend it. Kіndlу act."), {
    allowlist: ["plain-sender.example"],
  });
  assert.equal(result.trust.discount, 0);
  for (const code of [NAME, TEXT]) {
    assert.notEqual(whyFor(code), whyFor("no-such-code"), code);
    assert.notEqual(shortName(code), "other rule", code);
  }
  assert.equal(groupOf(NAME), "sender");
  assert.equal(groupOf(TEXT), "wording");
});
