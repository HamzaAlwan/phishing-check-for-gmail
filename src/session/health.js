// Notices when Gmail's page can no longer be read, so a broken selector never looks like a clean result.
// A thread counts as unreadable only when no expanded message yields both a sender address and a body for
// SETTLE_MS after it opened, and only after LOAD_GRACE_MS from page load. FAILED_THREADS different threads
// in a row must fail, with no readable thread between them, before the page is reported as unreadable.
export const LOAD_GRACE_MS = 10_000;
export const SETTLE_MS = 5_000;
export const FAILED_THREADS = 2;

// Header checks can break on their own, while the page can still be read: Gmail's original of a message is a page of
// its own. A failed automatic check only leaves "Authentication was not checked." in the banner, so the notice speaks
// up once the last FAILED_HEADER_THREADS conversations all failed, with no header check that worked between them.
export const FAILED_HEADER_THREADS = 3;
// The outcomes that mean Gmail answered with something the extension can't use. A lost connection, a slow answer and a
// refusal say nothing about Gmail's page, so they neither count nor clear the count.
const HEADER_BREAKS = new Set(["unreadable", "missing-message", "unverified"]);

const NOT_THREADS = new Set(["drafts", "chat", "rooms", "spaces", "settings"]);

export function isThreadView(hash) {
  const value = String(hash ?? "");
  if (!value.startsWith("#") || value.includes("?") || value.includes("compose=")) return false;
  const parts = value.slice(1).split("/");
  return parts.length >= 2 && !NOT_THREADS.has(parts[0]) && /^[A-Za-z0-9]{16,}$/u.test(parts.at(-1));
}

// The notice the page shows (`noticeKind`, painted by src/ui/health-notice.js from content.js):
//
// | Kind       | Title                  | Shown when                                              | Ends when             |
// | ---------- | ---------------------- | ------------------------------------------------------- | --------------------- |
// | null       | (no notice)            | neither below                                           |                       |
// | unreadable | Checks are not running | `broken` (FAILED_THREADS unreadable threads), on a      | a thread can be read  |
// |            |                        | thread view; offers Copy diagnostics                    |                       |
// | reload     | Reload this tab        | the extension context is lost (extension-context.js),  | the tab is reloaded   |
// |            |                        | on any view; wins over `unreadable`; no diagnostics     |                       |
//
// | headers    | Sender authentication  | `headersBroken` (see FAILED_HEADER_THREADS), on a       | a header check works, |
// |            | can’t be checked       | thread view, unless dismissed; offers a report          | or it is dismissed    |
//
// While `reload` shows, the checks that need no extension call go on with the last settings; the controls that need
// the extension (Check headers, Import Gmail headers, Review with AI, the note row) are aria-disabled and point at it.
export function noticeKind(health, { threadView, contextLost }) {
  if (contextLost) return "reload";
  if (!threadView) return null;
  if (health.broken) return "unreadable";
  return health.headersBroken && !health.headersDismissed ? "headers" : null;
}

// One header check that reached its end: `outcome` is "loaded" or an error kind of src/session/check.js.
export function recordHeaderCheck(health, { route, outcome }) {
  if (outcome === "loaded") {
    if (!health.headerFailures?.length) return health;
    return { ...health, headerFailures: [], headersBroken: false, headersDismissed: false };
  }
  const failures = health.headerFailures ?? [];
  if (!HEADER_BREAKS.has(outcome) || !isThreadView(route) || failures.includes(route)) return health;
  const headerFailures = [...failures, route].slice(-FAILED_HEADER_THREADS);
  return {
    ...health,
    headerFailures,
    lastHeaderFailure: outcome,
    headersBroken: headerFailures.length >= FAILED_HEADER_THREADS,
  };
}

// Until the tab is reloaded or a header check works again.
export function dismissHeaderNotice(health) {
  return { ...health, headersDismissed: true };
}

export function createHealth(startedAt) {
  return { startedAt, failures: [], pending: null, broken: false };
}

// The outcome of one message's check, `key` naming the message. `failedChecks` (for the diagnostics) counts the
// messages whose last check threw (analyzeSafely's `failed` result): a message that fails again while failing counts
// once, and one whose check then succeeds no longer counts. Diagnostics only: the health notice says the page cannot be
// read, which a rule crash is not, so it does not make the page broken. At most MAX_FAILING_CHECKS are kept, the
// oldest leaving first, so a long-lived tab does not grow the set.
// `failedChecksSinceLoad` is the total since the page loaded: each key once, the first time it fails (a rescore, a
// success then a new failure, or a release does not change it). The keys already counted are kept in `failedKeysSeen`,
// at most MAX_SEEN_FAILURES, oldest out; a key that left it would count again.
export const MAX_FAILING_CHECKS = 100;
export const MAX_SEEN_FAILURES = 1000;

export function recordCheckOutcome(health, key, failed) {
  const failing = health.failingChecks ?? [];
  if (failing.includes(key) === failed) return health;
  const next = failed ? [...failing, key].slice(-MAX_FAILING_CHECKS) : failing.filter((item) => item !== key);
  const seen = health.failedKeysSeen ?? [];
  const firstFailure = failed && !seen.includes(key);
  return {
    ...health,
    failingChecks: next,
    failedChecks: next.length,
    ...(firstFailure && {
      failedKeysSeen: [...seen, key].slice(-MAX_SEEN_FAILURES),
      failedChecksSinceLoad: (health.failedChecksSinceLoad ?? 0) + 1,
    }),
  };
}

// A released message (content.js `release`) no longer counts under any of its keys: its banner's id and, once Gmail
// set it, its message id. A message that gains its Gmail id is released and checked again under that id, so its entry
// moves to the new key rather than counting twice.
export function forgetChecks(health, keys) {
  const failing = health.failingChecks ?? [];
  const next = failing.filter((item) => !keys.includes(item));
  return next.length === failing.length ? health : { ...health, failingChecks: next, failedChecks: next.length };
}

// A check that threw; without a key, every call is a message of its own.
export function recordCheckFailure(health, key = Symbol("check")) {
  return recordCheckOutcome(health, key, true);
}

export function observeHealth(health, { now, route, readable }) {
  if (!isThreadView(route)) return { health: health.pending ? { ...health, pending: null } : health };
  if (readable) {
    return {
      health:
        health.failures.length || health.pending || health.broken
          ? { ...health, failures: [], pending: null, broken: false }
          : health,
    };
  }
  const pending = health.pending?.route === route ? health.pending : { route, since: now };
  const due = Math.max(pending.since + SETTLE_MS, health.startedAt + LOAD_GRACE_MS);
  if (now < due) return { health: pending === health.pending ? health : { ...health, pending }, recheckIn: due - now };
  const failures = health.failures.includes(route)
    ? health.failures
    : [...health.failures, route].slice(-FAILED_THREADS);
  return { health: { ...health, pending, failures, broken: health.broken || failures.length >= FAILED_THREADS } };
}
