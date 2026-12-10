import { cleanText, foldConfusables } from "./normalize.js";
import { brandOwns, nameClaimExempt } from "./brands.js";
import { revealWording } from "./deobfuscate.js";
import {
  urgencyI18n,
  requestI18n,
  negationI18n,
  clauseBreakI18n,
  connectorI18n,
  targetsI18n,
  bankChangeI18n,
  greetingI18n,
} from "./content-i18n.js";

const urgency =
  /\b(?:act (?:now|within \d+\s*(?:hours?|minutes?|days?))|immediate action required|(?:account|access) (?:will be |has been |is )?suspended|final (?:notice|warning)|within (?:the next )?\d+\s*(?:hours?|minutes?) or|asap|as soon as possible|urgent(?:ly)?|immediately|right away|(?:by|before) (?:the )?end of (?:the )?day|(?:by|before) today)\b/iu;
const request =
  /(?:^|\b(?:please|kindly|click (?:on )?(?:here|below|the (?:link|button)(?: below)?) (?:to|and)|open (?:the |this |your )?(?:document|file|attachment|link|form) (?:to|and)|you (?:must|need to|have to|are required to)|failure to|in order to|(?:sign|log) in (?:to|and)|(?:i|we) (?:need|want) you to|i['’]d like you to|could you|can you|we ask you to|to (?:keep|avoid|maintain|restore|prevent|secure|regain|protect|unlock|reactivate|retain)\b[^,.;:!?]{0,60},)\s+)(?:(?:please|kindly|you must|you need to|need you to|could you|can you|we (?:ask|need) you to|i (?:need|want) you to|i['’]d like you to)\s+)?(send|share|provide|confirm|enter|submit|re-?enter|reply with|text|email|buy|purchase|make|pay|transfer|wire|update|verify)\b/iu;
// A verb opening a sentence with no lead-in is only an imperative when an object follows ("Update your password",
// not "Update: your invoice" or "Purchase order attached").
const bareObject =
  /^\s+(?:(?:your|the|my|our|us|me|a|an|this|these|those|it|them|all|any|payment|invoice|gift|funds|money|password|credentials|account|bank|login|details|now|immediately)\b|[\d$€£])/iu;
const barePin = /\bPIN\b/u;
const sensitiveTargets = [
  [
    "credentials",
    "credentials or a verification code",
    /\b(?:passwords?|passcodes?|login credentials|one[- ]time (?:password|code)|verification code|security code|pin (?:code|number)|your pin)\b/iu,
  ],
  [
    "payment",
    "a payment",
    /\b(?:payments?|money|funds|invoice|bank transfer|wire transfer|overdue balance|pay now)\b/iu,
  ],
  ["gift-cards", "gift cards", /\bgift ?cards?\b/iu],
  [
    "personal-data",
    "personal information",
    /\b(?:social security number|national id|personal (?:information|data|details)|bank (?:details|account)|credit card (?:number|details)|date of birth)\b/iu,
  ],
];
const bankChange =
  /\b(?:(?:new|changed?|updated?|different) bank (?:details|account)|(?:chang|updat)(?:e|ing) (?:our |your |the |my )?bank (?:details|account)|changed banks?|bank (?:account )?details (?:have|has) (?:been )?(?:changed|updated)|(?:to|into) (?:the|our) new (?:bank )?account)\b/iu;
// Callback scams: a charge or renewal claim, an amount, a reason to dispute it, and a number to phone.
const chargeAmount =
  /(?:[$€£]\s?\d{1,3}(?:[,.\s]?\d{3}){0,3}(?:[.,]\d{2})?|\b\d{1,3}(?:[,.\s]?\d{3}){0,3}(?:[.,]\d{2})?\s?(?:usd|eur|gbp|dollars|euros?|kč|czk)\b|\b(?:usd|eur|gbp|czk)\s?\d{1,3}(?:[,.\s]?\d{3}){0,3}(?:[.,]\d{2})?)/iu;
const chargeClaim =
  /\b(?:renew(?:ed|al|s)?|auto-?renew(?:s|ed|al)?|charged?|debited|billed|deducted|subscription|membership|order|invoice|purchase|transaction)\b/iu;
const disputeReason =
  /\b(?:cancel(?:l?ed|l?ing|lation)?|dispute|refund(?:ed)?|not authori[sz]ed?|unauthori[sz]ed|did ?n[o']t (?:authori[sz]e|make|order|request|recogni[sz]e)|not you|wasn'?t you|stop (?:the|this) (?:payment|charge|renewal))\b/iu;
// Two shapes of newsletter boilerplate that hold a dispute word but are no reason to phone: a copyright notice that
// forbids unauthorised use, and the line on leaving the newsletter itself. Removed before the reason is looked for.
const callbackBoilerplate =
  /\bunauthori[sz]ed\s+(?:use|access|review|reproduction|distribution|disclosure|copying)\b[^.!?]{0,80}?\b(?:is|are)\s+(?:strictly\s+)?prohibited\b|\b(?:to|wish to|want to)\s+cancel\s+(?:(?:your|a|the)\s+)?subscription\s+to\s+(?:this|our|the)\s+(?:newsletter|list|mailing list|e-?mail list)\b/giu;
const phoneInstruction = /\b(?:call|phone|dial|ring|contact)\b[^.!?\n\d+]{0,30}\+?\(?\d[\d\s().-]{6,18}\d/iu;
// Fake mailbox notices (English), from the shapes in real 2024 phishing: a password about to expire with an offer to
// keep it, mail held or pending, a full mailbox, a mailbox to re-confirm or about to close. Every alternative is a
// fixed run of words with bounded gaps, so the patterns stay linear.
const MAIL_NOUN = "(?:e-?mails?|messages|mails)";
const mailboxNotices = [
  [
    "The message says your password is expiring or offers to keep the current one.",
    [
      "(?:keep|continue|retain|maintain)(?: (?:using|with|to use))? (?:(?:the|your|my) )?(?:(?:e-?mail|mailbox|account) ){0,2}(?:same|current|existing|old|present)(?: (?:e-?mail|account|mailbox|login|sign-?in|secure)){0,2} (?:passwo[rг]d|passcode|login|credentials|token)",
      "(?:passwo[rг]d|credentials)\\b[^!?\\n]{0,60}?\\b(?:has expired|expir(?:e|es|ed|ing|ation))",
    ],
  ],
  [
    "The message says mail for you is held, pending or not arriving.",
    [
      `(?:incoming |new |inbound )?(?:pending|held|undelivered|undeliverable|failed|stuck|suspended|blocked|rejected|queued) (?:\\(?\\d{1,4}\\)? )?(?:incoming |new |inbound |important )?${MAIL_NOUN}`,
      `(?:incoming |pending )?${MAIL_NOUN} (?:are |were |have been |has been |will be )?(?:placed |put |kept )?(?:on hold|held|stuck)`,
      `holding (?:your )?(?:incoming )?${MAIL_NOUN}`,
      `retrieve (?:your |the |all )?(?:\\(?\\d{1,4}\\)? )?(?:pending |stuck |held )?${MAIL_NOUN}`,
      "(?:fail(?:ed|ing)|unable) to (?:reach|be delivered to|deliver to|get to) your (?:inbox|mailbox)",
      "pending (?:for )?delivery",
      "(?:e-?mail|message|mail) delivery (?:has )?(?:failed|failure)",
      `${MAIL_NOUN} (?:will not|won't|cannot|can't|could not) be delivered`,
      "(?:prevented|blocked|stopped|suspended) (?:the )?delivery of",
      `${MAIL_NOUN} (?:held |placed |put |are )?(?:in |into )?quarantined?`,
    ],
  ],
  [
    "The message says your mailbox storage is full.",
    [
      "(?:mailbox|inbox|mail ?box|e-?mail|storage)(?: storage| quota)? (?:is |has )?(?:almost |nearly |now |\\d{1,3}(?:\\.\\d)? ?% )?full",
      "(?:storage|mailbox|e-?mail|inbox) (?:quota|limit|capacity)(?: usage)? (?:has been |was |is )?(?:exceeded|reached)",
      "exceeded (?:its|your|the) (?:allocated |allowed )?(?:storage|mailbox|e-?mail|inbox|quota)(?: storage| quota)? (?:limit|quota|capacity)",
      "reached (?:your |its |the )?(?:e-?mail |mailbox |inbox )?(?:storage|quota|mailbox)(?: bandwidth)? (?:limit|quota|capacity)",
      "used up (?:all )?(?:your |the )?storage",
      "(?:increase|upgrade|expand) (?:your )?(?:e-?mail |mailbox |inbox )?(?:account )?(?:memory )?storage",
    ],
  ],
  [
    "The message says your mailbox must be confirmed again or will be closed.",
    [
      "re-?(?:validat|verif|confirm|activat|authenticat)[a-z]{0,6} (?:your |the )?(?:e-?mail|mailbox|account|webmail)",
      "(?:de-?activat|terminat|suspen|disabl|clos)[a-z]{0,6} (?:of )?(?:your |the )?(?:e-?mail|mailbox|webmail|mail ?box)(?: account| address)?\\b",
      "(?:e-?mail|mailbox|webmail)(?: account)? (?:will be|has been|is being) (?:de-?activated|closed|suspended|disabled|terminated|deleted|restricted|blocked)",
      "cancel (?:the )?de-?activation",
      "(?:mailbox|webmail|mail ?box) (?:update|upgrade|verification|validation|deactivation|termination|suspension|maintenance|migration|abuse)",
      "(?:update|upgrade|validate|re-?activate|restore) (?:your )?(?:mailbox|webmail|mail ?box)",
      "upgrade (?:your )?e-?mail",
      "(?:verify|validate|confirm) (?:your )?(?:mail|mailbox|webmail) account",
      "(?:los(?:e|ing)|continue using|keep using) (?:access to )?your (?:mailbox|webmail|mail ?box|e-?mail account)",
      "(?:login|sign-?in|mailbox|e-?mail|webmail) (?:interruption|termination|deactivation|closure|suspension|disconnection)",
    ],
  ],
].map(([detail, parts]) => [detail, new RegExp("\\b(?:" + parts.join("|") + ")\\b", "iu")]);
const targetPatterns = new Map(sensitiveTargets.map(([type, , pattern]) => [type, [pattern, targetsI18n[type]]]));
export const requestTypes = new Set(sensitiveTargets.map(([type]) => type));

// Start of the clause holding the verb: only that clause can negate it ("We never ask, but please confirm" is a request).
function clauseStartOf(before) {
  return Math.max(
    before.lastIndexOf(","),
    before.lastIndexOf(";"),
    ...[" but ", " however ", " though "].map((word) => {
      const at = before.toLowerCase().lastIndexOf(word);
      return at < 0 ? -1 : at + word.length - 1;
    }),
  );
}

function bareStart(sentence, match, objectPattern) {
  return match.index === 0 && match[0] === match[1] && !objectPattern.test(sentence.slice(match[0].length));
}

function isRequest(sentence) {
  const match = request.exec(sentence);
  if (match && !bareStart(sentence, match, bareObject)) {
    const before = sentence.slice(0, match.index + match[0].length - match[1].length);
    if (!/\b(?:never|do not|don't|dont)\b/iu.test(before.slice(clauseStartOf(before) + 1))) return true;
  }
  return requestI18n.some(({ pattern, object }) => {
    const found = pattern.exec(sentence);
    if (!found || (object && bareStart(sentence, found, object))) return false;
    const verbStart = found.index + found[0].length - found[1].length;
    const before = sentence.slice(0, verbStart);
    let clauseStart = 0;
    for (const separator of before.matchAll(new RegExp(clauseBreakI18n.source, "giu")))
      clauseStart = separator.index + separator[0].length;
    const after = sentence.slice(verbStart);
    // A negation after the verb only governs it up to the next clause or connector ("... y no pierda el acceso").
    const connector = after.slice(found[1].length).search(connectorI18n);
    const ends = [after.search(clauseBreakI18n), connector < 0 ? -1 : connector + found[1].length].filter(
      (index) => index >= 0,
    );
    const clauseEnd = ends.length ? Math.min(...ends) : -1;
    return !negationI18n.test(before.slice(clauseStart) + (clauseEnd < 0 ? after : after.slice(0, clauseEnd)));
  });
}

// A bare imperative after a lead-in clause ("Following up on our call, enter your password"), unless a negation
// comes before it ("Do not, under any circumstances, share your password") or the lead-in is a condition or purpose
// ("If this was you, ...", "To continue, enter this one-time password"), which is how genuine instructions read.
const LEAD_IN_NEGATION = /\b(?:never|not|don't|dont|no)\b/iu;
const INSTRUCTION_LEAD_IN = /^\s*(?:to|if|when|once|after|before)\b/iu;

function afterLeadIn(sentence) {
  const clauses = sentence.split(",", 12);
  if (clauses.length < 2 || INSTRUCTION_LEAD_IN.test(clauses[0])) return false;
  for (let index = 1; index < clauses.length; index++) {
    if (LEAD_IN_NEGATION.test(clauses[index - 1])) return false;
    if (isRequest(clauses[index].trim())) return true;
  }
  return false;
}

// The same claims in German, French, Spanish, Portuguese, Italian and Czech; the text is already folded (no accents).
const TEAM_I18N =
  "(?:(?:das|der|die|den|l'|le|la|el|o|a|il|lo) ?)?(?:sicherheitsteam|support-?team|kundenservice|kundendienst|" +
  "equipe(?: de securite| support| du support| de seguranca| de suporte)?|service client|equipo(?: de seguridad| de soporte)?|" +
  "servicio al cliente|atendimento|team(?: di sicurezza| assistenza)?|servizio clienti|tym(?: podpory| zabezpeceni)?|zakaznicka podpora) " +
  "(?:von|de|del|da|do|di|spolecnosti) ";
const CLAIM_I18N =
  "(?<![\\p{L}\\p{N}])(?:(?:wir sind|hier ist|nous sommes|somos|siamo|jsme) (?:" +
  TEAM_I18N +
  ")?|" +
  "(?:im namen von|im auftrag von|au nom de|de la part de|en nombre de|de parte de|em nome d[aoe]|da parte d[aoe]|per conto di|a nome di|jmenem) (?:spolecnosti )?)";

function followingCapitalized(original, claim) {
  const match = claim.exec(original);
  if (!match) return null;
  const words = [];
  for (const word of original
    .slice(match.index + match[0].length)
    .trim()
    .split(/\s+/u)
    .slice(0, 4)) {
    const bare = word.replace(/[^\p{L}\p{N}]+$/u, "");
    if (!/^\p{Lu}/u.test(bare)) break;
    words.push(bare);
    if (bare !== word) break;
  }
  return words;
}

const escapeAlias = (alias) => alias.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, "\\$&");
const claimSource = (aliases) =>
  "\\b(?:we are|we're|this is|(?:you are|you're) (?:hearing|receiving this) from|on behalf of) (?:the )?" +
  aliases +
  "\\b|\\b" +
  aliases +
  "'s (?:billing|security|support|account) team\\b|" +
  CLAIM_I18N +
  aliases +
  "(?![\\p{L}\\p{N}])";

// One pattern for every alias at once, built once per catalog. Most messages claim no brand, and testing each
// alias's own pattern against the whole text cost about 150 full scans per check.
const anyClaim = new WeakMap();
function mayClaim(text, brands) {
  if (!anyClaim.has(brands)) {
    const aliases = [...new Set(brands.flatMap((brand) => brand.aliases))]
      .sort((a, b) => b.length - a.length)
      .map(escapeAlias);
    anyClaim.set(brands, aliases.length ? new RegExp(claimSource("(?:" + aliases.join("|") + ")"), "iu") : null);
  }
  return anyClaim.get(brands)?.test(text) === true;
}

function claimedInBody(text, brands, original, label, refuseExemption) {
  if (!mayClaim(text, brands)) return null;
  for (const brand of brands) {
    for (const alias of brand.aliases) {
      // Catalog aliases are case-normalized words.
      const claim = new RegExp(claimSource(escapeAlias(alias)), "iu");
      if (!claim.test(text)) continue;
      // Exemption needs the original capitalization; a homoglyph-only claim is never exempt.
      const following = followingCapitalized(original, new RegExp(claim.source, "iu"));
      if (following && nameClaimExempt(following, label, alias) && !refuseExemption(brand)) continue;
      return brand;
    }
  }
  return null;
}

export function checkContent(text, domain, senderBrand, brands, { refuseExemption = () => false, freeMail } = {}) {
  if (typeof text !== "string") return { findings: [], bodyBrand: null, requests: [], bankChange: false };
  const normalized = revealWording(cleanText(text).replaceAll("’", "'")).trim();
  const findings = [];
  if (urgency.test(normalized) || urgencyI18n.test(normalized)) {
    findings.push({
      code: "content-urgency",
      points: 8,
      details: ["The message uses urgent or threatening language."],
    });
  }
  // Leading punctuation (Spanish "¡", "¿") must not hide a sentence-initial verb.
  const sentences = normalized.split(/[.!?;\n]+/u).map((sentence) => sentence.trim().replace(/^[^\p{L}\p{N}]+/u, ""));
  const requests = sentences.filter((sentence) => isRequest(sentence) || afterLeadIn(sentence));
  const sensitive = sensitiveTargets.filter(([type, , pattern]) =>
    requests.some(
      (sentence) =>
        pattern.test(sentence) ||
        targetPatterns.get(type)[1].test(sentence) ||
        (type === "credentials" && barePin.test(sentence)),
    ),
  );
  let bankChangeAsked = false;
  if (sensitive.length) {
    // The change is often stated in its own sentence before the request to pay ("Our bank details have changed. Please pay ...").
    bankChangeAsked = (sensitive.some(([type]) => type === "payment") ? sentences : requests).some(
      (sentence) => bankChange.test(sentence) || bankChangeI18n.test(sentence),
    );
    const strong = bankChangeAsked || sensitive.some(([type]) => type === "gift-cards");
    // Asking to pay an invoice is ordinary business mail; it needs another signal to reach Suspicious.
    const paymentOnly = !strong && sensitive.every(([type]) => type === "payment");
    const details = sensitive.map(([, target]) => "The message asks for " + target + ".");
    if (bankChangeAsked) details.push("The message asks you to change bank details.");
    findings.push({
      code: "content-sensitive-request",
      points: strong ? 30 : paymentOnly ? 12 : 20,
      details,
      requests: sensitive.map(([type]) => type),
      bankChange: bankChangeAsked,
    });
  }
  if (
    phoneInstruction.test(normalized) &&
    chargeAmount.test(normalized) &&
    chargeClaim.test(normalized) &&
    disputeReason.test(normalized.replace(callbackBoilerplate, " "))
  ) {
    findings.push({
      code: "content-callback",
      points: 25,
      details: [
        "The message claims a charge or renewal and asks you to phone a number in the message to cancel or dispute it.",
      ],
    });
  }
  if (
    /^(?:dear|hello|hi)\s+(?:customer|user|member|account holder|valued customer)\b/iu.test(normalized) ||
    greetingI18n.test(normalized)
  ) {
    findings.push({ code: "content-greeting", points: 3, details: ["The message opens with a generic greeting."] });
  }
  const mailboxDetails = mailboxNotices.filter(([, pattern]) => pattern.test(normalized)).map(([detail]) => detail);
  if (mailboxDetails.length) {
    // Nothing alone: genuine mail systems send these too, and a few points here pushed a real IT password notice
    // with a request over Suspicious. combinations.js scores it with the evidence that this one came from elsewhere.
    findings.push({ code: "content-mailbox-notice", points: 0, details: mailboxDetails });
  }
  const bodyBrand = claimedInBody(
    foldConfusables(text).replaceAll("’", "'"),
    brands,
    normalized,
    domain?.domainWithoutSuffix,
    refuseExemption,
  );
  if (bodyBrand && domain && !brandOwns(bodyBrand, domain, freeMail)) {
    findings.push({
      code: "content-brand-claim",
      points: bodyBrand === senderBrand ? 0 : 12,
      details: [
        "The message text claims to represent " + bodyBrand.name + ", but the sender uses " + domain.host + ".",
      ],
      brand: bodyBrand.name,
    });
  }
  return { findings, bodyBrand, requests: sensitive.map(([type]) => type), bankChange: bankChangeAsked };
}
