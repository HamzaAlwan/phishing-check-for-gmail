import { senderDomain } from "./domains.js";
import { cleanText, foldConfusables, sameShapeLatin } from "./normalize.js";
import { brandOwns, findImpersonation, nameClaimExempt, nameTypoBrand } from "./brands.js";
import { relayPlatform } from "./relays.js";

// "Chase Bank Notice (via Google Drive)": the part before "(via ...)" is the name the sharer chose; the part after names
// the service that delivered it. The chosen name is read first, so the service's own name cannot mask it.
const VIA_SUFFIX = /\(via [^()]{1,60}\)\s{0,20}$/iu;

function claimedBrand(name, brands, label, refuseExemption) {
  const value = String(name ?? "");
  const chosen = value.replace(VIA_SUFFIX, "").trimEnd();
  const candidates = chosen === value ? [value] : [chosen, value];
  for (const candidate of candidates) {
    for (const form of new Set([candidate, sameShapeLatin(candidate)])) {
      const brand = brandInWords(foldConfusables(form).match(/[\p{L}\p{N}]+/gu) ?? [], brands, label, refuseExemption);
      if (brand) return brand;
    }
    const disguised = mixedScriptKey(candidate, brands);
    if (disguised) return disguised;
    // A display name is a few words; a longer one is cut, as nameAddressFinding cuts it.
    const words = (foldConfusables(sameShapeLatin(candidate)).match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, MAX_NAME_TOKENS);
    for (const word of new Set(words)) {
      const typo = nameTypoBrand(word, brands);
      if (typo) return typo;
    }
  }
  return undefined;
}

// A word that mixes Latin with Cyrillic or Greek letters ("UРЅ", "MеtaMаsk") is typed that way only to look like
// something else. When it folds to a brand's domain name ("ups" for ups.com), it claims that brand even where the
// plain word is too ordinary to be an alias.
const domainNames = new WeakMap();

function brandByDomainName(brands) {
  if (!domainNames.has(brands)) {
    const names = new Map();
    for (const brand of brands)
      for (const domain of brand.domains) {
        const name = domain.split(".")[0];
        // "com.be" (Amazon's) is a whole domain whose first label is no name.
        if (name.length >= 3 && name !== "com" && !names.has(name)) names.set(name, brand);
      }
    domainNames.set(brands, names);
  }
  return domainNames.get(brands);
}

function mixedScriptKey(name, brands) {
  const names = brandByDomainName(brands);
  for (const word of (cleanText(name).match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, MAX_NAME_TOKENS)) {
    if (!/\p{Script=Latin}/u.test(word) || !/[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(word)) continue;
    const brand = names.get(foldConfusables(sameShapeLatin(word)));
    if (brand) return brand;
  }
  return undefined;
}

function brandInWords(words, brands, label, refuseExemption) {
  for (const brand of brands) {
    for (const alias of brand.aliases) {
      const parts = alias.split(" ");
      for (let start = 0; start + parts.length <= words.length; start++) {
        if (
          parts.every((part, offset) => words[start + offset] === part) &&
          (!nameClaimExempt(words.slice(start + parts.length), label, alias) || refuseExemption(brand))
        ) {
          return brand;
        }
      }
    }
  }
  return undefined;
}

const NAME_SEPARATORS = /[\s<>()[\]{}"'“”‘’,;|]+/u;
const VIA = /(?<![\p{L}\p{N}])via(?![\p{L}\p{N}])/iu;
const MAX_NAME_TOKENS = 40;

// A display name that shows a whole address of another organisation ("ceo@company.example <x@elsewhere.example>").
// Mailing lists and help-desk tools write the author's address with "via", so that form stays weak.
export function nameAddressFinding(name, domain) {
  if (!domain || domain.isIp) return [];
  const tokens = cleanText(String(name ?? ""))
    .toLowerCase()
    .split(NAME_SEPARATORS)
    .slice(0, MAX_NAME_TOKENS);
  for (const token of tokens) {
    if (!token.includes("@")) continue;
    const shown = token.replace(/^mailto:/u, "").replace(/[.:]+$/u, "");
    const claimed = senderDomain(shown);
    if (!claimed || claimed.isIp || claimed.organization === domain.organization) continue;
    const relayed = VIA.test(name);
    return [
      {
        code: "sender-name-address",
        points: relayed ? 8 : 25,
        details: [
          `The sender name shows the address ${shown}, but the message comes from ${domain.host}` +
            (relayed ? ", with “via” as mailing lists and help-desk tools write it." : "."),
        ],
      },
    ];
  }
  return [];
}

// The first address in the opening of a relayed message: a share notice names the sharer there ("Name (x@y) shared").
function sharerAddress(text) {
  return /[^\s()<>@,;:"]{1,64}@[\p{L}\p{N}.-]{1,253}/u.exec(String(text ?? "").slice(0, 300))?.[0] ?? null;
}

export function checkSender(sender, catalog, { refuseExemption = () => false, text } = {}) {
  const findings = [];
  const domain = senderDomain(sender?.address);
  const brand = claimedBrand(sender?.name, catalog.brands, domain?.domainWithoutSuffix, refuseExemption);
  // A name relayed by a genuine service ("Spotify Finance (via Google Drive)") whose notice names a sharer address of
  // that brand is the brand's. Only for genuine relay senders: they write the sharer's address themselves.
  const relayed = brand && VIA_SUFFIX.test(String(sender?.name ?? "")) && relayPlatform(sender?.address);
  const sharer = relayed ? senderDomain(sharerAddress(text)) : null;
  const sharedByBrand = Boolean(sharer) && brandOwns(brand, sharer, catalog.freeMail);
  const impersonation = domain && findImpersonation(domain, catalog.brands, { claimed: brand ?? null });
  const regional = impersonation?.kind === "regional";
  if (
    domain &&
    brand &&
    !sharedByBrand &&
    !brandOwns(brand, domain, catalog.freeMail) &&
    !(regional && impersonation.brand === brand)
  ) {
    findings.push({
      code: "sender-brand-mismatch",
      points: 24,
      details: [`The sender name claims ${brand.name}, but the sender address uses ${domain.host}.`],
      brand: brand.name,
    });
  }
  if (domain && brand && catalog.freeMail.has(domain.organization) && !brandOwns(brand, domain, catalog.freeMail)) {
    findings.push({
      code: "sender-free-mail",
      points: 12,
      details: [`The sender claims ${brand.name} using a free email provider (${domain.host}).`],
      brand: brand.name,
    });
  }
  if (regional) {
    findings.push({
      code: "sender-brand-regional",
      points: 8,
      details: [
        `The sender domain ${domain.host} uses the name ${impersonation.brand.name} on a country domain that isn’t on the list of known ${impersonation.brand.name} domains.`,
      ],
      brand: impersonation.brand.name,
    });
  } else if (impersonation) {
    const name = impersonation.brand.name;
    findings.push({
      code: "sender-lookalike",
      points: 28,
      details: [
        impersonation.kind === "combosquat"
          ? `The sender domain ${domain.host} uses the name ${name} but isn’t one of ${name}’s domains.`
          : `The sender domain ${domain.host} resembles a known ${name} domain.`,
      ],
      brand: name,
    });
  }
  // Brands this sender speaks for: owned domains and the brand's own country domains.
  const owners = domain ? catalog.brands.filter((candidate) => brandOwns(candidate, domain, catalog.freeMail)) : [];
  if (regional) owners.push(impersonation.brand);
  return { domain, brand, findings, owners };
}
