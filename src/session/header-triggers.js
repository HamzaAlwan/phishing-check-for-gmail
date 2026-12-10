// Targeted header checks: fetch Gmail's original only when the authentication results could change
// the answer. Each trigger is one sentence in Settings; keep the two in step.
import { defaultCatalog } from "../detection/catalog.js";
import { senderDomain } from "../detection/domains.js";
import { isChecked, sensitivities, normalizeSensitivity } from "../settings.js";

// The smallest amount a failed header check adds (an SPF or DKIM failure is 8 points), so a score this close
// below a warning level can cross it once the headers are read.
export const NEAR_THRESHOLD = 8;

export function autoHeaderMode(preferences) {
  if (preferences.mode !== "automatic" || preferences.autoHeaders !== true) return "off";
  return preferences.autoHeadersTargeted === true ? "targeted" : "always";
}

// Why the headers of this checked message are worth fetching, or null when they could not change the result.
export function headerTrigger(result, { address, ownAddress, sensitivity, catalog = defaultCatalog } = {}) {
  if (!isChecked(result)) return null;
  const domain = senderDomain(address);
  if (!domain || domain.isIp) return null;
  const organization = domain.organization;
  // A free-mail address belongs to whoever holds the mailbox, not to the brand that runs the service.
  const freeMail = catalog.freeMail?.has(organization) === true;
  if (!freeMail && catalog.brands.some(({ domains }) => domains.includes(organization))) return "brand";
  const own = senderDomain(ownAddress);
  if (!freeMail && own && !own.isIp && own.organization === organization) return "own";
  if (result.trust) return "trusted";
  if (result.findings?.some(({ code }) => code === "content-sensitive-request")) return "request";
  // A mismatch whose link text names only the sender is cleared once Gmail's report shows DMARC passed for it.
  if (result.findings?.some(({ awaitsHeaders }) => awaitsHeaders === true)) return "sender-named";
  const { suspicious, likely } = sensitivities[normalizeSensitivity(sensitivity)];
  if ([suspicious, likely].some((level) => result.score < level && result.score >= level - NEAR_THRESHOLD))
    return "near";
  return null;
}

// Whether automatic header checks want this message's headers under the current preferences.
export function autoHeaderWanted(preferences, result, context) {
  const mode = autoHeaderMode(preferences);
  if (mode === "always") return true;
  if (mode === "off") return false;
  return headerTrigger(result, { ...context, sensitivity: preferences.sensitivity }) !== null;
}

// How many automatic header checks fetch from Gmail at once. Expanding every message of a long thread then sends a
// few requests at a time instead of one per message at the same instant. A check the user asks for does not wait.
export const AUTO_HEADER_LIMIT = 3;

// Runs at most `limit` tasks at once; the others wait in the order they came. A task whose signal aborts while it
// waits never runs, and its promise rejects with the signal's reason.
export function createLimiter(limit) {
  let running = 0;
  const waiting = [];
  function next() {
    while (running < limit && waiting.length) {
      const entry = waiting.shift();
      entry.signal.removeEventListener("abort", entry.drop);
      running++;
      Promise.resolve()
        .then(entry.task)
        .then(entry.resolve, entry.reject)
        .finally(() => {
          running--;
          next();
        });
    }
  }
  return (task, signal) =>
    new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const entry = { task, signal, resolve, reject };
      entry.drop = () => {
        waiting.splice(waiting.indexOf(entry), 1);
        reject(signal.reason);
      };
      signal.addEventListener("abort", entry.drop, { once: true });
      waiting.push(entry);
      next();
    });
}
