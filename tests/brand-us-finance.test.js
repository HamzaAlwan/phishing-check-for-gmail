// ROADMAP 3.17 candidate D3: brands that the Nazario 2024 phishing names repeatedly and whose own security pages name
// their mail domain (checked 2026-11-25): M&T Bank (mtb.com), Charles Schwab (schwab.com; tdameritrade.com, whose
// clients moved to Schwab) and Trust Wallet (trustwallet.com). "Schwab" is also a surname, so only "Charles Schwab"
// claims the brand and the key is generic. Probes: ordinary names and organisations one letter from each label.
import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { defaultCatalog } from "../src/detection/catalog.js";

const check = (name, address, text = "Please review your account details.", sensitivity = "standard", catalog) =>
  analyzeMessage(
    { sender: { name, address }, links: [], text, attachments: [] },
    { sensitivity, allowlist: [], ...(catalog && { catalog }) },
  );
const brandOf = (result) =>
  result.findings.find(({ code }) => code === "sender-lookalike" || code === "sender-brand-mismatch")?.brand;
const codes = (result) => result.findings.map(({ code }) => code).join(", ");
const LURE = "Your account has been placed on hold. Sign in to verify your details.";

const GENUINE = [
  ["M&T Bank", "alerts@mtb.com"],
  ["M&T Bank Alerts", "noreply@onlinebanking.mtb.com"],
  ["Charles Schwab", "john.doe@schwab.com"],
  ["Charles Schwab & Co.", "alerts@client.schwab.com"],
  ["Charles Schwab", "service@tdameritrade.com"],
  ["Trust Wallet", "support@trustwallet.com"],
];
const LOOKALIKES = [
  ["Trust WaIIet", "support@trustwalet.com", "Trust Wallet"],
  ["Trust Wallet", "support@trustwallet-help.com", "Trust Wallet"],
  ["Charles Schwab Alerts.", "7bvrt@pacificfirst.example", "Charles Schwab"],
  ["C​h​a​r​l​es S‍chwa​b & Co.", "mail@news-freak.example", "Charles Schwab"],
  ["eAlert M&T Bank", "adminop@stoporgo.example", "M&T Bank"],
  ["Charles Schwab", "alerts@schwab-secure.com", "Charles Schwab"],
];

test("M&T, Schwab and Trust Wallet: their own domains send without a finding, at Standard and High", () => {
  for (const [name, address] of GENUINE)
    for (const sensitivity of ["standard", "high"]) {
      const result = check(name, address, undefined, sensitivity);
      assert.equal(result.label, "Safe", `${address} at ${sensitivity}: ${codes(result)}`);
      assert.equal(brandOf(result), undefined, address);
    }
});

test("look-alikes and unrelated senders claiming them are caught and named", () => {
  for (const [name, address, brand] of LOOKALIKES) {
    const result = check(name, address, LURE);
    assert.equal(brandOf(result), brand, `${address}: ${codes(result)}`);
    assert.notEqual(check(name, address, LURE, "high").label, "Safe", address);
  }
});

test("the look-alikes are caught because of the new catalog entries", () => {
  const names = new Set(["M&T Bank", "Charles Schwab", "Trust Wallet"]);
  const before = { ...defaultCatalog, brands: defaultCatalog.brands.filter(({ name }) => !names.has(name)) };
  for (const [name, address] of LOOKALIKES)
    assert.equal(brandOf(check(name, address, LURE, "standard", before)), undefined, `${address} was already caught`);
});

test("probes: surnames, ordinary words and organisations one letter from the new labels stay quiet", () => {
  for (const [name, address, text] of [
    ["Klaus Schwab", "office@weforum.org", "Thank you for joining the annual meeting."],
    ["Anna Schwab", "anna@schwab-family.de", "Hallo, anbei die Fotos vom Wochenende."],
    ["Schwab Charitable", "info@schwabcharitable.org", "Your grant recommendation was received."],
    ["Schwabe Verlag", "info@schwabe.ch", "Neuerscheinungen im Herbst."],
    ["MTV News", "news@mtv.com", "This week's top stories."],
    ["MTA", "alerts@mta.info", "Service change on the 7 line this weekend."],
    ["M&T Catering", "orders@mt-catering.example", "Your catering order is confirmed."],
    ["MTB Trails Club", "club@mtb-trails.example", "Ride report from Saturday."],
    ["Trust Bank", "info@trustbank.example", "Your statement is ready."],
    ["Wallet Watch", "news@walletwatch.example", "Ten ways to save on groceries."],
    ["Pat", "pat@gmail.com", "I keep my coins in Trust Wallet and pay with M&T Bank. Schwab is my broker."],
  ]) {
    const result = check(name, address, text);
    assert.equal(result.label, "Safe", `${name} <${address}>: ${codes(result)}`);
    assert.equal(brandOf(result), undefined, `${name} <${address}>`);
    assert.equal(check(name, address, text, "high").label, "Safe", `${name} at High`);
  }
});
