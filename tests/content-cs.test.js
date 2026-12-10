import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { checkContent } from "../src/detection/content.js";

const codes = (text) => checkContent(text, null, null, []).findings.map((finding) => finding.code);
const flagged = (text) => codes(text).includes("content-sensitive-request");
const sample = (text) => ({
  sender: { name: "Česká spořitelna", address: "info@csas-overeni.cz" },
  text,
  links: [{ text: "Přihlásit se", href: "https://csas-overeni.cz/login" }],
});
const phish = "Váš účet byl zablokován. Prosím, potvrďte své přihlašovací údaje do 24 hodin, jinak bude účet zrušen.";
const findingCodes = (text) => analyzeMessage(sample(text)).findings.map((f) => f.code);

test("Czech phishing sample scores urgency and a credentials request", () => {
  const result = analyzeMessage(sample(phish));
  const c = result.findings.map((f) => f.code);
  console.log("czech sample score:", result.score, c.join());
  assert.ok(c.includes("content-urgency"), c.join());
  assert.ok(c.includes("content-sensitive-request"), c.join());
  assert.ok(checkContent(phish, null, null, []).requests.includes("credentials"));
});

test("unaccented Czech variant is detected too", () => {
  const c = findingCodes("Vas ucet byl zablokovan. Prosim, potvrdte sve prihlasovaci udaje do 24 hodin.");
  assert.ok(c.includes("content-urgency"), c.join());
  assert.ok(c.includes("content-sensitive-request"), c.join());
});

test("Czech requests, bank change and greetings", () => {
  assert.ok(flagged("Prosím, zadejte své heslo."));
  assert.ok(flagged("Musíte uhradit platbu ještě dnes."));
  assert.ok(flagged("Kupte dárkové karty a pošlete nám kódy."));
  assert.ok(flagged("Prosím, sdělte své rodné číslo."));
  assert.equal(
    checkContent("Prosím, aktualizujte nové číslo účtu.", null, null, []).findings.find(
      (f) => f.code === "content-sensitive-request",
    )?.points,
    30,
  );
  for (const t of ["Vážený zákazníku,", "Vážená zákaznice,", "Vážený kliente,"])
    assert.deepEqual(codes(t), ["content-greeting"], t);
});

test("Czech false-positive guards", () => {
  for (const t of [
    "Dnes jsme spustili novou funkci.",
    "Nikdy vás nebudeme žádat o heslo.",
    "Nikdy nesdělujte své heslo.",
    "Nežádáme vás, abyste potvrdili heslo.",
    "V příloze zasíláme fakturu.",
  ])
    assert.deepEqual(codes(t), [], t);
  assert.ok(!flagged("V příloze zasíláme fakturu."));
});
