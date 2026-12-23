import { defaultCatalog } from "./catalog.js";
import { checkSender, nameAddressFinding } from "./sender.js";
import {
  actionLinksAway,
  checkLinks,
  linkPoints,
  offDomainSignIns,
  signInDestinations,
  unrelatedDestinations,
  weakLinkPoints,
} from "./links.js";
import { COMBINATION_CAP, combineFindings } from "./combinations.js";
import { LABELS, STATUS, isWarning, riskLabel } from "../settings.js";
import { checkContent } from "./content.js";
import { checkAttachments } from "./attachments.js";
import { evaluateTrust, trustedEntry } from "./trust.js";
import { checkImportedHeaders, gmailReported } from "./headers.js";
import { normalizeTrustedEntry } from "./trust.js";
import { describeHostname, senderDomain } from "./domains.js";
import { cleanText, foldConfusables, sameShapeLatin } from "./normalize.js";
import { brandOwns, findImpersonation } from "./brands.js";
import { checkThreadLookalike } from "./thread.js";
import { borrowedScripts, mixedScript, mixedScriptDetail, mixedWords } from "./scripts.js";
import { relayPlatform } from "./relays.js";
import { checkGmailAlert } from "./gmail-alert.js";
import { isFreeMail, newSenderName, unvouchedSender } from "./unvouched.js";

const MIN_OWN_LABEL = 4;

// Domains the user trusts or uses, minus free mail and catalog brands, as pseudo-brands for look-alike checks.
function knownDomainBrands(catalog, allowlist, ownAddress) {
  const organizations = new Set();
  for (const entry of allowlist ?? []) {
    const normalized = normalizeTrustedEntry(entry);
    if (normalized) organizations.add(describeHostname(normalized.slice(normalized.lastIndexOf("@") + 1)).organization);
  }
  const own = senderDomain(ownAddress);
  if (own && !own.isIp) organizations.add(own.organization);
  const brands = [];
  for (const organization of organizations) {
    const label = describeHostname(organization).domainWithoutSuffix;
    if (
      !label ||
      label.length < MIN_OWN_LABEL ||
      catalog.freeMail?.has(organization) ||
      catalog.brands.some(({ domains }) => domains.includes(organization))
    )
      continue;
    brands.push({ name: organization, aliases: [label], domains: [organization] });
  }
  return brands;
}

function checkKnownDomains(domain, catalog, allowlist, ownAddress) {
  if (!domain) return [];
  const known = knownDomainBrands(catalog, allowlist, ownAddress);
  if (known.some(({ domains }) => domains.includes(domain.organization))) return [];
  for (const brand of known) {
    if (findImpersonation(domain, [brand], { claimed: brand })) {
      return [
        {
          code: "sender-lookalike",
          points: 28,
          details: [`The sender domain ${domain.host} resembles ${brand.name}, a domain you trust or use.`],
          resembles: "own-or-trusted-domain",
        },
      ];
    }
  }
  return [];
}

function pointsIn(findings, cap) {
  return Math.min(
    cap,
    findings.reduce((total, finding) => total + finding.points, 0),
  );
}

// Coverage sentences the UI also matches: a low result without the sender address is shown as not fully checked,
// and these are the notes shown beside the label (`src/ui/guidance.js`).
export const SENDER_UNAVAILABLE = "Sender address unavailable.";
export const LINKS_UNAVAILABLE = "Message links unavailable.";
export const IMAGE_NOTE = "This message is mostly images; text inside images isn’t checked.";
export const HIDDEN_TEXT_NOTE = "Some of this message’s text is hidden by its styling.";

// A word of the sender name that is the own name `written` (lower case): spelled the same, or spelled with look-alike
// letters that fold to it. A word that is already its own folded form ("modem", "tom") is an ordinary word that only
// shares a skeleton with the own name ("modern", "torn"), not a look-alike spelling of it.
function writesOwn(word, written) {
  const lower = word.toLowerCase();
  if (lower === written) return true;
  const folded = foldConfusables(word);
  return (folded !== lower && folded === foldConfusables(written)) || writesOwnBySingles(word, written);
}

// For the own label only: single look-alike characters (0 and o, 1 and l) folded on both sides, so a label with a digit
// ("acme1" against "Acmel") matches. A capital I reads as l only after a lower-case letter (`sameShapeLatin`), or
// straight after the word's leading capital when a lower-case letter follows ("BIue", "GIobex", "AIIianz"), so "BeII"
// matches "bell" but an all-caps word ("BAIL", "FILE") is not "ball" or "flle". No multi-letter folds ("rn", "vv");
// the word must still differ from the label by more than case.
const SINGLE_LOOKALIKES = new Map([
  ["0", "o"],
  ["1", "l"],
]);
const foldSingles = (text) =>
  Array.from(text, (character) => SINGLE_LOOKALIKES.get(character) ?? character)
    .join("")
    .toLowerCase();

const LEADING_CAPITAL_I = /(?<=^\p{Lu}I{0,2})I(?=I{0,2}\p{Ll})/gu;

function writesOwnBySingles(word, written) {
  const read = sameShapeLatin(word.replace(LEADING_CAPITAL_I, "l"));
  return word.toLowerCase() !== written && foldSingles(read) === foldSingles(written);
}

// An outside sender whose display name carries the user's own address or organisation name.
function checkOwnIdentity(sender, domain, ownAddress, catalog) {
  const own = senderDomain(ownAddress);
  if (!domain || !own || domain.organization === own.organization) return [];
  // Read through cleanText, so a full-width "@" or a zero-width character inside the address still shows it.
  const name = cleanText(String(sender?.name ?? ""));
  const ownText = String(ownAddress).toLowerCase();
  // The own address written plainly, or an address-like part of the name that writes it with look-alike letters. An
  // apostrophe may sit inside the local part (o'brien@…), never at its ends, so quotes around an address stay out.
  const shownAddress =
    name.toLowerCase().includes(ownText) ||
    (name.match(/[^\s<>()[\]"',;]+(?:'[^\s<>()[\]"',;]+)*@[^\s<>()[\]"',;]+/gu) ?? []).some((part) => {
      const folded = foldConfusables(part);
      return folded !== part.toLowerCase() && folded.includes(foldConfusables(ownText));
    });
  if (shownAddress) {
    return [
      {
        code: "sender-own-address",
        points: 25,
        details: ["The sender name shows your own address, but the message comes from " + domain.host + "."],
      },
    ];
  }
  if (own.isIp || catalog.freeMail?.has(own.organization)) return [];
  const label = String(own.domainWithoutSuffix ?? "").toLowerCase();
  if (label.replace(/[-.]/gu, "").length < MIN_OWN_LABEL) return [];
  const parts = label.split(/[-.]/u).filter(Boolean);
  const words = name.match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
  const joined = parts.join("");
  const found = words.some(
    (word, start) =>
      writesOwn(word, joined) ||
      (parts.length > 1 &&
        parts.every((part, offset) => words[start + offset] !== undefined && writesOwn(words[start + offset], part))),
  );
  return found
    ? [
        {
          code: "sender-own-organization",
          points: 15,
          details: [
            "The sender name uses your organisation’s name (" +
              own.organization +
              "), but the message comes from " +
              domain.host +
              ".",
          ],
        },
      ]
    : [];
}

// A notice from a mail system sends the reader to one place, two or three at most; a newsletter that mentions passwords
// links to many sites (the one 2002 newsletter the rule would otherwise flag links to 26).
const MAX_NOTICE_SITES = 3;

// A mailbox notice the reader's own mail system did not send: the sender is outside the reader's organisation and is no
// catalog brand's or hosted sign-in service's own domain, and its links lead to one to three sites that are neither
// the sender's, the reader's nor a brand's. Returns { from, to, namesReader } or null.
function foreignMailboxNotice({ text, links }, domain, owners, ownAddress, catalog) {
  const own = senderDomain(ownAddress);
  if (!domain || !own || domain.organization === own.organization || owners.length > 0) return null;
  if (catalog.identityProviders?.has(domain.organization)) return null;
  const unrelated = unrelatedDestinations(links ?? [], catalog, [domain.organization, own.organization]);
  if (!unrelated.length || new Set(unrelated.map(({ organization }) => organization)).size > MAX_NOTICE_SITES)
    return null;
  const namesReader = foldConfusables(String(text ?? "")).includes(foldConfusables(String(ownAddress)));
  return { from: domain.host, to: unrelated[0].host, namesReader };
}

// How far into the text a brand counts as the message presenting itself: the brand-named phishing in the Nazario 2024
// mbox names it in its first two sentences or its first heading.
const OPENING_CHARS = 300;
// Links to more sites than this are a newsletter's, as for mailbox notices.
const MAX_OPENING_SITES = 3;
const openingPatterns = new WeakMap();

function openingBrands(opening, brands) {
  if (!openingPatterns.has(brands)) {
    const byAlias = new Map();
    for (const brand of brands) for (const alias of brand.aliases) if (!byAlias.has(alias)) byAlias.set(alias, brand);
    const aliases = [...byAlias.keys()].sort((a, b) => b.length - a.length);
    const escaped = aliases.map((alias) => alias.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, "\\$&"));
    openingPatterns.set(brands, {
      byAlias,
      pattern: new RegExp("(?<![\\p{L}\\p{N}])(?:" + escaped.join("|") + ")(?![\\p{L}\\p{N}])", "gu"),
    });
  }
  const { byAlias, pattern } = openingPatterns.get(brands);
  const found = [];
  // A mention of a service used ("paid with PayPal") is not skipped: "your account with PayPal" reads the same.
  for (const match of opening.matchAll(pattern)) {
    const brand = byAlias.get(match[0]);
    if (!found.includes(brand)) found.push(brand);
  }
  return found;
}

// A message whose opening names a catalog brand that does not own the sender, with a link asking the reader to act
// that goes to one to three sites belonging to neither the sender nor that brand. Mail from the reader's own
// organisation is left out. Returns { brand, from, to } or null.
function brandOpeningLink({ text, links }, domain, owners, ownAddress, catalog) {
  if (!domain || typeof text !== "string") return null;
  const own = senderDomain(ownAddress);
  if (own && own.organization === domain.organization) return null;
  const opening = foldConfusables(text.slice(0, OPENING_CHARS));
  for (const brand of openingBrands(opening, catalog.brands)) {
    if (owners.includes(brand) || brandOwns(brand, domain, catalog.freeMail)) continue;
    const { sites, action } = actionLinksAway(links ?? [], catalog, [domain.organization], brand);
    if (action && sites <= MAX_OPENING_SITES) return { brand: brand.name, from: domain.host, to: action.host };
  }
  return null;
}

// One such word can be an accident of a keyboard layout; two are a method.
const MIN_DISGUISED_WORDS = 2;
const DISGUISED_WORDS_SHOWN = 3;

// A newsletter has more links than this; the phishing that addresses the reader by their address has one to three.
const MAX_NAMED_LINKS = 8;
const MAX_NAMED_SITES = 3;
// The reader's address in a quoted reply ("<address> wrote:", "To: address") or in a mailing's own line about the
// subscription ("sent to address") is not the message addressing the reader.
const QUOTE_OR_SUBSCRIPTION = /wrote:|original message|forwarded by|(?:^|\n)\s*>|subscri|sent to/iu;
// "Name <address>" is how a mail program quotes a header, in any language ("kirjutas Sam <address> nii:").
const IN_ANGLE_BRACKETS = /<\s*$/u;
// How far past the address that context is read: "<address> wrote:" puts the word after it.
const NAMED_CONTEXT_CHARS = 80;

// A shorter name than this ("mail", "app", "docs") turns up inside unrelated names.
const MIN_SHARED_NAME = 5;
const nameOf = (domain) => (domain.domainWithoutSuffix ?? "").replace(/[^a-z0-9]/gu, "");

// Two domains of one company often differ only around its name: "teamboard-mail.com" sends, "teamboard.io" hosts.
function sharesName(first, second) {
  const [shorter, longer] = [nameOf(first), nameOf(second)].sort((a, b) => a.length - b.length);
  return shorter.length >= MIN_SHARED_NAME && longer.includes(shorter);
}

// A message that addresses the reader by their own email address in its opening, from outside the reader's
// organisation and from no catalog brand's own domain, with links to one to three sites that are neither the sender's,
// the reader's nor a brand's. Returns { from, to } or null.
function readerNamedLink({ text, links }, domain, owners, ownAddress, catalog) {
  const own = senderDomain(ownAddress);
  if (!domain || !own || typeof text !== "string" || owners.length > 0) return null;
  if (domain.organization === own.organization || (links ?? []).length > MAX_NAMED_LINKS) return null;
  // Read through look-alike letters and invisible characters, as the address may be written to dodge a plain match.
  const folded = foldConfusables(text);
  const at = folded.indexOf(foldConfusables(String(ownAddress)));
  if (at < 0 || at >= OPENING_CHARS || QUOTE_OR_SUBSCRIPTION.test(folded.slice(0, at + NAMED_CONTEXT_CHARS)))
    return null;
  if (IN_ANGLE_BRACKETS.test(folded.slice(0, at))) return null;
  const unrelated = unrelatedDestinations(links ?? [], catalog, [domain.organization, own.organization]).filter(
    (destination) => !sharesName(destination, domain),
  );
  if (!unrelated.length || new Set(unrelated.map(({ organization }) => organization)).size > MAX_NAMED_SITES)
    return null;
  return { from: domain.host, to: unrelated[0].host };
}

// Gmail's report, read from the message's own headers, says DMARC passed for the From address's domain.
function dmarcPassed(headers) {
  return (
    gmailReported(headers) &&
    (headers.methods ?? []).some(({ method, status }) => method === "dmarc" && status === "pass")
  );
}

// The findings are built in a fixed order, and some steps are gated on what an earlier step found. The order is the
// rule; the corpus and rule tests pin it.
//   1. Sender: checkSender, then known domains, thread look-alikes and mixed script, each skipped once
//      `sender-lookalike` is found; then own identity, then the name-and-address check, skipped once
//      `sender-own-address` is found; then first contact; and, after the wording is read, the relay platform note.
//   2. Wording (checkContent), links (checkLinks), attachments, imported headers, Gmail's own alert.
//   3. Coverage notes, with the image-only and hidden-text findings.
//   4. The one late change: `link-own-domain-mismatch` scores 12 in links.js and is raised to 25 here, on the finding
//      itself, when any other finding has points. (links.js also marks `awaitsHeaders` on a finding after adding it.)
//   5. Combinations, from all of the above.
//   6. No sender domain and no checked link: the result is unavailable. Otherwise trust, the score parts and the label;
//      then, on an unflagged message, whether its new sender can be vouched for (unvouched.js).
export function analyzeMessage(
  { sender, links, text, attachments, images, hiddenText, gmailAlert },
  {
    catalog = defaultCatalog,
    sensitivity,
    allowlist,
    headers,
    ownAddress,
    firstContact = false,
    firstAddress = false,
    threadAddresses,
  } = {},
) {
  let signIns;
  // A business name with a brand word loses its exemption once it sends you to sign in somewhere that brand doesn't own.
  const refuseExemption = (claimed) =>
    (signIns ??= signInDestinations(links ?? [], catalog)).some(
      (organization) => !claimed.domains.includes(organization),
    );
  const { brand, domain, findings: senderFindings, owners } = checkSender(sender, catalog, { refuseExemption, text });
  if (!senderFindings.some(({ code }) => code === "sender-lookalike")) {
    senderFindings.push(...checkKnownDomains(domain, catalog, allowlist, ownAddress));
  }
  if (!senderFindings.some(({ code }) => code === "sender-lookalike")) {
    senderFindings.push(...checkThreadLookalike(domain, catalog, threadAddresses));
  }
  const mixed = !senderFindings.some(({ code }) => code === "sender-lookalike") && mixedScript(domain);
  if (mixed) {
    senderFindings.push({
      code: "sender-mixed-script",
      points: 28,
      details: [mixedScriptDetail(mixed, domain.host, "The sender domain")],
    });
  }
  const disguisedName = mixedWords(sender?.name);
  if (disguisedName.length > 0) {
    senderFindings.push({
      code: "sender-name-mixed-script",
      points: 28,
      details: [
        `The sender name writes “${disguisedName[0]}” with ${borrowedScripts(disguisedName)} letters among the Latin ones, so it reads as a word it is not.`,
      ],
    });
  }
  senderFindings.push(...checkOwnIdentity(sender, domain, ownAddress, catalog));
  if (!senderFindings.some(({ code }) => code === "sender-own-address"))
    senderFindings.push(...nameAddressFinding(sender?.name, domain));
  if (firstContact && domain) {
    senderFindings.push({
      code: "sender-first-contact",
      points: 0,
      details: ["This is the first message from " + domain.organization + " this device has seen."],
    });
  }
  // Kept apart from the sender findings, which cancel a trusted sender's discount (protectedEvidence).
  const addressFindings =
    firstAddress && isFreeMail(domain, catalog)
      ? [
          {
            code: "sender-first-contact-address",
            points: 0,
            details: [`This is the first message from ${sender.address.trim().toLowerCase()} this device has seen.`],
          },
        ]
      : [];
  const {
    findings: contentFindings,
    bodyBrand,
    requests,
    bankChange,
  } = checkContent(text, domain, brand, catalog.brands, { refuseExemption, freeMail: catalog.freeMail });
  const disguisedWords = mixedWords([text, ...(links ?? []).map((link) => link.text)].join("\n"));
  if (disguisedWords.length >= MIN_DISGUISED_WORDS) {
    contentFindings.push({
      code: "content-mixed-script",
      points: 25,
      details: [
        `The text writes words with ${borrowedScripts(disguisedWords)} letters among the Latin ones (${disguisedWords
          .slice(0, DISGUISED_WORDS_SHOWN)
          .map((word) => `“${word}”`)
          .join(", ")}), so they look right but do not match a search or a filter.`,
      ],
    });
  }
  // A genuine platform carrying a third party's request: the wording is what counts, and the platform is named as genuine.
  const relay = relayPlatform(sender?.address);
  const relayed =
    Boolean(relay) &&
    (bankChange ||
      requests.some((type) => type !== "payment") ||
      contentFindings.some(({ code, points }) => code === "content-callback" && points > 0));
  if (relayed) {
    senderFindings.push({
      code: "sender-relay-platform",
      points: 0,
      details: [
        `The sender is genuine: ${relay.name} delivers messages that its users write. The request in it was written by someone else, so it is judged on its own.`,
      ],
    });
  }
  const {
    findings: linkFindings,
    unknown,
    checked,
  } = checkLinks(links ?? [], catalog, brand ?? bodyBrand, {
    senderOrganization: domain?.organization,
    senderBrands: owners,
    ownOrganization: ownAddress ? senderDomain(ownAddress)?.organization : undefined,
    senderAuthenticated: dmarcPassed(headers),
    senderTrusted: Boolean(trustedEntry({ sender, domain, allowlist })),
  });
  const attachmentFindings = checkAttachments(attachments ?? [], text);
  const {
    replyFindings,
    authFindings,
    report: authentication,
  } = checkImportedHeaders(headers, { senderName: sender?.name, senderAddress: sender?.address });
  // Gmail's own notice box on the message: about who sent it, so it scores with the sender.
  const alertFindings = checkGmailAlert(gmailAlert);
  const coverage = [];
  if (!domain) coverage.push(SENDER_UNAVAILABLE);
  if (!links) coverage.push(LINKS_UNAVAILABLE);
  if (unknown) {
    coverage.push(
      unknown === 1 ? "1 link destination could not be checked." : `${unknown} link destinations could not be checked.`,
    );
  }
  const linkCoverage = unknown ? { unverifiedLinkCount: unknown } : {};
  const imageOnly = images?.mostlyImages === true;
  if (imageOnly) {
    coverage.push(IMAGE_NOTE);
    contentFindings.push({
      code: "content-image-only",
      points: 0,
      details: ["Most of the message is large images with little readable text."],
    });
  }
  if (hiddenText === true) {
    coverage.push(HIDDEN_TEXT_NOTE);
    contentFindings.push({
      code: "content-hidden-text",
      points: 0,
      details: [
        "Part of the text is styled to be invisible: tiny, transparent, clipped or the same colour as its background.",
      ],
    });
  }
  // The sender's own domain over another destination is weak only when nothing else is wrong.
  const ownMismatch = linkFindings.find(({ code }) => code === "link-own-domain-mismatch");
  if (
    ownMismatch &&
    [
      ...senderFindings,
      ...alertFindings,
      ...linkFindings,
      ...contentFindings,
      ...attachmentFindings,
      ...replyFindings,
      ...authFindings,
    ].some((finding) => finding !== ownMismatch && finding.points > 0)
  )
    ownMismatch.points = 25;
  const baseFindings = [
    ...senderFindings,
    ...addressFindings,
    ...alertFindings,
    ...linkFindings,
    ...contentFindings,
    ...attachmentFindings,
    ...replyFindings,
    ...authFindings,
  ];
  const comboFindings = combineFindings({
    findings: baseFindings,
    requests,
    bankChange,
    imageOnly,
    hiddenText: hiddenText === true,
    relayed,
    offDomainSignIn: offDomainSignIns(links ?? [], catalog, domain?.organization),
    foreignNotice: contentFindings.some(({ code }) => code === "content-mailbox-notice")
      ? foreignMailboxNotice({ text, links }, domain, owners, ownAddress, catalog)
      : null,
    brandOpening: brandOpeningLink({ text, links }, domain, owners, ownAddress, catalog),
    readerNamed: readerNamedLink({ text, links }, domain, owners, ownAddress, catalog),
  });
  const findings = [...baseFindings, ...comboFindings];
  if (!domain && checked === 0) {
    return {
      status: STATUS.unavailable,
      score: null,
      label: LABELS.unable,
      coverage,
      ...linkCoverage,
      findings,
    };
  }
  const trust = evaluateTrust({
    sender,
    domain,
    allowlist,
    localFindings: findings,
    complete:
      links !== null && Array.isArray(links) && unknown === 0 && typeof text === "string" && Array.isArray(attachments),
    weakLinkPoints: weakLinkPoints(linkFindings),
    protectedEvidence:
      senderFindings.length > 0 ||
      attachmentFindings.length > 0 ||
      replyFindings.length > 0 ||
      authFindings.some(({ points }) => points > 0) ||
      alertFindings.some(({ points }) => points > 0),
  });
  const scoreParts = {
    identity: pointsIn([...senderFindings, ...alertFindings, ...replyFindings], 55),
    links: linkPoints(linkFindings),
    wording: pointsIn(contentFindings, 30),
    files: pointsIn(attachmentFindings, 35),
    authentication: Math.max(0, ...authFindings.map(({ points }) => points)),
    combination: pointsIn(comboFindings, COMBINATION_CAP),
  };
  const score = Math.min(
    100,
    Object.values(scoreParts).reduce((total, points) => total + points, 0) - (trust?.discount ?? 0),
  );
  const label = riskLabel(score, sensitivity);
  // A warning has stronger things to say, and a note more could fold one of its findings away.
  const shownFindings = isWarning(label) ? findings.filter((finding) => !addressFindings.includes(finding)) : findings;
  const snapshot = { sender, links, attachments, images };
  // Kept under a warning too: the link guard asks before a new sender's action links whatever the label.
  const newSender = trust ? null : newSenderName({ sender, domain, firstContact, firstAddress, ownAddress, catalog });
  const unvouched =
    label === LABELS.safe && newSender ? unvouchedSender({ snapshot, domain, score, newSender, catalog }) : null;
  return {
    status: STATUS.checked,
    score,
    label,
    ...(newSender && { newSender }),
    ...(unvouched && { unvouched }),
    coverage,
    ...linkCoverage,
    findings: shownFindings,
    ...(findings.length > 0 && { scoreParts }),
    ...(trust && { trust }),
    ...(authentication && { authentication }),
  };
}
