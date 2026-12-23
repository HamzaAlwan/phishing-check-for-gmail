// The address of a new, prefilled GitHub issue about a Gmail page the extension can't read. Opening it hands the text
// to GitHub in the address; the issue is public only once the user submits it. The diagnostics hold no message content
// (src/providers/gmail-diagnostics.js).
const NEW_ISSUE = "https://github.com/HamzaAlwan/phishing-check-for-gmail/issues/new";
// GitHub refuses much longer addresses.
export const MAX_ISSUE_URL = 8000;

const TITLES = {
  unreadable: "Gmail’s page can’t be read",
  headers: "Automatic header checks keep failing in Gmail",
};
const QUESTION = "What did you see, and since when? Please add no email content: this issue is public.\n\n\n";

const address = (kind, details) =>
  NEW_ISSUE + "?" + new URLSearchParams({ title: TITLES[kind] ?? TITLES.unreadable, body: QUESTION + details });

export function issueUrl({ kind, diagnostics }) {
  const compact = JSON.stringify(JSON.parse(diagnostics));
  const full = address(kind, "Diagnostics:\n\n```json\n" + compact + "\n```\n");
  if (full.length <= MAX_ISSUE_URL) return full;
  return address(kind, "Diagnostics: choose Copy diagnostics in the notice and paste them here.\n");
}
