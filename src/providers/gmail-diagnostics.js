import { SELECTORS } from "./gmail.js";
import { LIST_SELECTORS } from "./gmail-list.js";

// Counts of the page elements each Gmail selector matches, plus the extension version. No text, address,
// subject or route is included, so the report can be shared to fix a broken selector. `failedChecks` counts the open
// messages whose check is failing now, `failedChecksSinceLoad` the messages whose check threw since the page loaded;
// each is included only when above zero. `headerChecks` says how many conversations in a row had a header check that
// failed and how the last one failed; it is included only when there are any.
export function gmailDiagnostics(
  document,
  { version, chrome, threadView, unreadableThreads, headerChecks, failedChecks = 0, failedChecksSinceLoad = 0 },
) {
  const selectors = {};
  // The message list's rows and senders too, so a report shows whether the list reader finds them.
  for (const [name, list] of Object.entries({ ...SELECTORS, ...LIST_SELECTORS })) {
    for (const selector of list.split(",").map((part) => part.trim())) {
      selectors[name + " " + selector] = document.querySelectorAll(selector).length;
    }
  }
  return JSON.stringify(
    {
      extension: "Phishing Check for Gmail",
      version,
      ...(chrome && { chrome }),
      threadView,
      unreadableThreads,
      ...(headerChecks?.failed > 0 && { headerChecks }),
      ...(failedChecks > 0 && { failedChecks }),
      ...(failedChecksSinceLoad > 0 && { failedChecksSinceLoad }),
      selectors,
    },
    null,
    2,
  );
}
