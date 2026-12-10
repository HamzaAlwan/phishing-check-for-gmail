// Brands added with domains verified on their own sites. Each look-alike is caught as that brand, genuine
// mail stays quiet, and ordinary words that share a brand's name stay unflagged.
import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { defaultCatalog } from "../src/detection/catalog.js";

const check = (name, address, text = "Hello, the details are in your account.", sensitivity = "standard") =>
  analyzeMessage({ sender: { name, address }, links: [], text, attachments: [] }, { sensitivity, allowlist: [] });
const flagged = (result) => result.label !== "Safe";
const brandOf = (result) =>
  result.findings.find(({ code }) => code === "sender-lookalike" || code === "sender-brand-mismatch")?.brand;

const added = [
  // [brand, genuine sender, look-alike sender, claimed name]
  ["Air Bank", "info@airbank.cz", "info@airbank-overeni.cz", "Air Bank"],
  ["PPL", "info@ppl.cz", "info@ppl-zasilka.com", "PPL CZ"],
  ["Wise", "noreply@wise.com", "support@wise-verify.com", "Wise Payments"],
  ["Spotify", "no-reply@spotify.com", "no-reply@spotify-billing.com", "Spotify"],
  ["Royal Mail", "no-reply@royalmail.com", "delivery@royalmail-redelivery.com", "Royal Mail"],
  ["PostNL", "noreply@postnl.nl", "info@postnl-pakket.com", "PostNL"],
  ["La Poste", "noreply@laposte.fr", "colis@laposte-livraison.com", "La Poste"],
];

for (const [brand, genuine, lookalike, name] of added) {
  test(`${brand}: a look-alike is caught as ${brand} and genuine mail stays quiet`, () => {
    assert.ok(defaultCatalog.brands.some((entry) => entry.name === brand));
    const fake = check(name, lookalike);
    assert.ok(flagged(fake), `${lookalike} scored ${fake.score}`);
    assert.equal(brandOf(fake), brand);
    for (const sensitivity of ["standard", "high"]) {
      const real = check(name, genuine, undefined, sensitivity);
      assert.equal(real.label, "Safe", `${genuine} at ${sensitivity}: ${real.findings.map(({ code }) => code)}`);
    }
  });
}

test("every verified domain of the added brands is accepted as that brand's own", () => {
  const domains = {
    "Air Bank": ["airbank.cz"],
    PPL: ["ppl.cz", "dhl.com", "dhl.de", "dhl.cz"],
    Wise: ["wise.com"],
    Spotify: ["spotify.com"],
    "Royal Mail": ["royalmail.com", "royalmailgroup.com"],
    PostNL: ["postnl.nl", "postnl.be"],
    "La Poste": ["laposte.fr", "laposte.net"],
  };
  for (const [brand, list] of Object.entries(domains)) {
    const name = added.find(([entry]) => entry === brand)[3];
    for (const domain of list) assert.equal(check(name, "info@" + domain, undefined, "high").label, "Safe", domain);
  }
});

test("DHL mail from dhl.cz, which PPL names as a partner address, is DHL's own", () => {
  assert.equal(check("DHL Express", "noreply@dhl.cz", undefined, "high").findings.length, 0);
});

test("ordinary names and sentences with the brands' words are not claims", () => {
  const ordinary = [
    ["Wise Owl Tutoring", "hello@wiseowl.example", "Be wise with your revision time. A wise choice saves money."],
    ["Penny Wise", "penny@budget.example", "Wise spending tips for the autumn."],
    ["PPL Electric", "billing@pplelectric.example", "Your bill is ready."],
    ["Mike (ppl team)", "mike@events.example", "Ppl are coming at six."],
    ["Acme Shop", "orders@acme-shop.example", "Your order has shipped with Royal Mail."],
    ["Boutique Exemple", "commandes@boutique.example", "Votre colis a été remis à La Poste."],
    ["Spotify playlist club", "club@music.example", "Here is our playlist on Spotify for the party."],
    ["Air bank holiday", "news@travel.example", "Book your air travel before the bank holiday."],
    ["Jan Postnikov", "jan@firma.example", "Meeting notes attached."],
  ];
  for (const [name, address, text] of ordinary) {
    const result = check(name, address, text);
    assert.equal(result.label, "Safe", `${name}: ${result.findings.map(({ code }) => code)}`);
  }
  // A sender name that only contains the bare word claims nothing.
  assert.equal(brandOf(check("Wise", "hello@wiseowl.example")), undefined);
  assert.equal(brandOf(check("PPL", "billing@pplelectric.example")), undefined);
});

test("the shared postal word stays generic: Czech free mail at post.cz and other post domains are quiet", () => {
  assert.equal(check("Petr", "petr@post.cz").findings.length, 0);
  assert.equal(check("Kurier", "info@post.ch").label, "Safe");
});

test("the look-alikes are caught because of the new catalog entries", () => {
  const names = new Set(added.map(([brand]) => brand));
  const before = { ...defaultCatalog, brands: defaultCatalog.brands.filter(({ name }) => !names.has(name)) };
  for (const [brand, , lookalike, name] of added) {
    const result = analyzeMessage(
      { sender: { name, address: lookalike }, links: [], text: "Hello.", attachments: [] },
      { catalog: before, sensitivity: "standard", allowlist: [] },
    );
    assert.equal(result.label, "Safe", `${brand} was already caught without its entry`);
  }
});
