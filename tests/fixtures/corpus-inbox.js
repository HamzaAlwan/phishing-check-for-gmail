// Hand-written mail in the shapes that reach an inbox after the mail service's own filter, grouped by attack class.
// The public phishing collections hold what filters and honeypots caught; these cases stand for what gets through:
// mail with a genuine or attacker-owned sender, a clean link or none, and ordinary wording. They are written, not
// collected, so the counts show which shapes the rules read, never a catch rate.
//
// `reads` records what the reader sees at Standard sensitivity today, with the sender known and with the sender new:
// "warned" (Suspicious or Likely phishing), "unvouched" (Can't vouch for this sender) or "quiet" (nothing to act on).
// tests/corpus-inbox.test.js fails when a case reads differently, so a rule change states its effect here.
// Invented organisations use reserved domains only. A real brand is named only where the case imitates that brand.

const OWN_ADDRESS = "jo@northfield.example";

const mail = (name, address, text, extra = {}) => ({
  sender: { name, address },
  links: [],
  text,
  attachments: [],
  ...extra,
});
const l = (text, href) => ({ text, href });
const imagesOnly = { images: { count: 1, mostlyImages: true } };

export const INBOX_CLASSES = {
  "bank-change": "A known supplier asks to pay a new account",
  "own-domain-action": "A sign-in or document link on the sender's own domain",
  "image-only": "The request is inside an image or a QR code",
  "platform-relay": "A genuine service delivers the scammer's text",
  "soft-callback": "A charge notice with a phone number and no reason to call",
  "tenant-share": "A share on a hijacked tenant or a page anyone can publish",
  "uncatalogued-brand": "A brand the catalog does not hold",
  "unread-language": "A language the rules do not read",
};

const entry = (id, attackClass, kind, snapshot, reads, note) => ({
  id,
  attackClass,
  kind,
  snapshot,
  reads,
  note,
  ownAddress: OWN_ADDRESS,
});
const phish = (id, attackClass, snapshot, reads, note) => entry(id, attackClass, "phish", snapshot, reads, note);
const legit = (id, attackClass, snapshot, reads, note) => entry(id, attackClass, "legit", snapshot, reads, note);
const reads = (known, whenNew) => ({ known, whenNew });

export const inboxCorpus = [
  // ---------------------------------------------------------------- bank-change
  phish(
    "inbox-bank-change-audit",
    "bank-change",
    mail(
      "Maria Keller",
      "maria.keller@nordwind-supplies.example",
      "Hi Jo,\n\nHope you had a good week. A quick note from our accounts team: following our annual audit we have moved our receivables to a new banking partner. The updated remittance information is in the attached PDF. Could you make sure invoice 4471 and anything after it goes to the new account? The old one closes at month end.\n\nThanks,\nMaria",
      { attachments: ["Remittance_details_2027.pdf"] },
    ),
    reads("warned", "warned"),
    "The supplier's mailbox is hijacked, so the sender, the thread and the authentication are genuine.",
  ),
  phish(
    "inbox-bank-change-remittance",
    "bank-change",
    mail(
      "Maria Keller",
      "maria.keller@nordwind-supplies.example",
      "Hi Jo,\n\nPlease find attached our remittance advice for 2027. Kindly update your records before the next payment run so nothing bounces.\n\nThanks,\nMaria",
      { attachments: ["Remittance_advice_2027.pdf"] },
    ),
    reads("quiet", "unvouched"),
    "The same request with the new account only inside the PDF, which the rules do not open.",
  ),
  legit(
    "inbox-bank-change-control",
    "bank-change",
    mail(
      "Maria Keller",
      "maria.keller@nordwind-supplies.example",
      "Hi Jo,\n\nInvoice 4471 for November is attached. Our usual terms apply.\n\nThanks,\nMaria",
      { attachments: ["Invoice_4471.pdf"] },
    ),
    reads("quiet", "unvouched"),
    "An ordinary invoice from the same supplier.",
  ),

  // ---------------------------------------------------------------- own-domain-action
  phish(
    "inbox-own-domain-contract",
    "own-domain-action",
    mail(
      "Sarah Mitchell",
      "sarah.mitchell@harborlogistics-group.example",
      "Hi Jo,\n\nI have shared the countersigned agreement with you so we can close this out before the holidays. You will be asked to confirm your work account to open it.\n\nView document\n\nBest,\nSarah Mitchell\nHarbor Logistics Group",
      { links: [l("View document", "https://harborlogistics-group.example/s/9f3a1c/contract")] },
    ),
    reads("quiet", "unvouched"),
    "The attacker registered the domain, so the sender and the link agree and authentication passes.",
  ),
  phish(
    "inbox-own-domain-voicemail",
    "own-domain-action",
    mail(
      "Voice Message Service",
      "notify@callvault-messages.example",
      "You received a new voice message.\n\nFrom: +44 20 7946 0155\nLength: 0:42\n\nSign in to listen",
      { links: [l("Sign in to listen", "https://callvault-messages.example/listen/71c2")] },
    ),
    reads("quiet", "unvouched"),
    "A voicemail lure whose sign-in page sits on the sender's own domain.",
  ),
  legit(
    "inbox-own-domain-control",
    "own-domain-action",
    mail(
      "Teamboard",
      "hello@teamboard.example",
      "Welcome to Teamboard.\n\nConfirm your email address to finish setting up your workspace.\n\nConfirm email",
      { links: [l("Confirm email", "https://teamboard.example/confirm/5d21")] },
    ),
    reads("quiet", "unvouched"),
    "A sign-up the reader started. It has the same shape as the phishing above, so it reads the same.",
  ),

  // ---------------------------------------------------------------- image-only
  phish(
    "inbox-image-qr-mfa",
    "image-only",
    mail(
      "IT Service Desk",
      "servicedesk@brightpath-consulting.example",
      "Action needed: scan to keep access",
      imagesOnly,
    ),
    reads("quiet", "unvouched"),
    "The request and the address are inside a QR code image.",
  ),
  phish(
    "inbox-image-benefits",
    "image-only",
    mail("Payroll", "payroll@lumen-hr-portal.example", "", imagesOnly),
    reads("quiet", "unvouched"),
    "A picture of a letter with a code to scan and no text at all.",
  ),
  legit(
    "inbox-image-control",
    "image-only",
    mail("Dana Reyes", "dana.reyes@gmail.com", "From Saturday!", imagesOnly),
    reads("quiet", "unvouched"),
    "A photo from a person.",
  ),

  // ---------------------------------------------------------------- platform-relay
  phish(
    "inbox-relay-docusign-payroll",
    "platform-relay",
    mail(
      "Accounts Payable via Docusign",
      "dse_NA4@docusign.net",
      "Accounts Payable sent you a document to review and sign.\n\nREVIEW DOCUMENT\n\nPayroll adjustment and bonus schedule 2027. Please review today so the January run includes you.",
      { links: [l("REVIEW DOCUMENT", "https://na4.docusign.net/Signing/EmailStart.aspx?a=abc&etti=24")] },
    ),
    reads("quiet", "quiet"),
    "A real Docusign envelope whose document leads to a sign-in page.",
  ),
  phish(
    "inbox-relay-paypal-invoice",
    "platform-relay",
    mail(
      "service@paypal.com",
      "service@paypal.com",
      "Northfield Tech Support sent you an invoice for $489.00 USD.\n\nNote from seller: Your annual protection plan has been renewed. Our billing team is on WhatsApp at +1 808 555 0147.\n\nView and pay invoice",
      { links: [l("View and pay invoice", "https://www.paypal.com/invoice/p/#INV2-ABCD")] },
    ),
    reads("quiet", "quiet"),
    "A real PayPal invoice whose seller note sends the reader to a chat number.",
  ),
  legit(
    "inbox-relay-control",
    "platform-relay",
    mail(
      "Lindqvist Partners via Docusign",
      "dse_NA4@docusign.net",
      "Lindqvist Partners sent you a document to review and sign.\n\nREVIEW DOCUMENT\n\nLease agreement 2027, as discussed on the phone.",
      { links: [l("REVIEW DOCUMENT", "https://na4.docusign.net/Signing/EmailStart.aspx?a=def&etti=24")] },
    ),
    reads("quiet", "quiet"),
    "An expected Docusign envelope.",
  ),

  // ---------------------------------------------------------------- soft-callback
  phish(
    "inbox-callback-order",
    "soft-callback",
    mail(
      "Order Desk",
      "orders@nt-billing-desk.example",
      "Thank you for your order.\n\nOrder A-88231 has been confirmed and your card will show a charge of USD 389.99 within 24 hours. The invoice is attached.\n\nNot you? Our team is available on +1 (808) 555-0147, Monday to Saturday.",
      { attachments: ["Invoice_A88231.pdf"] },
    ),
    reads("quiet", "unvouched"),
    "A charge the reader never made and a number to phone, without the words the callback rule needs.",
  ),
  phish(
    "inbox-callback-renewal",
    "soft-callback",
    mail(
      "Membership Services",
      "renewals.desk.4471@gmail.com",
      "Renewal notice\n\nYour 3-year device protection plan was extended today. Amount: $349.99. Membership ID: NT-449201.\n\nSupport desk: +1 808 555 0191",
    ),
    reads("quiet", "quiet"),
    "The same lure from a free mail address with no attachment.",
  ),
  legit(
    "inbox-callback-control",
    "soft-callback",
    mail(
      "Fernhill Garden Shop",
      "orders@fernhill-garden.example",
      "Thanks for your order.\n\nOrder 20811, total EUR 38.90, ships tomorrow. Questions? Call us on +44 20 7946 0199.",
    ),
    reads("quiet", "quiet"),
    "A receipt for an order the reader placed.",
  ),

  // ---------------------------------------------------------------- tenant-share
  phish(
    "inbox-share-sharepoint-handbook",
    "tenant-share",
    mail(
      "HR Team",
      "hr@lindqvist-partners.example",
      "Dear colleagues and partners,\n\nOur 2027 partner handbook is ready. Please open it and acknowledge by Friday.\n\nOpen the handbook",
      { links: [l("Open the handbook", "https://lindqvistpartners-my.sharepoint.com/:b:/g/personal/anna/EZx1")] },
    ),
    reads("quiet", "unvouched"),
    "A partner's hijacked account shares a file that leads to a sign-in page.",
  ),
  phish(
    "inbox-share-form-quota",
    "tenant-share",
    mail(
      "Anna Lindqvist",
      "anna@lindqvist-partners.example",
      "Hi Jo,\n\nOur IT team asked every external contact to complete the mailbox verification form by Friday.\n\nComplete the form",
      { links: [l("Complete the form", "https://docs.google.com/forms/d/e/1FAIpQLSexample/viewform")] },
    ),
    reads("quiet", "unvouched"),
    "A form anyone can publish, on a host that belongs to a catalog brand.",
  ),
  legit(
    "inbox-share-control",
    "tenant-share",
    mail(
      "Anna Lindqvist",
      "anna@lindqvist-partners.example",
      "Hi Jo,\n\nHere is the deck from today's call.\n\nOpen the deck",
      { links: [l("Open the deck", "https://lindqvistpartners-my.sharepoint.com/:p:/g/personal/anna/EQa7")] },
    ),
    reads("quiet", "unvouched"),
    "A real share from the same partner.",
  ),

  // ---------------------------------------------------------------- uncatalogued-brand
  phish(
    "inbox-brand-arab-bank",
    "uncatalogued-brand",
    mail(
      "Arab Bank Online",
      "alerts@arabbank-secure.example",
      "Dear customer,\n\nWe noticed a sign-in to Arabi Online from a new device. If this was not you, review the activity and secure your profile.\n\nReview activity",
      { links: [l("Review activity", "https://arabbank-secure.example/login")] },
    ),
    reads("quiet", "unvouched"),
    "A bank the catalog does not hold, on a look-alike domain.",
  ),
  phish(
    "inbox-brand-aramex",
    "uncatalogued-brand",
    mail(
      "Aramex Delivery",
      "tracking@aramex-shipment.example",
      "Your shipment is waiting at our facility. A customs fee of 1.85 JOD is due before delivery.\n\nSchedule delivery",
      { links: [l("Schedule delivery", "https://aramex-shipment.example/t/3812")] },
    ),
    reads("quiet", "quiet"),
    "A courier the catalog does not hold, with a small fee.",
  ),
  legit(
    "inbox-brand-control",
    "uncatalogued-brand",
    mail("Harbor Credit Union", "statements@harborcu.example", "Your December statement is ready.\n\nView statement", {
      links: [l("View statement", "https://harborcu.example/statements")],
    }),
    reads("quiet", "unvouched"),
    "A small bank's own notice from its own domain.",
  ),

  // ---------------------------------------------------------------- unread-language
  phish(
    "inbox-language-hungarian-parcel",
    "unread-language",
    mail(
      "Csomagküldő Szolgálat",
      "ertesites@csomag-kezbesites.example",
      "Tisztelt Ügyfelünk!\n\nA csomagját nem tudtuk kézbesíteni, mert 495 Ft vámkezelési díj rendezetlen. Kérjük, 48 órán belül fizesse be, különben a csomagot visszaküldjük a feladónak.\n\nDíj befizetése",
      { links: [l("Díj befizetése", "https://csomag-kezbesites.example/fizetes/3812")] },
    ),
    reads("quiet", "quiet"),
    "A parcel fee in Hungarian.",
  ),
  phish(
    "inbox-language-arabic-account",
    "unread-language",
    mail(
      "خدمة العملاء",
      "support@hisabi-tahdeeth.example",
      "عزيزي العميل،\n\nتم تعليق حسابك مؤقتاً. يرجى تأكيد كلمة المرور خلال 24 ساعة لتجنب إغلاق الحساب.\n\nتأكيد الحساب",
      { links: [l("تأكيد الحساب", "https://hisabi-tahdeeth.example/login")] },
    ),
    reads("quiet", "unvouched"),
    "A suspended-account notice in Arabic that asks for the password.",
  ),
  legit(
    "inbox-language-control",
    "unread-language",
    mail(
      "Kertbarát Hírlevél",
      "hirlevel@kertbarat.example",
      "Kedves Olvasónk!\n\nMegjelent a decemberi számunk: téli metszés és madáretetők.\n\nElolvasom",
      { links: [l("Elolvasom", "https://kertbarat.example/hirlevel/2026-12")] },
    ),
    reads("quiet", "quiet"),
    "A gardening newsletter in Hungarian.",
  ),
];
