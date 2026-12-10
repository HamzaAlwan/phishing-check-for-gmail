// 2.12, second part: four brands whose domain name is an ordinary word or one letter from one (Moneta, Revolut,
// Poste Italiane, Rohlík). A look-alike that claims the brand is caught; the ordinary words and their own
// domains stay quiet without a claim.
import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { defaultCatalog } from "../src/detection/catalog.js";

const check = (
  name,
  address,
  text = "Hello, the details are in your account.",
  sensitivity = "standard",
  catalog = defaultCatalog,
) =>
  analyzeMessage(
    { sender: { name, address }, links: [], text, attachments: [] },
    { sensitivity, allowlist: [], catalog },
  );
const brandOf = (result) =>
  result.findings.find(({ code }) => code === "sender-lookalike" || code === "sender-brand-mismatch")?.brand;

const added = [
  // [brand, claimed name, genuine senders, look-alike senders]
  ["Moneta", "MONETA Money Bank", ["info@moneta.cz"], ["info@moneta-overeni.com", "info@monetta.cz"]],
  ["Revolut", "Revolut", ["no-reply@revolut.com"], ["no-reply@revolut-verify.com", "no-reply@revoluut.com"]],
  [
    "Poste Italiane",
    "Poste Italiane",
    ["info@poste.it", "noreply@posteitaliane.it"],
    ["info@poste-sicurezza.com", "info@posteitaliane-conto.com"],
  ],
  ["Rohlík", "Rohlik.cz", ["info@rohlik.cz", "info@rohlikgroup.com"], ["info@rohlik-ucet.com", "info@rohlikk.cz"]],
];

for (const [brand, name, genuine, lookalikes] of added) {
  test(`${brand}: look-alikes that claim the brand are caught and genuine mail stays quiet`, () => {
    assert.ok(
      defaultCatalog.brands.some((entry) => entry.name === brand),
      "in the catalog",
    );
    for (const address of lookalikes) {
      const fake = check(name, address);
      assert.notEqual(fake.label, "Safe", `${address} scored ${fake.score}`);
      assert.equal(brandOf(fake), brand, address);
    }
    for (const address of genuine) {
      for (const sensitivity of ["standard", "high"]) {
        const real = check(name, address, undefined, sensitivity);
        assert.equal(real.label, "Safe", `${address} at ${sensitivity}: ${real.findings.map(({ code }) => code)}`);
      }
    }
  });
}

test("the look-alikes are caught because of the new catalog entries", () => {
  const names = new Set(added.map(([brand]) => brand));
  const before = { ...defaultCatalog, brands: defaultCatalog.brands.filter(({ name }) => !names.has(name)) };
  for (const [brand, name, , lookalikes] of added) {
    for (const address of lookalikes) {
      assert.equal(
        check(name, address, "Hello.", "standard", before).label,
        "Safe",
        `${brand} ${address} was already caught`,
      );
    }
  }
});

test("ordinary words one letter from the brands, and the words themselves, are quiet without a claim", () => {
  const ordinary = [
    ["Revolt Fitness", "hello@revolt.com", "Your class starts at six."],
    ["Revolute Robotics", "team@revolute.com", "Our revolute joint catalogue is out."],
    ["Monet Gallery", "news@monet.cz", "A new Monet exhibition opens in May."],
    ["Monety a mince", "obchod@monety.cz", "Nové sběratelské monety jsou skladem."],
    ["Moneta d'oro", "info@moneta.it", "Una moneta rara per la tua collezione."],
    ["Numizmatyka", "sklep@moneta-kolekcja.pl", "Nowa moneta w ofercie."],
    ["Postel a spánek", "info@postel.cz", "Nová postel se slevou."],
    ["Poster Shop", "orders@poster.com", "Your poster has shipped."],
    ["Bureau de poste", "contact@poste-restante.example", "Votre poste de travail est prêt."],
    ["Pekárna U Rohlíku", "info@rohliky.cz", "Čerstvé rohlíky každé ráno."],
    ["Pekařství", "objednavky@rohlik-pekarna.example", "Váš rohlík a chléb jsou připraveny k vyzvednutí."],
    ["Anna", "anna@firma.example", "Platila jsem přes Revolut, pošlu ti to. Nákup z Rohlíku dorazí v pět."],
  ];
  for (const [name, address, text] of ordinary) {
    for (const sensitivity of ["standard", "high"]) {
      const result = check(name, address, text, sensitivity);
      assert.equal(result.label, "Safe", `${name} at ${sensitivity}: ${result.findings.map(({ code }) => code)}`);
      assert.equal(brandOf(result), undefined, name);
    }
  }
});

test("a bare ordinary word in the sender name claims nothing", () => {
  assert.equal(brandOf(check("Moneta", "info@moneta.it")), undefined);
  assert.equal(brandOf(check("Rohlík", "info@rohliky.cz")), undefined);
  assert.equal(brandOf(check("Poste", "contact@poste-restante.example")), undefined);
});
