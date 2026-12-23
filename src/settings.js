export const sensitivities = {
  high: { name: "High", suspicious: 15, likely: 55 },
  standard: { name: "Standard", suspicious: 25, likely: 65 },
};

// `mode`, `autoHeaders` and `autoHeadersTargeted` are stored independently, so storage can hold `autoHeaders: true`
// with `mode: "manual"`, or `autoHeadersTargeted: true` with `autoHeaders: false`. Only the derived value counts: the
// automatic header check is off, targeted or always (src/session/header-triggers.js), and it is on only in automatic
// mode with `autoHeaders` (autoHeadersEnabled, src/session/check.js). The Settings page disables the dependent
// boxes from the same rule (src/session/settings.js). Automatic header checks are on unless the user stored `false`:
// they read the open message's original from Gmail in the user's own session, so nothing goes to a third party.
export const defaultSettings = {
  mode: "automatic",
  autoHeaders: true,
  autoHeadersTargeted: false,
  sensitivity: "standard",
  allowlist: [],
  warnLinks: true,
  listMarkers: true,
};
// What a Gmail tab uses while its settings were never read (watchSettings in src/browser.js): the defaults without
// automatic header checks, because the user may have turned them off. Written out, not spread from defaultSettings, so
// pages that use neither do not carry them; tests/defaults.test.js keeps the two in step.
export const unreadSettings = {
  mode: "automatic",
  autoHeaders: false,
  autoHeadersTargeted: false,
  sensitivity: "standard",
  allowlist: [],
  warnLinks: true,
  listMarkers: true,
};
export const preferenceKeys = ["mode", "autoHeaders", "autoHeadersTargeted", "sensitivity", "warnLinks", "listMarkers"];
export const TRUSTED_SENDERS = "trustedSenders";
// Entries removed from the trusted list here, sealed under this purpose, so a synced copy cannot bring them back.
export const TRUSTED_REMOVED = "trustedRemoved";
// `true` (not sealed: it holds no user data) from the restore of an unreadable trusted list out of the synced copy
// until the list is saved from Settings, so the reset notice shows there whichever reader did the restore.
export const TRUSTED_PARTIAL = "trustedPartial";
export const READ_SETTINGS = "read-settings";
export const SAVE_PREFERENCES = "save-preferences";
export const SAVE_TRUSTED = "save-trusted";
export const ADD_TRUSTED = "add-trusted";
export const REMOVE_TRUSTED = "remove-trusted";
// A failed read of the settings (watchSettings) or of the AI state (watchAiState) is tried again after each of these
// delays in turn, then waits for the next storage change. A newer read cancels the retries of an older one.
export const READ_RETRY_DELAYS = [250, 1000, 4000];

// Hands a read's value to a watcher's listener. A listener that throws is a bug in the page, not a failed read: its
// error is logged and starts no retry, no onError and no fallback to the defaults.
export function deliver(listener, value) {
  try {
    listener(value);
  } catch (error) {
    console.error(error);
  }
}

export function normalizeSettings(settings) {
  return {
    mode: settings.mode === "manual" ? "manual" : "automatic",
    autoHeaders: settings.autoHeaders !== false,
    autoHeadersTargeted: settings.autoHeadersTargeted === true,
    sensitivity: normalizeSensitivity(settings.sensitivity),
    allowlist: Array.isArray(settings.allowlist) ? settings.allowlist.filter((entry) => typeof entry === "string") : [],
    warnLinks: settings.warnLinks !== false,
    listMarkers: settings.listMarkers !== false,
  };
}

export function normalizeSensitivity(value) {
  return typeof value === "string" && Object.hasOwn(sensitivities, value) ? value : "standard";
}

// The verdict label of a result (`result.label`). Stored feedback notes keep it as `band` (src/session/notes.js),
// so these values must never change. The surfaces add two labels of their own, "Not checked" and
// "Not fully checked" (src/ui/guidance.js).
export const LABELS = {
  safe: "Safe",
  suspicious: "Suspicious",
  likely: "Likely phishing",
  unable: "Unable to check",
};

// `result.status`: "checked" when the rules ran, "unavailable" when the message could not be read
// (src/detection/analyze.js).
export const STATUS = { checked: "checked", unavailable: "unavailable" };

export function isChecked(result) {
  return result?.status === STATUS.checked;
}

// Suspicious and Likely phishing are warnings; Safe, Unable to check and no label are not.
export function isWarning(label) {
  return label === LABELS.suspicious || label === LABELS.likely;
}

// Shown for an unflagged message that analyze.js marks `unvouched`. Its result keeps the internal label "Safe".
export const UNVOUCHED_LABEL = "Can’t vouch for this sender";

export function shownLabel(result) {
  return result?.label === LABELS.safe && result.unvouched ? UNVOUCHED_LABEL : result?.label;
}

// "Safe" is the internal value for the lowest band; a rule check can't know more than this.
export function displayRiskLabel(label) {
  return label === LABELS.safe ? "No strong warning signs" : label;
}

export function riskLabel(score, sensitivity) {
  const { suspicious, likely } = sensitivities[normalizeSensitivity(sensitivity)];
  if (score >= likely) return LABELS.likely;
  if (score >= suspicious) return LABELS.suspicious;
  return LABELS.safe;
}
