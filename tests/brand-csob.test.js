// 2.12, third part: ČSOB. Domains from ČSOB's own "trusted domains" list (csob.cz/bezpecnost) and group page
// (csob.cz/skupina-csob), plus ČSOB Slovakia (csob.sk), whose insurer also writes from csob.sk. "csob" is four letters,
// so the typo rule leaves it alone and only a claim of ČSOB makes a domain built on it count; the longer group labels
// are distinctive. The probes are Czech and Slovak words and real organisations one letter from, or built from the
// parts of, each new domain label.
import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { defaultCatalog } from "../src/detection/catalog.js";

const check = (
  name,
  address,
  text = "Dobrý den, podrobnosti najdete ve svém účtu.",
  sensitivity = "standard",
  catalog = defaultCatalog,
  links = [],
) =>
  analyzeMessage({ sender: { name, address }, links, text, attachments: [] }, { sensitivity, allowlist: [], catalog });
const brandOf = (result) =>
  result.findings.find(({ code }) => code === "sender-lookalike" || code === "sender-brand-mismatch")?.brand;
const codes = (result) => result.findings.map(({ code }) => code).join(", ");

const GENUINE = [
  ["ČSOB", "info@csob.cz"],
  ["ČSOB Servis", "noreply@servis.csob.cz"],
  ["ČSOB Leasing", "info@csobleasing.cz"],
  ["ČSOB Stavební spořitelna", "info@csobstavebni.cz"],
  ["ČSOB Hypoteční banka", "info@csobhypotecni.cz"],
  ["ČSOB Pojišťovna", "info@csobpoj.cz"],
  ["ČSOB Penzijní společnost", "info@csob-penze.cz"],
  ["ČSOB Advisory", "info@advisory.csob.cz"],
  ["ČSOB", "info@csob.sk"],
  ["ČSOB Poisťovňa", "infolinka@csob.sk"],
];
const LOOKALIKES = [
  ["ČSOB", "bezpecnost@csob-overeni.com"],
  ["ČSOB", "info@csobb.cz"],
  ["ČSOB Leasing", "info@csob1easing.com"],
  ["ČSOB Stavební spořitelna", "info@csobstavebnl.cz"],
  ["ČSOB Pojišťovna", "info@csobpoj-platba.com"],
];
const LURE = "Váš účet byl zablokován. Přihlaste se a ověřte své údaje.";

test("ČSOB: every listed group domain sends as ČSOB without a finding, at Standard and High", () => {
  assert.ok(defaultCatalog.brands.some(({ name }) => name === "ČSOB"));
  for (const [name, address] of GENUINE) {
    for (const sensitivity of ["standard", "high"]) {
      const result = check(name, address, undefined, sensitivity);
      assert.equal(result.label, "Safe", `${address} at ${sensitivity}: ${codes(result)}`);
      assert.equal(brandOf(result), undefined, address);
    }
  }
});

test("ČSOB: look-alikes that claim ČSOB are caught and named", () => {
  for (const [name, address] of LOOKALIKES) {
    const result = check(name, address, LURE);
    assert.notEqual(result.label, "Safe", `${address} scored ${result.score}`);
    assert.equal(brandOf(result), "ČSOB", address);
  }
  // A group label with a service word is caught without any claim.
  const unclaimed = check("Klientský servis", "servis@csobstavebni-login.com", "Přihlaste se ke svému účtu.");
  assert.notEqual(unclaimed.label, "Safe");
  assert.equal(brandOf(unclaimed), "ČSOB");
});

test("ČSOB: the look-alikes are caught because of the new catalog entry", () => {
  const before = { ...defaultCatalog, brands: defaultCatalog.brands.filter(({ name }) => name !== "ČSOB") };
  for (const [name, address] of LOOKALIKES) {
    assert.equal(brandOf(check(name, address, LURE, "standard", before)), undefined, `${address} was already caught`);
  }
});

test("ČSOB probes: Czech and Slovak words and organisations one letter from or built like the new labels stay quiet", () => {
  const ordinary = [
    // One letter from "csob": the Czech Union for Nature Conservation, "persons", "reindeer", Slovak "person".
    ["ČSOP", "info@csop.cz", "Pozvánka na sobotní brigádu ČSOP."],
    ["Seznam osob", "info@osob.cz", "Seznam osob přihlášených na akci."],
    ["Sob", "info@sob.cz", "Vánoční sob v nabídce."],
    ["Osoba", "info@osoba.sk", "Údaje o osobe boli aktualizované."],
    // The ordinary words inside the group labels.
    ["Penze.cz", "info@penze.cz", "Srovnání penzijních fondů za listopad."],
    ["Stavební materiály", "info@stavebni.cz", "Nabídka stavebních materiálů."],
    ["Hypoteční poradna", "info@hypotecni.cz", "Srovnání hypoték za listopad."],
    ["Leasing", "info@leasing.cz", "Nabídka operativního leasingu."],
    ["Pojištění", "info@pojisteni.cz", "Srovnání pojištění auta."],
    // The same group label on Slovakia's suffix is a regional note at most.
    ["ČSOB Leasing", "info@csobleasing.sk", "Posielame vám splátkový kalendár k vašej leasingovej zmluve."],
  ];
  for (const [name, address, text] of ordinary) {
    for (const sensitivity of ["standard", "high"]) {
      const result = check(name, address, text, sensitivity);
      assert.equal(result.label, "Safe", `${address} at ${sensitivity}: ${codes(result)}`);
      assert.equal(brandOf(result), undefined, address);
    }
  }
});

test("ČSOB named in ordinary mail claims nothing", () => {
  const mentions = [
    ["Petr Novák", "petr.novak@gmail.com", "Ahoj, hypotéku mám u ČSOB, doporučuju se jim ozvat.", []],
    [
      "Realitní kancelář",
      "info@reality-example.cz",
      "Financování zajistí partnerská ČSOB, více na našem webu.",
      [{ text: "Nabídka", href: "https://reality-example.cz/nabidka" }],
    ],
    ["Skip Pay", "info@skippay.cz", "Skip Pay, člen skupiny ČSOB. Vaše splátka je připravena.", []],
  ];
  for (const [name, address, text, links] of mentions) {
    for (const sensitivity of ["standard", "high"]) {
      const result = check(name, address, text, sensitivity, defaultCatalog, links);
      assert.equal(result.label, "Safe", `${address} at ${sensitivity}: ${codes(result)}`);
    }
  }
});
