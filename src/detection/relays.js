// Genuine services that deliver text written by their users: invoices with a seller's note, document shares with a
// message, signature requests. Their mail passes every sender check, so only the wording can show a scam. Each sending
// address was checked against a public source (sources in the change's progress notes). Keep the list short and verified.
const RELAY_SENDERS = [
  { name: "PayPal", domain: "paypal.com" },
  { name: "Docusign", domain: "docusign.net" },
  { name: "Google Drive", pattern: /^drive-shares-(?:dm-)?noreply@google\.com$/u },
  { name: "QuickBooks", addresses: ["quickbooks@notification.intuit.com", "qbo@intuit.com"] },
  // Only the invoice address: the rest of messaging.squareup.com carries Square's own receipts and account mail.
  { name: "Square", addresses: ["invoicing@messaging.squareup.com"] },
  { name: "SharePoint", addresses: ["no-reply@sharepointonline.com"] },
];

export function relayPlatform(address) {
  const value = String(address ?? "")
    .trim()
    .toLowerCase();
  const at = value.lastIndexOf("@");
  if (at < 1) return null;
  const host = value.slice(at + 1);
  return (
    RELAY_SENDERS.find(
      ({ domain, pattern, addresses }) =>
        (domain && (host === domain || host.endsWith("." + domain))) ||
        pattern?.test(value) ||
        addresses?.includes(value),
    ) ?? null
  );
}
