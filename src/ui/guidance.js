import {
  LABELS,
  UNVOUCHED_LABEL,
  displayRiskLabel,
  isChecked,
  isWarning,
  riskLabel,
  sensitivities,
  shownLabel,
} from "../settings.js";
import {
  HIDDEN_TEXT_NOTE,
  IMAGE_NOTE,
  LINKS_UNAVAILABLE,
  SENDER_UNAVAILABLE,
  analyzeMessage,
} from "../detection/analyze.js";

export const GROUP_ORDER = [
  { id: "sender", title: "Sender", prefix: "sender-" },
  { id: "links", title: "Links", prefix: "link-" },
  { id: "wording", title: "Wording", prefix: "content-" },
  { id: "files", title: "Files", prefix: "attachment-" },
  { id: "authentication", title: "Authentication", prefix: "header-" },
  { id: "combination", title: "Combined signals", prefix: "combo-" },
];

const WHY = {
  "sender-brand-mismatch": "Anyone can type any name into the From line. The address shows who really sent it.",
  "sender-free-mail": "A free mailbox is presenting itself as that organization.",
  "sender-lookalike": "A domain one or two characters away from a real one is made to pass a quick glance.",
  "sender-own-address": "The display name shows your own address, a trick to make the message look internal.",
  "sender-own-organization": "The display name uses your organisation’s name, but the address is outside it.",
  "sender-first-contact": "This device hasn’t seen mail from this domain before. On its own that is normal.",
  "sender-first-contact-address":
    "This device hasn’t seen mail from this address before. Anyone can open an account on a free mail service.",
  "sender-brand-regional":
    "The sender uses a known organization’s name on a country domain this check doesn’t list. Many are the organization’s own sites.",
  "sender-name-address":
    "Many mail apps show only the name, so an address typed into the name can pass for the real sender. The address after it is who sent the message.",
  "sender-relay-platform":
    "The sender is genuine, the content was written by someone else. Services like this deliver invoices, shares and signature requests that anyone can write, so only the wording can show a scam.",
  "sender-mixed-script":
    "Some Cyrillic and Greek letters look exactly like Latin ones. Real names keep to one alphabet, so a mix is made to pass for another name.",
  "sender-name-mixed-script":
    "Genuine senders write their name in one alphabet. Letters from another alphabet that look the same are used to get a known name past filters.",
  "content-mixed-script":
    "Genuine mail writes each word in one alphabet. Swapping in look-alike letters from another alphabet hides words such as “password” from filters while they still read normally.",
  "link-mixed-script":
    "Some Cyrillic and Greek letters look exactly like Latin ones. Real names keep to one alphabet, so a mix is made to pass for another site.",
  "link-file-download":
    "The file type can run a program, the same risk as an attached program file. Organizations rarely send software by email link.",
  "link-file-disguised":
    "A document link that leads to a program or a web-page file is a common way to deliver malware or a fake sign-in page.",
  "link-forwards":
    "The link starts on one site and carries the address of another, so it can forward you somewhere its first part doesn’t suggest. Sign-in and share links often do this harmlessly.",
  "link-user-content":
    "Anyone can publish a page here for free. Many are genuine projects, forms and surveys, so this adds nothing on its own.",
  "link-domain-mismatch":
    "The page that opens is not the one the text promises, so a login there may reach someone else.",
  "link-own-domain-mismatch":
    "The link shows the sender’s own domain but goes elsewhere. Often an unlisted click tracker, sometimes a disguise.",
  "link-lookalike": "An address made to pass a quick glance is a common way to collect passwords.",
  "link-brand-regional":
    "The message claims an organization and links to that name on a country domain this check doesn’t list.",
  "link-shortener": "The link goes through a shortener, so the final destination is hidden.",
  "link-tracked": "The link goes through an email click tracker, so its final destination is hidden.",
  "link-ip-address": "Organizations link to named sites. A bare number hides who runs the page.",
  "link-unusual-suffix": "The link uses a suffix this check treats as unusual.",
  "link-random-domain": "The link domain looks machine-generated.",
  "link-unrelated-login": "A password typed there goes to whoever runs that site, not to the organization named.",
  "content-urgency": "Pressure to act fast is meant to stop you checking first.",
  "content-sensitive-request":
    "Organizations you deal with rarely ask for passwords, codes or payment details by email.",
  "content-greeting": "Services you have an account with usually use your name. On its own this is weak.",
  "content-image-only":
    "Text inside images can’t be read by these checks, so a picture-only email can hide its real message. Scan QR codes only if you trust the sender.",
  "content-hidden-text":
    "Text styled to be invisible is a trick to fool filters. Some newsletters hide a short preview line the same way.",
  "content-callback":
    "Callback scams claim a charge and ask you to phone them, where someone talks you into paying or installing software.",
  "content-brand-claim": "Mail from an organization normally comes from that organization’s own domain.",
  "content-mailbox-notice":
    "Your own mail system does send notices like this, so on its own this adds nothing. It counts only with signs that the notice came from somewhere else.",
  "attachment-risky-type": "The filename uses a type that can run or hide a program.",
  "attachment-macro": "Macros can run code on your computer once you enable them.",
  "attachment-legacy-office":
    "Older binary Office formats can run macros. They are still common, so this weighs less than a macro-enabled file.",
  "attachment-archive-claim": "A password-protected archive can’t be scanned for malware on the way in.",
  "combo-credential-signin":
    "Asking for a password next to a sign-in link to someone else’s site is the classic credential-theft pattern.",
  "combo-brand-credential-link":
    "A brand claim, a credential request and a link problem together are a typical impersonation lure.",
  "combo-payment-context":
    "Payment requests are common, but together with a different reply address or a link problem they match invoice fraud.",
  "combo-image-only":
    "Picture-only emails hide their wording from checks; with another warning sign that is a common lure shape.",
  "combo-hidden-text": "Hidden text next to a brand claim or a sensitive request is a common way to slip past filters.",
  "combo-thread-lookalike-payment":
    "Scammers reply inside a real invoice thread from a domain one letter away and ask for a payment or new bank details.",
  "combo-new-sender-brand":
    "A first-time sender that claims a brand or your organisation is a common impersonation pattern.",
  "combo-relayed-request":
    "Scammers send invoices, shares and signature requests through real services so the mail passes every sender check; the request inside is theirs.",
  "combo-user-content-lure":
    "Anyone can publish here, which is why sign-in pages that collect passwords are often hosted on these platforms.",
  "combo-callback-identity": "A callback request from a sender that falsely claims a brand is a common support scam.",
  "gmail-alert":
    "Gmail’s notice is separate from this check, which reads the message on its own. A message in Spam is not always phishing.",
  "gmail-danger-alert":
    "Gmail’s own filters warn about this message. They see things this check can’t, such as reports from other people, though they sometimes warn about genuine mail too.",
  "combo-mailbox-notice":
    "Your mail system’s notices come from your own organisation or your mail provider and send you to their own sign-in. A notice from elsewhere that links to an unrelated site is a common way to collect mailbox passwords.",
  "combo-brand-opening-link":
    "Mail from a company comes from that company’s own domain and sends you to its own site. A message that only names the company in its opening, from somewhere else, and asks you to act on an unrelated site is a common way to collect payment details and passwords.",
  "combo-reader-named-link":
    "A sender that knows you uses your name. Mass phishing has only your address, so it puts the address where a name would be, and its link leads to a site that has nothing to do with the sender.",
  "header-reply-to":
    "A different reply address can be legitimate. Check where replies will go before sharing sensitive information.",
  "header-other-domain":
    "Gmail marks such mail with “via” beside the sender. Newsletters and shops often send through a mailing service, but an impersonator can pass these checks for their own domain too. Judge the message by its sender address and links, not by the passing results.",
  "header-spf":
    "SPF checks whether the sending server may send mail for the sender’s domain. A failure can mean a forged sender, though forwarded mail and mailing lists can also fail.",
  "header-dkim":
    "DKIM checks the sending domain’s signature. A failure can mean the email was forged or changed on the way, though forwarded mail and mailing lists can also fail.",
  "header-dmarc":
    "DMARC checks that the From address matches a domain that passed SPF or DKIM. A failure can mean a forged sender, though forwarded mail and mailing lists can also fail.",
};

// Two or three words per finding, for the line that folds weaker signs together.
const SHORT = {
  "sender-brand-mismatch": "name claims an organization",
  "sender-free-mail": "free mailbox",
  "sender-lookalike": "look-alike sender",
  "sender-own-address": "your address as the name",
  "sender-own-organization": "your organisation’s name",
  "sender-first-contact": "first message from this domain",
  "sender-first-contact-address": "first message from this address",
  "sender-brand-regional": "unlisted country domain",
  "sender-name-address": "another address in the name",
  "sender-relay-platform": "genuine service, third-party text",
  "sender-mixed-script": "mixed-alphabet sender",
  "link-mixed-script": "mixed-alphabet link",
  "sender-name-mixed-script": "mixed-alphabet sender name",
  "content-mixed-script": "mixed-alphabet words",
  "link-user-content": "page anyone can publish",
  "link-forwards": "link forwards elsewhere",
  "link-file-download": "program file link",
  "link-file-disguised": "document link to a risky file",
  "link-domain-mismatch": "link text differs from destination",
  "link-own-domain-mismatch": "link leaves the sender’s domain",
  "link-lookalike": "look-alike link",
  "link-brand-regional": "unlisted country link",
  "link-shortener": "shortened link",
  "link-tracked": "tracked link",
  "link-ip-address": "numeric link address",
  "link-unusual-suffix": "unusual link suffix",
  "link-random-domain": "random-looking link domain",
  "link-unrelated-login": "sign-in link elsewhere",
  "content-urgency": "urgent wording",
  "content-sensitive-request": "sensitive request",
  "content-greeting": "generic greeting",
  "content-image-only": "mostly images",
  "content-hidden-text": "hidden text",
  "content-callback": "callback request",
  "content-brand-claim": "organization claim",
  "content-mailbox-notice": "mailbox notice wording",
  "attachment-risky-type": "risky file type",
  "attachment-macro": "macro document",
  "attachment-legacy-office": "older Office file",
  "attachment-archive-claim": "protected archive",
  "header-reply-to": "different reply address",
  "header-other-domain": "passed for another domain",
  "gmail-alert": "Gmail notice",
  "gmail-danger-alert": "Gmail’s own warning",
  "header-spf": "SPF failed",
  "header-dkim": "DKIM failed",
  "header-dmarc": "DMARC failed",
};
export function shortName(code) {
  return SHORT[code] ?? (code.startsWith("combo-") ? "combined signals" : "other rule");
}
// Said once under the advice of every warning, so opening the email does not itself feel like the mistake.
const REASSURANCE = "Reading this message is not the risk. Its links, attachments and replies are.";
// A long warning folds findings under this many points into one line.
const WEAK_POINTS = 10;
const FOLD_AFTER = 4;

// Advice tied to findings, most important first. `covers` names generic advice it makes redundant.
const SPECIFIC_ACTIONS = [
  {
    id: "callback",
    text: "Don’t call the number in this message. Use the number on your card, statement or the company’s official site.",
    covers: ["verify"],
    when: (codes) => codes.has("content-callback"),
  },
  {
    id: "pay-verify",
    text: "Before paying or changing bank details, confirm through a phone number or contact you already had, not one in this message.",
    covers: ["verify"],
    when: (codes, requests) => requests.has("payment") || requests.has("gift-cards") || requests.has("bank-change"),
  },
  {
    id: "sign-in",
    text: "To sign in, type the site’s address yourself or use a bookmark. Don’t use the link in this message.",
    covers: [],
    when: (codes, requests) =>
      requests.has("credentials") ||
      [
        "link-unrelated-login",
        "link-lookalike",
        "link-mixed-script",
        "combo-credential-signin",
        "combo-brand-credential-link",
        "combo-mailbox-notice",
        "combo-brand-opening-link",
        "combo-reader-named-link",
      ].some((code) => codes.has(code)),
  },
  {
    id: "attachment",
    text: "Don’t open the attachment, and don’t enable editing, content or macros if it asks.",
    covers: ["avoid"],
    when: (codes) =>
      ["attachment-risky-type", "attachment-macro", "attachment-legacy-office", "attachment-archive-claim"].some(
        (code) => codes.has(code),
      ),
  },
];

function adviceFor(findings, { report }) {
  const scored = findings.filter(({ points }) => points > 0);
  const codes = new Set(scored.map(({ code }) => code));
  const requests = new Set(
    scored.flatMap(({ requests: types = [], bankChange }) => [...types, ...(bankChange ? ["bank-change"] : [])]),
  );
  const specific = SPECIFIC_ACTIONS.filter(({ when }) => when(codes, requests));
  const covered = new Set(specific.flatMap(({ covers }) => covers));
  const lines = [...specific, ...RESULT_ACTIONS.filter(({ id }) => id !== "report" && !covered.has(id))]
    .slice(0, 3)
    .map(({ id, text }) => ({ id, text }));
  return report ? [...lines, RESULT_ACTIONS.find(({ id }) => id === "report")] : lines.slice(0, 2);
}

export const RESULT_ACTIONS = [
  { id: "avoid", text: "Do not open links or attachments in this message." },
  { id: "verify", text: "Confirm the sender through a phone number or site you already use." },
  { id: "report", text: "In Gmail, open the message menu and choose Report phishing." },
];

export function whyFor(code) {
  return WHY[code] ?? "This rule matched the visible message.";
}

// Computed from the rules, so the teaching text can't drift from the weights.
const IP_EXAMPLE = {
  sender: { name: "Sam", address: "sam@neutral.example" },
  links: [{ text: "Read the notes", href: "http://192.0.2.10/guide" }],
  text: "",
  attachments: [],
};
const spoken = (label) => (label === LABELS.safe ? "it stays below a warning" : `that label is ${label}`);

export function sensitivityExample(level) {
  const score = analyzeMessage(IP_EXAMPLE).score;
  const name = sensitivities[level]?.name ?? sensitivities.standard.name;
  const text = `An IP-address link scores ${score}. At ${name} ${spoken(riskLabel(score, level))}.`;
  const high = "High warns on weaker single signs and will produce more false alarms.";
  return level === "high" ? `${text} ${high}` : `${text} At High ${spoken(riskLabel(score, "high"))}. ${high}`;
}

// A finding sits in the group its code starts with, except where the code says how it was found, not what it is
// about: a differing Reply-To comes from the headers but is about the sender, and scores with the sender; so does
// Gmail's own notice box on the message.
const GROUP_OF = { "header-reply-to": "sender", "gmail-alert": "sender", "gmail-danger-alert": "sender" };

export function groupOf(code) {
  return GROUP_OF[code] ?? GROUP_ORDER.find(({ prefix }) => code.startsWith(prefix))?.id;
}

function groupFindings(findings) {
  return GROUP_ORDER.map((group) => ({
    id: group.id,
    title: group.title,
    items: findings
      .filter((finding) => groupOf(finding.code) === group.id)
      .map((finding) => ({
        code: finding.code,
        points: finding.points,
        details: finding.details,
        why: whyFor(finding.code),
      })),
  })).filter((group) => group.items.length > 0);
}

// Coverage notes shown beside the label, most important first; the rest stay in the details.
const SUMMARY_NOTES = [SENDER_UNAVAILABLE, LINKS_UNAVAILABLE, IMAGE_NOTE, HIDDEN_TEXT_NOTE];

export { displayRiskLabel };

// The reason a warning gives first: the two highest-scoring findings, in their own words.
function topFindings(findings) {
  return findings
    .filter(({ points }) => points > 0)
    .map((finding, index) => ({ finding, index }))
    .sort((a, b) => b.finding.points - a.finding.points || a.index - b.index)
    .slice(0, 2)
    .map(({ finding }) => finding);
}

// A low result is only reassuring when the check could see the message: without the sender address, or while the
// page health check says Gmail can't be read, it is shown as not fully checked instead.
export const PARTIAL_LABEL = "Not fully checked";
function isPartial(result, { healthBroken = false } = {}) {
  return (
    isChecked(result) &&
    result.label === LABELS.safe &&
    (healthBroken || (result.coverage ?? []).includes(SENDER_UNAVAILABLE))
  );
}
// The label a surface counts and shows: a partial low result counts as unable to check.
export function presentedLabel(result, options = {}) {
  return isPartial(result, options) ? LABELS.unable : (shownLabel(result) ?? "Not checked");
}

// Said with every result that carries no warning, where the reader asks for it (the popup, opened details): what the
// rules never read, so the absence of a warning is not taken for a clean bill.
export const NOT_CHECKED = "Not checked: attachment contents, the pages behind links, and text inside images.";

const UNVOUCHED_ADVICE =
  "If it asks you to sign in, pay or share something, confirm it through a site or phone number you already use.";

const UNVOUCHED_REASONS = {
  action: "a link that asks you to sign in or open something",
  attachment: "an attachment",
  images: "its text inside images",
  weak: "a weak warning sign",
};

function unvouchedReason({ reason, site, moreSites }) {
  if (UNVOUCHED_REASONS[reason]) return UNVOUCHED_REASONS[reason];
  return moreSites > 0 ? `links to ${site} and ${moreSites} more` : `a link to ${site}`;
}

function presentUnvouched(unvouched) {
  return {
    note: `First message from ${unvouched.sender}, with ${unvouchedReason(unvouched)}.`,
    advice: UNVOUCHED_ADVICE,
  };
}

// How each SPF, DKIM and DMARC result is written, in the summary and in the results row.
export const AUTH_STATUS_LABELS = {
  pass: "Pass",
  fail: "Fail",
  softfail: "Soft fail",
  neutral: "Neutral",
  none: "None",
  policy: "Policy",
  temperror: "Temporary error",
  permerror: "Permanent error",
  hardfail: "Hard fail",
  unavailable: "Unavailable",
};

// One sentence for a full set of read results: "passed", or only the checks that did not pass.
// A pass must never reassure, with or without a warning: a scammer's own domain passes too, and a bare "passed" on
// phishing the rules miss reads as an all-clear. So it repeats the results row's own caution.
const AUTH_PASSED = "Authentication passed, but that alone does not make an email safe.";
function authResultSentence(authentication) {
  const methods = authentication?.methods ?? [];
  if (!methods.length) return "";
  const failed = methods.filter(({ status }) => status !== "pass");
  if (!failed.length) return AUTH_PASSED;
  return (
    "Authentication did not pass: " +
    failed.map(({ method, status }) => method.toUpperCase() + " " + AUTH_STATUS_LABELS[status]).join(", ") +
    "."
  );
}

export function presentResult(
  result,
  { sensitivity = "standard", sender = null, chips = [], healthBroken = false, flaggedLinks = 0 } = {},
) {
  if (isPartial(result, { healthBroken })) {
    return {
      ...presentResult({ ...result, label: LABELS.unable }, { sensitivity, sender, chips }),
      risk: "not-checked",
      label: PARTIAL_LABEL,
      displayLabel: PARTIAL_LABEL,
      score: "",
      collapsed: true,
      expandable: true,
      partial: true,
    };
  }
  const checked = isChecked(result);
  const label = result?.label ?? "Not checked";
  const risky = isWarning(label);
  const isUnvouched = checked && shownLabel(result) === UNVOUCHED_LABEL;
  const level = sensitivities[sensitivity] ?? sensitivities.standard;
  const findings = result?.findings ?? [];
  const unverified = result?.unverifiedLinkCount ?? 0;
  const authentication = result?.authentication ?? null;
  const authResult = authResultSentence(authentication);
  const otherDomain = findings.find(({ code }) => code === "header-other-domain");
  const authPrompt = !checked
    ? ""
    : !authentication
      ? "Authentication was not checked."
      : authentication.binding === "weak"
        ? "Imported headers are informational."
        : authentication.methods.every(({ status }) => status === "unavailable")
          ? authentication.context === "unavailable"
            ? "Authentication unavailable: no single Gmail report was found for this message."
            : "Authentication results unavailable."
          : otherDomain?.domains?.length && otherDomain.fromDomain
            ? `Authentication passed for ${otherDomain.domains.join(" and ")}, not for ${otherDomain.fromDomain}.`
            : authentication.methods.some(({ status }) => status === "unavailable")
              ? "Some authentication results unavailable."
              : authResult;
  const fold = risky && findings.length > FOLD_AFTER ? findings.filter(({ points }) => points < WEAK_POINTS) : [];
  const shown = findings.filter((finding) => !fold.includes(finding));
  return {
    risk: isUnvouched ? "unvouched" : label.toLowerCase().replaceAll(" ", "-"),
    isWarning: risky,
    label,
    displayLabel: isUnvouched ? UNVOUCHED_LABEL : displayRiskLabel(label),
    unvouched: isUnvouched ? presentUnvouched(result.unvouched) : null,
    coverageNote: SUMMARY_NOTES.map((note) => result?.coverage?.find((text) => text === note)).find(Boolean) ?? "",
    // A low result above links that ask before opening says so beside the label.
    flaggedNote:
      checked && label === LABELS.safe && flaggedLinks > 0
        ? flaggedLinks === 1
          ? "1 link asks before opening"
          : `${flaggedLinks} links ask before opening`
        : "",
    linkCoverage:
      unverified === 0
        ? ""
        : unverified === 1
          ? "Link destination unverified"
          : `${unverified} link destinations unverified`,
    // A score of 0 beside a result without a warning reads as "safe", so only a score with something behind it shows.
    score: checked && (risky || result.score > 0) ? result.score + " / 100" : "",
    scoreParts: result?.scoreParts ?? null,
    collapsed: checked && label === LABELS.safe,
    expandable: checked && (risky || label === LABELS.safe),
    scaleCaption: "Higher means more risk",
    cuts: { suspicious: level.suspicious, likely: level.likely },
    coverage: result?.coverage ?? [],
    emptyRules: checked && findings.length === 0 && (result.coverage?.length ?? 0) === 0,
    limits: checked && !risky ? NOT_CHECKED : "",
    groups: groupFindings(shown),
    weak: fold.length
      ? {
          count: fold.length,
          points: fold.reduce((total, { points }) => total + points, 0),
          names: [...new Set(fold.map(({ code }) => shortName(code)))],
        }
      : null,
    reassurance: risky ? REASSURANCE : "",
    why: risky ? topFindings(findings).map(({ code, details }) => ({ code, text: details[0] ?? "" })) : [],
    trust: result?.trust ?? null,
    authentication,
    authPrompt,
    // The sentence restates the SPF, DKIM and DMARC row, so a view that shows the row leaves it out.
    authPromptRepeatsRow: Boolean(authPrompt) && authPrompt === authResult,
    actions: risky
      ? adviceFor(findings, { report: true })
      : !checked && findings.some(({ points }) => points > 0)
        ? adviceFor(findings, { report: false })
        : [],
    sender: sender?.address ? { name: sender.name ?? "", address: sender.address } : null,
    chips,
  };
}

// How a count of each label reads in the thread summary; the other labels read as themselves, in lower case.
const COUNT_NAMES = {
  [UNVOUCHED_LABEL]: (count) => (count === 1 ? "new sender" : "new senders"),
};

// One entry per label present in a thread that has something to show, worst first: { label, count, text }. Messages
// without a warning are not counted: their banner stays out of the page (src/session/silence.js), and a count of
// them would read as an all-clear.
export function threadCounts(labels) {
  if (!Array.isArray(labels) || labels.length < 2) return [];
  const counts = new Map();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  const order = [LABELS.likely, LABELS.suspicious, LABELS.unable, UNVOUCHED_LABEL, "Not checked"];
  return order
    .filter((label) => counts.has(label))
    .map((label) => {
      const count = counts.get(label);
      const name = COUNT_NAMES[label]?.(count) ?? label.toLowerCase();
      return { label, count, text: count + " " + name };
    });
}

export function threadRollup(labels) {
  return threadCounts(labels)
    .map(({ text }) => text)
    .join(", ");
}

export function badgeFor(labels) {
  const present = new Set(labels ?? []);
  if (present.has(LABELS.likely)) return { level: "likely" };
  if (present.has(LABELS.suspicious)) return { level: "suspicious" };
  return { level: "" };
}

export function itSummary(result, options = {}) {
  if (!isChecked(result)) return "";
  const codes = result.findings.map((finding) => finding.code).join(", ") || "none";
  const auth = result.authentication
    ? result.authentication.methods.map((method) => method.method + " " + method.status).join(", ")
    : "not checked";
  return [
    "Band: " + presentResult(result, options).displayLabel,
    "Score: " + result.score + "/100",
    "Rules: " + codes,
    "Authentication: " + auth,
  ].join("\n");
}
