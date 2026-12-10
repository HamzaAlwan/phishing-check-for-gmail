import { toUnicode } from "punycode/punycode.es6.js";
import { describeHostname } from "./domains.js";
import { foldConfusables } from "./normalize.js";

const SERVICE_WORDS = new Set(
  (
    "secure security verify verification login signin logon account accounts support help helpdesk " +
    "update service services billing payment pay refund alert alerts notice notification team online " +
    "auth confirm delivery deliver track tracking parcel shipping mail id wallet recovery unlock " +
    "center portal docs document documents file files share sign invoice customer care official app web my " +
    // The same service words in German, French, Spanish, Portuguese, Italian and Czech, without accents.
    "konto sicherheit zahlung kunden kundenservice paket sendung zustellung rechnung " +
    "compte securite paiement colis livraison facture client " +
    "cuenta seguridad pago envio paquete entrega factura cliente " +
    "conta seguranca pagamento encomenda fatura " +
    "conto sicurezza pacco consegna fattura " +
    "ucet overeni platba zasilka balik doruceni podpora zakaznik faktura"
  ).split(" "),
);

// Brand keys that are also ordinary words: a domain built on one only counts with a claim of that brand.
const GENERIC_KEYS = new Set(
  "live mail email office meta outlook online store music cloud account secure booking chase post moneta poste rohlik schwab".split(
    " ",
  ),
);

// Ordinary words one letter from a distinctive brand key (revolt and revolute from Revolut, postel from PostNL):
// a domain spelled exactly like one of them is a typo of the brand only with a claim of that brand.
const ORDINARY_NEIGHBOURS = new Set("revolt revolute postel".split(" "));

// A label with invalid punycode ("xn--0") stays as written, the way scripts.js reads it.
function skeleton(label) {
  try {
    return foldConfusables(toUnicode(label));
  } catch {
    return foldConfusables(label);
  }
}

// Returns "substitution", "transposition", "insertion", "deletion" or null.
function typoKind(first, second) {
  if (Math.abs(first.length - second.length) > 1) return null;
  const index = Array.from(first).findIndex((character, offset) => character !== second[offset]);
  if (index === -1) return second.length === first.length + 1 ? "insertion" : null;
  const firstRest = first.slice(index);
  const secondRest = second.slice(index);
  if (first.length < second.length) return firstRest === secondRest.slice(1) ? "insertion" : null;
  if (first.length > second.length) return firstRest.slice(1) === secondRest ? "deletion" : null;
  if (firstRest.slice(1) === secondRest.slice(1)) return "substitution";
  if (firstRest[0] === secondRest[1] && firstRest[1] === secondRest[0] && firstRest.slice(2) === secondRest.slice(2)) {
    return "transposition";
  }
  return null;
}

// Letter pairs that read alike at a glance; a five-letter brand only counts as a substitution typo with one of these.
const VISUAL_PAIRS = new Set(["il", "ij", "ce", "uv", "mn", "gq"]);

function visualSwap(first, second) {
  const index = Array.from(first).findIndex((character, offset) => character !== second[offset]);
  return VISUAL_PAIRS.has([first[index], second[index]].sort().join(""));
}

function longEnough(kind, label, target) {
  if (kind !== "substitution") return target.length >= 5;
  return target.length >= 6 || (target.length === 5 && visualSwap(label, target));
}

// Country-code suffixes that are sold and used like generic ones, so a brand name there is not a regional site.
const OPEN_COUNTRY_SUFFIXES = new Set(
  "co io me tv cc ws to ly ai gg sh vc fm am la gd tk ml ga cf gq pw su nu cx".split(" "),
);

function regionalSuffix(publicSuffix) {
  const last = String(publicSuffix ?? "")
    .split(".")
    .at(-1);
  return /^[a-z]{2}$/u.test(last) && !OPEN_COUNTRY_SUFFIXES.has(publicSuffix) && !OPEN_COUNTRY_SUFFIXES.has(last);
}

function brandKeys(brand) {
  const keys = new Set();
  for (const alias of brand.aliases) {
    if (!/\s/u.test(alias)) keys.add(foldConfusables(alias));
  }
  for (const hostname of brand.domains) {
    const label = describeHostname(hostname).domainWithoutSuffix;
    if (label) keys.add(foldConfusables(label));
  }
  return keys;
}

const prepared = new WeakMap();

// Parses each brand's domains and keys once per brand list instead of once per checked domain.
// The cache is keyed by the brands array, so never mutate a brands array after it has been used.
export function prepareBrands(brands) {
  let entries = prepared.get(brands);
  if (!entries) {
    entries = brands.map((brand) => ({
      brand,
      keys: brandKeys(brand),
      targets: brand.domains.map((hostname) => {
        const target = describeHostname(hostname);
        return { label: skeleton(target.domainWithoutSuffix), suffix: target.publicSuffix };
      }),
    }));
    prepared.set(brands, entries);
  }
  return entries;
}

// "lookalike" for confusable spellings, typos and the brand name on a generic suffix; "regional" for the
// exact brand name on a country-code suffix, which is usually the brand's own national site.
function findLookalike(domain, entries, claimed) {
  const label = skeleton(domain.domainWithoutSuffix);
  // A plain label spells the brand with no confusable letters, so only the suffix differs.
  const plain = label === String(domain.domainWithoutSuffix).toLowerCase();
  let regional = null;
  for (const { brand, targets } of entries) {
    for (const target of targets) {
      if (label === target.label) {
        if (!plain) return { brand, kind: "lookalike" };
        if (target.label.length < 5) continue;
        if (GENERIC_KEYS.has(target.label)) {
          if (claimed === brand) return { brand, kind: "lookalike" };
          continue;
        }
        if (regionalSuffix(domain.publicSuffix)) regional ??= { brand, kind: "regional" };
        else return { brand, kind: "lookalike" };
        continue;
      }
      if (!/^[a-z0-9]+$/u.test(label)) continue;
      if (
        (GENERIC_KEYS.has(target.label) || GENERIC_KEYS.has(label) || ORDINARY_NEIGHBOURS.has(label)) &&
        claimed !== brand
      )
        continue;
      const kind = typoKind(label, target.label);
      if (kind !== null && longEnough(kind, label, target.label)) return { brand, kind: "lookalike" };
    }
  }
  return regional;
}

function hostTokens(domain) {
  const suffix = domain.publicSuffix ?? "";
  const host = suffix && domain.host.endsWith("." + suffix) ? domain.host.slice(0, -(suffix.length + 1)) : domain.host;
  return host
    .split(".")
    .flatMap((label) => skeleton(label).split(/[-._]|\d+/u))
    .filter(Boolean);
}

function findCombosquat(domain, entries, claimed) {
  const tokens = hostTokens(domain);
  const subdomain = "." + (domain.subdomain ?? "").toLowerCase() + ".";
  return (
    entries.find(({ brand, keys }) => {
      const index = tokens.findIndex(
        (token) => keys.has(token) && (claimed === brand || (token.length >= 5 && !GENERIC_KEYS.has(token))),
      );
      if (index === -1) return false;
      return (
        claimed === brand ||
        tokens.some((token, other) => other !== index && SERVICE_WORDS.has(token)) ||
        brand.domains.some((hostname) => subdomain.includes("." + hostname + "."))
      );
    })?.brand ?? null
  );
}

export function findImpersonation(domain, brands, { claimed = null } = {}) {
  if (!domain?.domainWithoutSuffix || domain.isIp) return null;
  if (
    brands.some(
      ({ domains, contentHosts = [] }) =>
        domains.includes(domain.organization) || contentHosts.includes(domain.organization),
    )
  )
    return null;
  const entries = prepareBrands(brands);
  const lookalike = findLookalike(domain, entries, claimed);
  if (lookalike) return lookalike;
  const combosquat = findCombosquat(domain, entries, claimed);
  return combosquat ? { brand: combosquat, kind: "combosquat" } : null;
}

export function nameClaimExempt(followingWords, senderLabel, alias = "") {
  const label = String(senderLabel ?? "")
    .toLowerCase()
    .replace(/[-\d]/gu, "");
  const words = followingWords
    .map((word) => word.toLowerCase())
    .filter((word) => word.length >= 3 && !SERVICE_WORDS.has(word));
  if (words.length < 2) return false;
  const name = words.join("");
  return label === name || label === alias.toLowerCase().replaceAll(" ", "") + name;
}

// A consumer mailbox on a brand's own free-mail service (x@outlook.com) is not that brand speaking.
export function brandOwns(brand, domain, freeMail) {
  return Boolean(brand && domain) && brand.domains.includes(domain.organization) && !freeMail?.has(domain.host);
}

// Ordinary words one letter from a distinctive brand key, for display names (goggle from google, packet from packeta,
// postal from postnl; the English ones found by running every word of a 234,000-word dictionary through the check).
const NAME_NEIGHBOURS = new Set("goggle goggles googly packet packets postal postil retransfer amazona".split(" "));

// A display-name word one typing slip from a distinctive brand key of six letters or more ("Netfllx", "Neftlix"):
// the brand it imitates, or null. Short and generic keys, and ordinary neighbouring words, are left out.
const typoKeys = new WeakMap();

export function nameTypoBrand(word, brands) {
  if (word.length < 6 || NAME_NEIGHBOURS.has(word) || ORDINARY_NEIGHBOURS.has(word)) return null;
  if (!typoKeys.has(brands)) {
    const keys = [];
    for (const brand of brands)
      for (const domain of brand.domains) {
        const key = domain.split(".")[0];
        if (key.length >= 6 && !GENERIC_KEYS.has(key)) keys.push([key, brand]);
      }
    typoKeys.set(brands, keys);
  }
  for (const [key, brand] of typoKeys.get(brands))
    if (key !== word && Math.abs(key.length - word.length) <= 1 && typoKind(word, key) !== null) return brand;
  return null;
}
