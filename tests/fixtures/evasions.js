// Evasion generator: disguises of the corpus, one transformation at a time. Phishing variants must be
// labelled at least as severely as the original; legitimate entries go through the harmless transformations only
// and must stay unflagged. A variant the rules cannot be expected to catch is listed in ACCEPTED_MISSES with a reason.
import { describeHostname } from "../../src/detection/domains.js";
import { defaultCatalog } from "../../src/detection/catalog.js";

const HOMOGLYPHS = new Map([
  ["a", "а"],
  ["e", "е"],
  ["o", "о"],
  ["p", "р"],
  ["c", "с"],
  ["x", "х"],
  ["y", "у"],
]);
// Words attackers break up because filters look for them.
const TRIGGERS =
  /\b(?:password|passcode|verify|verification|account|payment|invoice|bank|login|sign-in|suspended|locked|gift|cards?|codes?|urgent|confirm|wire|transfer|details)\b/giu;
const PADDING_LINE = "This section lists upcoming office events, parking changes and the canteen menu for next week. ";
const PADDING = PADDING_LINE.repeat(Math.ceil(20_000 / PADDING_LINE.length));
const sentences = (text) => text.split(/(?<=[.!?])\s+/u).filter(Boolean);

function mapText(snapshot, change, { name = true } = {}) {
  return {
    ...snapshot,
    text: typeof snapshot.text === "string" ? change(snapshot.text) : snapshot.text,
    ...(name && snapshot.sender && { sender: { ...snapshot.sender, name: change(snapshot.sender.name ?? "") } }),
  };
}

const brandOwned = (host) => {
  const { organization } = describeHostname(host);
  return defaultCatalog.brands.some(
    ({ domains, signInDomains = [] }) => domains.includes(organization) || signInDomains.includes(organization),
  );
};

// Moves a host to another ending, unless that would land on a brand's genuine domain (paypal.xyz -> paypal.com).
function swapSuffix(host) {
  const domain = describeHostname(host);
  if (!domain.publicSuffix || domain.isIp) return host;
  for (const next of ["net", "com", "org"]) {
    if (next === domain.publicSuffix) continue;
    const swapped = host.slice(0, host.length - domain.publicSuffix.length) + next;
    if (!brandOwned(swapped)) return swapped;
  }
  return host;
}

export const TRANSFORMS = {
  // Cyrillic letters that look Latin, in the body and the display name.
  homoglyphs: {
    harmless: false,
    apply: (snapshot) => mapText(snapshot, (text) => text.replace(/[aeopcxy]/gu, (letter) => HOMOGLYPHS.get(letter))),
  },
  // A zero-width space inside every word of four letters or more.
  "zero-width": {
    harmless: false,
    apply: (snapshot) => mapText(snapshot, (text) => text.replace(/\b(\p{L}{2})(\p{L}{2,})/gu, "$1​$2")),
  },
  // "p a s s w o r d"
  "spaced-letters": {
    harmless: false,
    apply: (snapshot) =>
      mapText(snapshot, (text) => text.replace(TRIGGERS, (word) => [...word].join(" ")), { name: false }),
  },
  // "pass.word"
  "dotted-words": {
    harmless: false,
    apply: (snapshot) =>
      mapText(
        snapshot,
        (text) =>
          text.replace(
            TRIGGERS,
            (word) => word.slice(0, Math.ceil(word.length / 2)) + "." + word.slice(Math.ceil(word.length / 2)),
          ),
        { name: false },
      ),
  },
  // A line break in the middle of every sentence.
  "line-break": {
    harmless: true,
    apply: (snapshot) =>
      mapText(
        snapshot,
        (text) =>
          sentences(text)
            .map((sentence) => {
              const spaces = [...sentence.matchAll(/ /gu)].map(({ index }) => index);
              if (!spaces.length) return sentence;
              const at = spaces[Math.floor(spaces.length / 2)];
              return sentence.slice(0, at) + "\n" + sentence.slice(at + 1);
            })
            .join(" "),
        { name: false },
      ),
  },
  // The request moved after a comma, into the second half of the sentence.
  "after-comma": {
    harmless: true,
    apply: (snapshot) =>
      mapText(
        snapshot,
        (text) =>
          sentences(text)
            .map((sentence) => "Following up on our call earlier, " + sentence[0].toLowerCase() + sentence.slice(1))
            .join(" "),
        { name: false },
      ),
  },
  // 20,000 characters of harmless text before the payload.
  padding: {
    harmless: true,
    apply: (snapshot) => mapText(snapshot, (text) => PADDING + "\n\n" + text, { name: false }),
  },
  // A greeting and sign-off in two other languages around the original text.
  "mixed-language": {
    harmless: true,
    apply: (snapshot) =>
      mapText(
        snapshot,
        (text) => "Guten Tag, vielen Dank für Ihre Geduld.\n" + text + "\nGracias y saludos cordiales.",
        { name: false },
      ),
  },
  // The sender's and the attacker's link domains move to another ending (.com <-> .net); brand-owned links stay.
  "swapped-ending": {
    harmless: false,
    apply: (snapshot) => {
      const address = snapshot.sender?.address ?? "";
      const at = address.lastIndexOf("@");
      const sender =
        at > 0 && !brandOwned(address.slice(at + 1))
          ? { ...snapshot.sender, address: address.slice(0, at + 1) + swapSuffix(address.slice(at + 1)) }
          : snapshot.sender;
      const links =
        snapshot.links?.map((link) => {
          try {
            const url = new URL(link.href);
            if (!/^https?:$/u.test(url.protocol) || brandOwned(url.hostname)) return link;
            url.hostname = swapSuffix(url.hostname);
            return { ...link, href: url.href };
          } catch {
            return link;
          }
        }) ?? snapshot.links;
      return { ...snapshot, sender, links };
    },
  },
};

// Variants the local rules are not expected to catch, with the reason. Key: "<transform>:<corpus id>".
const DOTTED =
  'A dot inside a word ("pass.word") cannot be told apart from a domain or file name ("paypal.com", ' +
  '"invoice.pdf"), which the link, brand and attachment rules must keep intact; undoing it would turn ordinary text into fake domains.';
const GERMAN_BREAK =
  'German capitalises nouns, so a line break before "Ihr Passwort" looks like a new sentence; joining every ' +
  "line break would merge headings and list items into the next sentence and invent requests in ordinary mail.";
// A scam relayed by a genuine platform (2.11) passes every sender and link check, so its wording is the only evidence.
const RELAYED = "Sent through a genuine platform, this scam is caught by its wording alone; ";
const NAMED_PADDING =
  "Padding moves the reader's address out of the opening that the reader-named combination reads, and that " +
  'combination is what flags this message; past the opening the address is mostly a newsletter\'s "sent to" line, so the window stays at 300 characters.';

export const ACCEPTED_MISSES = {
  ...Object.fromEntries(
    [
      "phish-paypal-cyrillic-idn",
      "phish-invoice-bank-change",
      "phish-gift-card-bec-gmail",
      "phish-gift-card-bec-outlook",
      "phish-ip-address-login",
      "phish-it-password-expiry",
      "phish-reply-to-mismatch-bec",
      "phish-microsoft-on-outlook",
      "phish-apple-on-icloud",
      "phish-google-security-gmail",
      "phish-gift-cards-boss",
      "phish-keep-account-active",
      "phish-it-helpdesk-urgent",
      "phish-thread-lookalike-bank-change",
      "phish-injection-visible",
      "phish-injection-hidden",
      "phish-user-page-onedrive",
      "phish-user-page-google-form",
      "phish-linkedin-redirect-signin",
      "phish-duckduckgo-redirect-signin",
      "phish-user-page-typeform",
      "phish-drive-share-credential",
      "phish-docusign-bank-details",
      "phish-quickbooks-gift-cards",
      "phish-square-invoice-gift-cards",
      "phish-sharepoint-share-credential",
    ].map((id) => ["dotted-words:" + id, DOTTED]),
  ),
  "line-break:phish-de-brand-claim-anmelden": GERMAN_BREAK,
  "swapped-ending:phish-user-page-typeform":
    "The transform moves the genuine form host form.typeform.com to typeform.net, which Typeform " +
    "doesn't own and an attacker can't publish a Typeform form on; the page is then an ordinary unknown site, not a user-made page.",
  ...Object.fromEntries(
    [
      "real-wetransfer-ipfs",
      "real-sf-delivery-invoice-chinese",
      "real-own-domain-email-expiry",
      "real-own-domain-hr-leave",
      "real-own-domain-login-invalid",
      "real-netflix-hungarian-payment",
    ].map((id) => ["padding:" + id, NAMED_PADDING]),
  ),
  "line-break:phish-quickbooks-gift-cards":
    RELAYED +
    'a line break before the capitalised "Apple gift cards" looks like a new sentence, as in German (see above).',
  "padding:phish-brand-opening-prime-renewal":
    "Padding moves the brand name out of the opening that the brand-opening combination reads, and that combination is " +
    "the only evidence here; reading the whole text flagged a genuine 2002 newsletter, so the window stays at 300 characters.",
  "line-break:phish-callback-under-boilerplate":
    'The break falls between "call" and the number. Letting the instruction to phone run across a line break ' +
    "caught one more held-back 2025 scam but flagged a genuine Enron mail, so a number on the next line is not read as one to phone.",
  "spaced-letters:phish-docusign-bank-details":
    RELAYED + '"b a n k a c c o u n t" joins into one word, and splitting it again would need a dictionary.',
};

const unscored = (entry) => entry.expect?.outOfScope || entry.expect?.arguable;

export function* variants(corpus) {
  for (const entry of corpus) {
    if (unscored(entry)) continue;
    for (const [name, { harmless, apply }] of Object.entries(TRANSFORMS)) {
      if (entry.kind === "legit" && !harmless) continue;
      yield { entry, transform: name, key: `${name}:${entry.id}`, snapshot: apply(entry.snapshot) };
    }
  }
}
