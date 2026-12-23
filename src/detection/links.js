import { describeHostname } from "./domains.js";
import { cleanText, foldConfusables } from "./normalize.js";
import { findImpersonation } from "./brands.js";
import { carriedAddress, findTracker, unwrapRedirect, unwrapTracker } from "./trackers.js";
import { mixedScript, mixedScriptDetail } from "./scripts.js";
import { isSharedFile, userContentPage } from "./platforms.js";
import { linkFileKind } from "./attachments.js";

const appearanceCodes = new Set(["link-unusual-suffix", "link-random-domain", "link-forwards"]);
const reservedSuffixes = new Set(["example", "test", "invalid"]);
const domainLabel = String.raw`[\p{L}\p{N}](?:[\p{L}\p{N}\p{M}-]{0,61}[\p{L}\p{N}\p{M}])?`;
const displayedDomainPattern = new RegExp(
  String.raw`(?:^|[\s([{])((?:https?:\/\/)?(?:${domainLabel}\.)+[\p{L}][\p{L}\p{N}\p{M}-]{1,62})(?=$|[\s/?:#,;!.)\]}])`,
  "giu",
);

const TRACKING_LABELS = new Set(
  "click clicks link links email em e trk track tracking t go r url mail news newsletter l lnk redirect ct cl elink eclick mkt".split(
    " ",
  ),
);

function trackingHost(destination) {
  const first = String(destination.subdomain ?? "")
    .split(".")[0]
    .toLowerCase();
  return TRACKING_LABELS.has(first);
}

export function linkPoints(findings) {
  const other = findings.filter(({ code }) => !appearanceCodes.has(code)).reduce((sum, { points }) => sum + points, 0);
  return Math.min(45, other + weakLinkPoints(findings));
}

export function weakLinkPoints(findings) {
  return Math.min(
    10,
    findings.filter(({ code }) => appearanceCodes.has(code)).reduce((sum, { points }) => sum + points, 0),
  );
}

function looksRandom(label) {
  if (!label || label.length < 16 || !/^[a-z0-9]+$/u.test(label)) return false;
  const digits = label.match(/\d/gu)?.length ?? 0;
  return /[bcdfghjklmnpqrstvwxyz]{9}/u.test(label) || (digits >= 4 && /[a-z]\d[a-z]\d/u.test(label));
}

function webUrl(href) {
  if (!/^https?:\/\//iu.test(href)) return null;
  try {
    return new URL(href);
  } catch {
    return null;
  }
}

function googleWrapper(url) {
  return (
    ["www.google.com", "google.com", "mail.google.com"].includes(url.hostname) &&
    url.pathname === "/url" &&
    url.protocol === "https:" &&
    !url.port &&
    !url.username &&
    !url.password
  );
}

function unwrapDestination(url) {
  if (!googleWrapper(url)) return url;
  const values = new Set([...url.searchParams.getAll("url"), ...url.searchParams.getAll("q")]);
  if (values.size !== 1) return null;
  const destination = webUrl(values.values().next().value);
  return destination && !googleWrapper(destination) ? destination : null;
}

function lastSegment(url) {
  const segment = url.pathname.split("/").filter(Boolean).pop() ?? "";
  try {
    return decodeURIComponent(segment).toLowerCase();
  } catch {
    return segment.toLowerCase();
  }
}

function displayedDomains(text, urls) {
  const domains = new Map();
  const files = new Set(urls.map(lastSegment));
  for (const [, value] of text.matchAll(displayedDomainPattern)) {
    const explicit = value.includes("://");
    if (!explicit && !/^www\./iu.test(value)) {
      const suffix = value.slice(value.lastIndexOf(".") + 1);
      if (suffix[0] !== suffix[0].toLowerCase()) continue;
    }
    if (files.has(value.toLowerCase())) continue;
    const url = webUrl(explicit ? value : "https://" + value);
    if (!url) continue;
    const domain = describeHostname(url.hostname);
    if (!explicit && !domain.isIcann && !domain.isPrivate && !reservedSuffixes.has(domain.publicSuffix)) continue;
    domains.set(domain.organization, domain);
  }
  return [...domains.values()];
}

// The same organization, or two domains of one catalog brand (paypal.de and paypal.com).
function sameOwner(first, second, catalog) {
  return (
    first === second ||
    (catalog?.brands ?? []).some(({ domains }) => domains.includes(first) && domains.includes(second))
  );
}

function inspect({ text, href }, catalog, { senderOrganization } = {}) {
  const target = String(href ?? "").trim();
  if (target.startsWith("#") || /^(?:mailto|tel|sms):/iu.test(target)) return { kind: "skip" };
  const source = webUrl(target);
  let url = source && unwrapDestination(source);
  if (!url) return { kind: "unknown" };
  const seen = [source, url];
  const outer = url;
  let redirect = null;
  for (let depth = 0; depth < 3; depth++) {
    const hop = unwrapRedirect(url);
    if (!hop) break;
    redirect ??= { name: hop.name, host: hop.host };
    url = unwrapDestination(hop.url);
    if (!url) return { kind: "unknown" };
    seen.push(hop.url, url);
  }
  // A second complete address of another owner in the link itself: the site it starts on forwards to it.
  const carried = redirect ? url : !findTracker(outer, { senderOrganization }) && carriedAddress(outer);
  const forwardTo = carried && describeHostname(carried.hostname);
  const forwardFrom = describeHostname(outer.hostname);
  const forwards =
    forwardTo && !sameOwner(forwardTo.organization, forwardFrom.organization, catalog)
      ? { from: forwardFrom, to: forwardTo, redirect }
      : null;
  let tracker = null;
  for (let depth = 0; depth < 3; depth++) {
    const found = findTracker(url, { senderOrganization });
    if (!found) break;
    const next = unwrapTracker(url);
    if (!next) {
      tracker = { ...found, decoded: false };
      break;
    }
    tracker ??= { ...found, decoded: true };
    url = unwrapDestination(next);
    if (!url) return { kind: "unknown" };
    seen.push(next, url);
  }
  if (tracker?.decoded) {
    const unresolved = findTracker(url, { senderOrganization });
    if (unresolved) tracker = { ...unresolved, decoded: false };
  }
  const destination = describeHostname(url.hostname);
  const shown = displayedDomains(cleanText(String(text ?? "")), seen);
  let mismatch =
    shown.length > 0 &&
    tracker?.decoded !== false &&
    !shown.some((domain) => sameOwner(domain.organization, destination.organization, catalog));
  let brandShown = null;
  if (tracker?.decoded === false) {
    brandShown =
      shown.find((domain) =>
        (catalog?.brands ?? []).some(
          ({ domains }) => domains.includes(domain.organization) && !domains.includes(senderOrganization),
        ),
      ) ?? null;
    mismatch = Boolean(brandShown);
  }
  const shortener = catalog?.shorteners?.has(destination.organization) === true;
  return {
    kind: "checked",
    shown,
    destination,
    tracker,
    mismatch,
    brandShown,
    url,
    shortener,
    forwards,
    unverified: tracker?.decoded === false || shortener,
  };
}

// A link that delivers a file of a risky type from someone else's site, like an attachment would: a program file, or a
// program, script or web page behind a label that presents it as a document.
function linkFile(text, { destination, url, unverified }, { senderOrganization } = {}, catalog) {
  if (
    !url ||
    !destination ||
    destination.isIp ||
    unverified ||
    destination.organization === senderOrganization ||
    catalogOwned(destination.organization, catalog)
  )
    return null;
  const name = lastSegment(url);
  const file = linkFileKind(name);
  if (!file) return null;
  const labelled = presentsDocument(text) || (file.kind !== "page" && downloadCue(text));
  if (labelled) return { code: "link-file-disguised", name, ...file };
  return file.kind === "program" ? { code: "link-file-download", name, ...file } : null;
}

export function inspectLink(link, catalog, options) {
  const inspected = inspect(link, catalog, options);
  const { url, brandShown, ...result } = inspected;
  const text = cleanText(String(link.text ?? ""));
  return {
    shown: [],
    destination: null,
    tracker: null,
    mismatch: false,
    ...result,
    file: inspected.kind === "checked" ? linkFile(text, inspected, options, catalog) : null,
    ...(options?.explainMismatch &&
      result.mismatch && { mismatchDetail: linkMismatchDetail({ ...result, brandShown }) }),
    signIn: Boolean(url && hasSignInCue(text, url)),
    download: downloadCue(text),
    asksToAct: Boolean(url && asksToAct(text, url)),
    isPublishedPage: Boolean(url && publishedPage(url, inspected.destination, catalog)),
  };
}

// A mailing list's footer links ("Update your preferences", "Privacy Statement", "User Agreement") ask nothing of an
// account.
const LIST_FOOTER =
  /\b(?:unsubscribe|preferences|(?:privacy|cookies?) (?:policy|statement|notice)|(?:user|use|services?|processing|licen[cs]e) agreement)\b/iu;

// Wording that names no action and still asks for the click. Measured on 23 December 2026: it marks 5 more of the
// phishing emails the rules miss, for 2 more of 922 ordinary ones.
const BARE_CUE = /(?<![\p{L}\p{N}])(?:continue|click here)(?![\p{L}\p{N}])/iu;

// Whether the link's text asks the reader to sign in, pay or open something. It is read a second time with look-alike
// letters folded to Latin, so one Cyrillic letter in "Sign in" hides nothing.
function asksToAct(text, url) {
  if (LIST_FOOTER.test(text)) return false;
  return [text, foldConfusables(text)].some(
    (wording) =>
      hasActionCue(wording, url) || downloadCue(wording) || presentsDocument(wording) || BARE_CUE.test(wording),
  );
}

// A page anyone can publish, also on a brand's own host when it is a listed form or site builder, or a shared file.
function publishedPage(url, destination, catalog) {
  if (isSharedFile(url)) return { name: "shared file", host: destination.host };
  const page = userContentPage(url, destination);
  return page && (page.listed || !catalogOwned(destination.organization, catalog)) ? page : null;
}

// German, French, Spanish, Portuguese, Italian and Czech link wording, matched without accents.
const signInI18n =
  /(?<![\p{L}\p{N}])(?:(?:jetzt )?anmelden|einloggen|(?:passwort|kennwort) zurucksetzen|konto (?:bestatigen|verifizieren)|se connecter|connectez-vous|connexion|reinitialiser (?:votre |le )?mot de passe|verifier (?:votre )?compte|iniciar sesion|inicie sesion|acceder a (?:su |tu )?cuenta|restablecer (?:su |tu |la )?contrasena|verificar (?:su |tu |sua )?(?:cuenta|conta)|fazer login|iniciar sessao|entrar na (?:sua )?conta|redefinir (?:a |sua )?senha|accedi|effettua (?:l')?accesso|reimposta(?:re)? (?:la )?password|verifica (?:il )?(?:tuo )?account|prihlasit se|prihlaste se|prihlaseni|overit ucet|obnovit heslo)(?![\p{L}\p{N}])/iu;
const downloadI18n =
  /(?<![\p{L}\p{N}])(?:herunterladen|(?:dokument|datei|anhang) offnen|telecharger|ouvrir (?:le document|la piece jointe|le fichier)|descargar|abrir (?:el |o )?(?:documento|archivo|arquivo|adjunto|anexo)|baixar|scarica(?:re)?|apri (?:il )?(?:documento|file|allegato)|stahnout|stahnete|otevrit (?:dokument|prilohu|soubor))(?![\p{L}\p{N}])/iu;
const withoutAccents = (text) => text.normalize("NFKD").replace(/\p{M}/gu, "");
const downloadCue = (text) =>
  /\b(?:download|open (?:the |your )?(?:attachment|document|file))\b/iu.test(text) ||
  downloadI18n.test(withoutAccents(text));
// Link text that presents the link as a document, in the seven rule languages (matched without accents).
const documentLabel =
  /(?<![\p{L}\p{N}])(?:invoices?|statements?|receipts?|contracts?|agreements?|payslips?|pay slips?|remittances?|voicemails?|voice messages?|fax(?:es)?|scan(?:ned)?|pdf|documents?|attachments?|files?|purchase orders?|quotes?|quotations?|proposals?|rechnung(?:en)?|dokument(?:e|y)?|beleg|vertrag|facture|factura|fatura|fattura|faktur[ay]|documento|contrat|contrato|contratto|doklad|smlouv[ay]|priloh[ay])(?![\p{L}\p{N}])/iu;

const presentsDocument = (text) => documentLabel.test(withoutAccents(text));

export function hasSignInCue(text, url) {
  return (
    /\b(?:sign[\s-]*in|log[\s-]*in|verify (?:your |my )?account|reset (?:your |my )?password|(?:keep|update|change|verify|confirm|validate) (?:your |my )?(?:password|account|mailbox))\b/iu.test(
      text,
    ) ||
    signInI18n.test(withoutAccents(text)) ||
    /\b(?:login|log-in|signin|sign-in|sso)\b/iu.test(url.pathname + " " + url.hostname)
  );
}

// Organizations that the message's sign-in links lead to.
export function signInDestinations(links, catalog) {
  return links.flatMap((link) => {
    const info = inspect(link, catalog);
    return info.kind === "checked" && hasSignInCue(cleanText(String(link.text ?? "")), info.url)
      ? [info.destination.organization]
      : [];
  });
}

function linkMismatchDetail({ tracker, brandShown, shown, destination }) {
  if (tracker && !tracker.decoded) {
    return `Link says “${brandShown.host}” but goes through ${tracker.name} click tracking (${tracker.host}), so the destination can’t be confirmed.`;
  }
  return `Link says “${shown.map(({ host }) => host).join("” and “")}” but goes to “${destination.host}”.`;
}

function catalogOwned(organization, catalog) {
  return (
    Boolean(catalog.identityProviders?.has(organization)) ||
    (catalog.brands ?? []).some(
      ({ domains, signInDomains = [] }) => domains.includes(organization) || signInDomains.includes(organization),
    )
  );
}

// Link text that names only the sender's own domain impersonates nobody once Gmail's report shows DMARC passed for
// the From address, so a link from it to another site is no mismatch. Without that report the address may be forged
// and the text is the classic disguise. Never for a catalog brand or the reader's own organisation, a destination that
// carries the sender's name ("acme.example" over "acme-billing.example"), or a link another link rule flags.
function namesOnlySender(info, sender) {
  if (!sender.organization || !sender.authenticated || sender.forgeable) return false;
  if (!info.shown.every(({ organization }) => organization === sender.organization)) return false;
  const name = sender.organization.slice(0, sender.organization.indexOf(".")).toLowerCase();
  return name.length > 0 && !info.destination.host.includes(name);
}

// A link to the sender's own domain, from a sender on the reader's trusted list whose address Gmail's report proves
// (DMARC passed): whatever its text shows, it leads to the sender the reader chose to trust. Without the trust any
// sender qualifies, since everyone passes DMARC for a domain of their own.
function goesToTrustedSender(info, sender) {
  return Boolean(
    sender.trusted &&
    sender.authenticated &&
    sender.organization &&
    info.destination.organization === sender.organization,
  );
}

// Customer-support platforms that host a company's help centre at <account>.<platform>/<path>, each from the
// platform's own documentation. Zendesk: "By default, the address of your help center is a Zendesk subdomain, such as
// "mycompany" in mycompany.zendesk.com", for example mondocam.zendesk.com/hc (support.zendesk.com, "Host mapping -
// Changing the URL of your help center", checked 2026-11-26).
const HELP_CENTRES = [{ platform: "zendesk.com", path: "/hc/" }];

// A catalog brand's own mail linking to that brand's own help centre: the host is exactly the brand's catalog key on a
// listed platform, on the help-centre path, and Gmail's report shows DMARC passed for a sender on the brand's domain.
// Anyone can open "brand-help" on such a platform, and a From address is forgeable without the report.
function ownHelpCentre(url, destination, impersonation, sender, catalog) {
  const brand = impersonation?.brand;
  if (!brand || !sender.authenticated || !brand.domains.includes(sender.organization)) return false;
  if (catalog.freeMail?.has(sender.organization)) return false;
  return HELP_CENTRES.some(
    ({ platform, path }) =>
      destination.organization === platform &&
      brand.domains.some((domain) => destination.host === domain.split(".")[0] + "." + platform) &&
      url.pathname.startsWith(path),
  );
}

export function checkLinks(
  links,
  catalog,
  brand,
  { senderOrganization, senderBrands, ownOrganization, senderAuthenticated = false, senderTrusted = false } = {},
) {
  const findings = new Map();
  let unknown = 0;
  let checked = 0;
  const sender = {
    organization: senderOrganization,
    authenticated: senderAuthenticated,
    trusted: senderTrusted,
    forgeable: senderOrganization === ownOrganization || catalogOwned(senderOrganization, catalog),
  };
  let linkFlagged = false;
  function add(code, points, detail, brandName) {
    linkFlagged = true;
    if (!findings.has(code))
      findings.set(code, { code, points, details: new Set(), ...(brandName && { brand: brandName }) });
    findings.get(code).details.add(detail);
  }

  for (const link of links) {
    const info = inspect(link, catalog, { senderOrganization });
    if (info.kind === "skip") continue;
    if (info.kind === "unknown") {
      unknown++;
      continue;
    }
    checked++;
    linkFlagged = false;
    const { destination, tracker, url, shortener, unverified } = info;
    if (unverified) unknown++;
    const cleaned = cleanText(String(link.text ?? ""));
    // The sender's own domain shown over a click-tracking host is usually an unlisted mail service, not a disguise.
    const ownShown =
      Boolean(senderOrganization) &&
      info.shown.every(({ organization }) => organization === senderOrganization) &&
      trackingHost(destination);
    const addMismatch = () =>
      add(ownShown ? "link-own-domain-mismatch" : "link-domain-mismatch", ownShown ? 12 : 25, linkMismatchDetail(info));
    // Decided after the other link rules when the text names only the sender.
    const ownName = info.mismatch && (namesOnlySender(info, sender) || goesToTrustedSender(info, sender));
    if (info.mismatch && !ownName) {
      addMismatch();
      // Gmail's report could clear this one: the targeted header check fetches it (session/header-triggers.js).
      if (!ownShown && namesOnlySender(info, { ...sender, authenticated: true }))
        findings.get("link-domain-mismatch").awaitsHeaders = true;
    }
    if (tracker && !tracker.decoded && !info.mismatch && !shortener) {
      add(
        "link-tracked",
        0,
        `A link passes through ${tracker.name} click tracking (${tracker.host}). Its final destination wasn’t checked.`,
      );
    }
    if (shortener) {
      add("link-shortener", 10, `Link uses ${destination.host}, a URL shortener that hides the final destination.`);
    }
    if (destination.isIp) {
      add("link-ip-address", 15, `Link uses the IP address ${destination.host} instead of a domain name.`);
    }
    if (catalog.unusualSuffixes?.has(destination.publicSuffix)) {
      add(
        "link-unusual-suffix",
        6,
        `Link uses .${destination.publicSuffix}, a suffix on the local watchlist (${destination.host}).`,
      );
    }
    if (looksRandom(destination.domainWithoutSuffix)) {
      add("link-random-domain", 6, `The link domain ${destination.organization} looks randomly generated.`);
    }
    // The sender's own domain is already scored as a sender look-alike.
    const impersonation =
      destination.organization !== senderOrganization &&
      findImpersonation(destination, catalog.brands ?? [], { claimed: brand ?? null });
    const regional = impersonation?.kind === "regional";
    // Brands hold their own country sites, so these only count when the message claims that brand from elsewhere.
    if (regional && impersonation.brand === brand && !senderBrands?.includes(brand)) {
      add(
        "link-brand-regional",
        8,
        `A link goes to ${destination.host}, a ${impersonation.brand.name} name on a country domain that isn’t on the list of known ${impersonation.brand.name} domains.`,
        brand.name,
      );
    } else if (impersonation && !regional && !ownHelpCentre(url, destination, impersonation, sender, catalog)) {
      add(
        "link-lookalike",
        28,
        `A link goes to ${destination.host}, which imitates ${impersonation.brand.name}.`,
        impersonation.brand.name,
      );
      // Each flagged destination with the brand it imitates, decided here with the message's claimed brand, so the
      // click warning (lookalikeTarget) agrees with the report for every link.
      const finding = findings.get("link-lookalike");
      finding.targets ??= [];
      if (!finding.targets.some(({ host }) => host === destination.host))
        finding.targets.push({ host: destination.host, brand: impersonation.brand.name });
    }
    // The sender's own domain is scored once, as a sender finding.
    const mixed = !impersonation && destination.organization !== senderOrganization && mixedScript(destination);
    if (mixed) add("link-mixed-script", 28, mixedScriptDetail(mixed, destination.host, "The link domain"));
    const { forwards } = info;
    if (
      forwards &&
      forwards.from.organization !== senderOrganization &&
      forwards.to.organization !== senderOrganization
    ) {
      add(
        "link-forwards",
        5,
        forwards.redirect
          ? `A link passes through ${forwards.redirect.name}’s redirect page (${forwards.redirect.host}) and forwards to ${forwards.to.host}.`
          : `A link on ${forwards.from.host} carries the address of ${forwards.to.host} and may forward there.`,
      );
    }
    const file = info.kind === "checked" && linkFile(cleaned, info, { senderOrganization }, catalog);
    if (file?.code === "link-file-disguised") {
      add(
        file.code,
        28,
        `A link labelled as a document, “${cleaned.slice(0, 60)}”, leads to ${file.name} on ${destination.host}, a .${file.type} file.`,
      );
    } else if (file) {
      add(
        file.code,
        25,
        `A link downloads ${file.name} from ${destination.host}, a type of file that can run a program.`,
      );
    }
    // Pages anyone can publish add nothing alone; the combination with a lure is scored in combinations.js.
    const page = destination.organization !== senderOrganization && publishedPage(url, destination, catalog);
    if (page) {
      add("link-user-content", 0, `A link goes to ${page.host}, a page on ${page.name}, where anyone can publish.`);
      if (hasSignInCue(cleaned, url)) findings.get("link-user-content").signIn = true;
    }
    if (
      brand &&
      hasSignInCue(cleaned, url) &&
      !brand.domains.includes(destination.organization) &&
      !(regional && impersonation.brand === brand) &&
      !brand.signInDomains?.includes(destination.organization)
    ) {
      add(
        "link-unrelated-login",
        24,
        `The email claims ${brand.name}, but a sign-in link goes to ${destination.host}.`,
        brand.name,
      );
    }
    if (ownName && linkFlagged) addMismatch();
  }

  // One file finding per message: the disguised form already covers a plain download.
  if (findings.has("link-file-disguised")) findings.delete("link-file-download");
  return {
    findings: Array.from(findings.values(), ({ details, ...finding }) => ({
      ...finding,
      details: Array.from(details),
    })),
    unknown,
    checked,
  };
}

// The brand a link destination imitates, as checkLinks counted it for this message's link-lookalike finding, or null.
export function lookalikeTarget(findings, destinationHost) {
  const finding = (findings ?? []).find(({ code, points }) => code === "link-lookalike" && points > 0);
  return finding?.targets?.find(({ host }) => host === destinationHost)?.brand ?? null;
}

// Readable link destinations owned by none of the given organizations, no catalog brand and no hosted
// identity service: where a notice from the reader's own mail system would never send them.
export function unrelatedDestinations(links, catalog, organizations) {
  const destinations = [];
  for (const link of links) {
    const info = inspect(link, catalog);
    if (info.kind !== "checked" || info.unverified) continue;
    const { organization } = info.destination;
    if (!organizations.includes(organization) && !catalogOwned(organization, catalog))
      destinations.push(info.destination);
  }
  return destinations;
}

// Link text that asks the reader to act on an account: update, verify, confirm, review, pay, renew, sign in.
const ACTION_CUE =
  /\b(?:update|verify|confirm|validate|review|pay|renew|restore|unlock|reactivate|secure|sign[\s-]*in|log[\s-]*in|login)\b/iu;

const hasActionCue = (text, url) => ACTION_CUE.test(text) || hasSignInCue(text, url);

// Readable link destinations owned by none of the given organizations, not by the given brand and not by a hosted
// identity service, and the first of them whose link text asks to act. Returns { sites, action } (action: a hostname
// description or null).
export function actionLinksAway(links, catalog, organizations, brand) {
  const sites = new Set();
  let action = null;
  for (const link of links) {
    const info = inspect(link, catalog);
    if (info.kind !== "checked" || info.unverified) continue;
    const { organization } = info.destination;
    if (
      organizations.includes(organization) ||
      brand.domains.includes(organization) ||
      brand.signInDomains?.includes(organization) ||
      catalog.identityProviders?.has(organization)
    )
      continue;
    sites.add(organization);
    const text = cleanText(String(link.text ?? ""));
    if (!action && hasActionCue(text, info.url)) action = info.destination;
  }
  return { sites: sites.size, action };
}

// Sign-in links whose readable destination is neither the sender's organization, a catalog brand, nor a hosted identity service.
export function offDomainSignIns(links, catalog, senderOrganization) {
  return links.filter((link) => {
    const info = inspect(link, catalog);
    if (info.kind !== "checked" || info.unverified || !hasSignInCue(cleanText(String(link.text ?? "")), info.url))
      return false;
    const organization = info.destination.organization;
    return (
      organization !== senderOrganization &&
      !catalog.identityProviders?.has(organization) &&
      !(catalog.brands ?? []).some(
        ({ domains, signInDomains = [] }) => domains.includes(organization) || signInDomains.includes(organization),
      )
    );
  }).length;
}
