import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { foldConfusables, sameShapeLatin } from "../src/detection/normalize.js";

// Look-alike spellings of brand names in the display name (ROADMAP 3.17, candidate D1), from the Nazario 2024 mbox:
// capital Cyrillic letters ("Сhаsе Ваnk"), capital I for l ("WeIIsFаrgo"), a mixed-alphabet word ("UРЅ"), a brand
// name masked by "(via Google Drive)". Folding follows the Unicode confusables data (UTS #39, confusables.txt).
const run = (name, address, text = "Please see the attached notice.", links = []) =>
  analyzeMessage({ sender: { name, address }, links, text, attachments: [] });
const claim = (result) => result.findings.find(({ code }) => code === "sender-brand-mismatch")?.brand ?? null;

test("capital Cyrillic and Greek look-alikes fold to Latin before lower-casing", () => {
  assert.equal(foldConfusables("Сhаsе Ваnk"), "chase bank");
  assert.equal(foldConfusables("ΑΡΡLE"), "apple");
  assert.equal(foldConfusables("UРЅ"), "ups");
});

test("same-shape Latin letters inside a word: I after a lower-case letter, l between capitals", () => {
  assert.equal(sameShapeLatin("WeIIsFargo"), "WellsFargo");
  assert.equal(sameShapeLatin("NETFLlX"), "NETFLIX");
  assert.equal(sameShapeLatin("PayPaI"), "PayPal");
  for (const word of ["IBM", "Isabel", "McIntosh", "iPhone", "WILLIAM", "Bill", "DELL", "Ali", "LEGO", "Ireland"])
    assert.equal(sameShapeLatin(word) === word || /^Mc/u.test(word), true, word);
});

test("look-alike brand names in the display name are brand claims", () => {
  for (const [name, brand] of [
    ["Сhаsе Ваnk MethodAccount", "Chase"],
    ["WeIIsFаrgo Bаnk Attention", "Wells Fargo"],
    ["Wеllsfаrgo Bаnk Online", "Wells Fargo"],
    ["WellsFargo Advisors.", "Wells Fargo"],
    ["NETFLlX", "Netflix"],
    ["PayPaI Service", "PayPal"],
    ["UРЅ", "UPS"],
    ["ΑΡΡLE ID", "Apple"],
  ]) {
    const result = run(name, "notice@billing-center.example");
    assert.equal(claim(result), brand, name);
  }
});

test("a brand name before (via Google Drive) is read, unless the share names that brand's own address", () => {
  const drive = "drive-shares-dm-noreply@google.com";
  const fake = run(
    "Wells Fargo Bank Review... (via Google Drive)",
    drive,
    "Wells Fargo Bank Review (taicon@accesstask.example) shared an item. Your Online Account ID Closed.pdf",
  );
  assert.equal(claim(fake), "Wells Fargo");
  const genuine = run(
    "Spotify Finance (via Google Drive)",
    drive,
    "Spotify Finance (finance@spotify.com) shared an item. Q3 royalties.xlsx",
  );
  assert.equal(claim(genuine), null);
  assert.equal(genuine.label, "Safe");
  // Not a genuine relay: the address in the text proves nothing.
  const spoof = run(
    "Wells Fargo Alerts (via Google Drive)",
    "alerts@wf-secure.example",
    "Wells Fargo Alerts (alerts@wellsfargo.com) shared an item.",
  );
  assert.equal(claim(spoof), "Wells Fargo");
  // A plain person's share stays quiet.
  const person = run("Jana Novak (via Google Drive)", drive, "Jana Novak (jana@fabrikam.example) shared an item.");
  assert.equal(claim(person), null);
  assert.equal(person.label, "Safe");
});

test("ordinary names and words with look-alike shapes or other alphabets claim nothing", () => {
  for (const name of [
    "Вера Петрова",
    "ВЕРА ПЕТРОВА",
    "Ευάγγελος Παπαδόπουλος",
    "ΚΑΤΕΡΙΝΑ",
    "Bill Ellis",
    "WILLIAM McIntosh",
    "Isabel Allende",
    "Ups and Downs Club",
    "UPS Store Brno",
    "Wise Owl Tutoring",
    "Zoom Lens Rental",
    "Chase Morgan",
    "Moneta Partners",
    "Pineapple Valley Dental",
    "Prime Movers Ltd",
  ]) {
    assert.equal(claim(run(name, "someone@fabrikam.example")), null, name);
  }
  for (const name of [
    "Office Team (via Google Drive)",
    "Alexandra (via Google Drive)",
    "Сергей Иванов (via Google Drive)",
  ])
    assert.equal(claim(run(name, "drive-shares-dm-noreply@google.com", name + " shared an item.")), null, name);
});

// Display names one typing slip from a distinctive brand name of six letters or more, from the Nazario 2024 Spanish
// Netflix lures ("Netfllx", "Neftlix", "Nettlix", "NeftIlx").
test("a display name one slip from a distinctive brand name claims that brand", () => {
  for (const [name, brand] of [
    ["Netfllx", "Netflix"],
    ["Neftlix", "Netflix"],
    ["Nettlix", "Netflix"],
    ["Sales_NetfIlx", "Netflix"],
    ["Dropbx Team", "Dropbox"],
    ["Coinbsae Support", "Coinbase"],
  ]) {
    assert.equal(claim(run(name, "info@halliganandco.example")), brand, name);
  }
});

test("ordinary words one letter from a brand name claim nothing", () => {
  for (const name of [
    "Postal Service",
    "Swiss Postal Museum",
    "Goggle Shop",
    "Googly Eyes Toys",
    "Packet Express",
    "Amazona Parrot Club",
    "Revolt Records",
    "Retransfer Desk",
    "Netflixer Fan Club",
  ]) {
    assert.equal(claim(run(name, "someone@fabrikam.example")), null, name);
  }
});
