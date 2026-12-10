// Patterns that are far stronger together than their parts. Each needs at least two independent findings,
// so no single signal can reach a label through this score part.
const BRAND_CLAIM = new Set([
  "sender-brand-mismatch",
  "sender-lookalike",
  "sender-free-mail",
  "content-brand-claim",
  "sender-own-organization",
  "sender-own-address",
  "sender-mixed-script",
]);
const PAYMENT_TYPES = new Set(["payment", "gift-cards"]);
export const COMBINATION_CAP = 40;

export function combineFindings({
  findings,
  requests = [],
  offDomainSignIn = 0,
  bankChange = false,
  imageOnly = false,
  hiddenText = false,
  relayed = false,
  foreignNotice = null,
  brandOpening = null,
  readerNamed = null,
}) {
  const has = (code) => findings.some((finding) => finding.code === code && finding.points > 0);
  const brandClaim = findings.some(({ code, points }) => BRAND_CLAIM.has(code) && points > 0);
  const linkProblem =
    offDomainSignIn > 0 ||
    findings.some(({ code, points }) => code.startsWith("link-") && code !== "link-forwards" && points > 0);
  const credentials = requests.includes("credentials");
  const combos = [];
  if (credentials && offDomainSignIn > 0) {
    const urgent = has("content-urgency");
    combos.push({
      code: "combo-credential-signin",
      points: urgent ? 40 : 25,
      details: [
        "The message asks for a password or code and has a sign-in link to a site the sender doesn’t own" +
          (urgent ? ", under time pressure." : "."),
      ],
    });
  }
  if (brandClaim && credentials && linkProblem) {
    combos.push({
      code: "combo-brand-credential-link",
      points: 15,
      details: ["The message claims a known organization, asks for credentials and has a link problem."],
    });
  }
  const external = findings.some(({ code, external: other }) => code === "header-reply-to" && other);
  const firstContact = findings.some(({ code }) => code === "sender-first-contact");
  if ((bankChange || requests.some((type) => PAYMENT_TYPES.has(type))) && (external || linkProblem || firstContact)) {
    combos.push({
      code: "combo-payment-context",
      points: 10,
      details: [
        "The message asks for money or a bank-detail change and " +
          (external
            ? "replies go to a different organization."
            : linkProblem
              ? "has a link problem."
              : "comes from a sender domain that hasn’t written before."),
      ],
    });
  }
  // Invoice fraud inside a real conversation: a look-alike of an earlier participant asks for money.
  const threadLookalike = findings.some(
    ({ code, resembles }) => code === "sender-lookalike" && resembles === "earlier-thread-participant",
  );
  if (threadLookalike && (bankChange || requests.some((type) => PAYMENT_TYPES.has(type)))) {
    combos.push({
      code: "combo-thread-lookalike-payment",
      points: 25,
      details: [
        "A sender whose domain imitates an earlier participant in this conversation asks for money or a bank-detail change.",
      ],
    });
  }
  if (firstContact && brandClaim) {
    combos.push({
      code: "combo-new-sender-brand",
      points: 10,
      details: ["A sender domain that hasn’t written before claims a brand or your organisation."],
    });
  }
  if (has("content-callback") && brandClaim) {
    combos.push({
      code: "combo-callback-identity",
      points: 10,
      details: ["A callback request comes with a brand claim the sender address doesn’t support."],
    });
  }
  // A page anyone can publish, next to a lure: a credential request, a brand claim, or a sign-in cue on that link.
  const userPage = findings.find(({ code }) => code === "link-user-content");
  if (userPage) {
    const partners = [credentials, brandClaim, userPage.signIn === true].filter(Boolean).length;
    if (partners > 0) {
      combos.push({
        code: "combo-user-content-lure",
        points: partners > 1 ? 25 : 12,
        details: [
          "A link goes to a page anyone can publish, and the message " +
            [
              credentials && "asks for a password or code",
              brandClaim && "claims an organization it doesn’t send from",
              userPage.signIn === true && "presents that page as a sign-in",
            ]
              .filter(Boolean)
              .join(", ")
              .replace(/, ([^,]*)$/u, " and $1") +
            ".",
        ],
      });
    }
  }
  // A notice about the reader's mailbox that their own mail system did not send: it comes from outside their
  // organisation, uses its name or names their address, and links to a site that belongs to neither side.
  const ownName = has("sender-own-organization") || has("sender-own-address");
  if (
    findings.some(({ code }) => code === "content-mailbox-notice") &&
    foreignNotice &&
    (ownName || foreignNotice.namesReader)
  ) {
    combos.push({
      code: "combo-mailbox-notice",
      points: 25,
      details: [
        `A notice about your mailbox comes from ${foreignNotice.from}, outside your organisation, ` +
          (ownName ? "under your organisation’s name" : "and names your address") +
          `, and its link goes to ${foreignNotice.to}, a site that is neither the sender’s nor yours.`,
      ],
    });
  }
  // A message that presents itself as a brand in its opening lines, from a sender that brand doesn't own, whose link
  // asks the reader to act on a site that belongs to neither. The brand name alone adds nothing. A sign-in link already
  // scored as leading away from that claimed brand is the same evidence, so it is not counted twice.
  if (
    brandOpening &&
    !findings.some(
      ({ code, brand, points }) => code === "link-unrelated-login" && brand === brandOpening.brand && points > 0,
    )
  ) {
    combos.push({
      code: "combo-brand-opening-link",
      points: 25,
      details: [
        `The message opens by naming ${brandOpening.brand}, but it comes from ${brandOpening.from}, and a link asking you to act goes to ${brandOpening.to}, a site that is neither the sender’s nor ${brandOpening.brand}’s.`,
      ],
    });
  }
  // A message that addresses the reader by their email address, from outside, with a link to an unrelated site. The
  // two combinations above read the same opening and the same link, so this one is not counted on top of them.
  if (
    readerNamed &&
    !combos.some(({ code }) => code === "combo-mailbox-notice" || code === "combo-brand-opening-link")
  ) {
    combos.push({
      code: "combo-reader-named-link",
      points: 25,
      details: [
        `The message addresses you by your email address, but it comes from ${readerNamed.from}, outside your organisation, and its link goes to ${readerNamed.to}, a site that is neither the sender’s nor yours.`,
      ],
    });
  }
  // The platform is genuine and adds nothing alone; a sensitive request or callback in text a third party wrote does.
  if (relayed && findings.some(({ code }) => code === "sender-relay-platform")) {
    combos.push({
      code: "combo-relayed-request",
      points: 10,
      details: [
        "A genuine service delivered a request for sensitive details, a payment by gift card or new bank details, or a callback, written by one of its users.",
      ],
    });
  }
  const scored = findings.some(({ points }) => points > 0);
  if (imageOnly && scored) {
    combos.push({
      code: "combo-image-only",
      points: 10,
      details: [
        "The message is mostly images, which hides its wording from checks, and something else in it is suspicious.",
      ],
    });
  }
  if (hiddenText && (brandClaim || requests.length > 0)) {
    combos.push({
      code: "combo-hidden-text",
      points: 10,
      details: ["The message hides part of its text and also claims a brand or asks for something sensitive."],
    });
  }
  return combos;
}
