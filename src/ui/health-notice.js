import { icon } from "./icons.js";
import { issueUrl } from "./issue-report.js";
import { element } from "./report.js";

export const HEALTH_COPY = {
  title: "Checks are not running",
  text: "This version of Phishing Check can’t read Gmail’s current page, so opened messages are not being checked. No warning here does not mean a message is safe.",
  copied: "Copied. It lists page element counts and the extension version, with no message content.",
  shown: "The diagnostics are shown below. Select them to copy.",
};

// Header checks alone are broken (src/session/health.js, `headers`): the message checks go on, so it can be dismissed.
export const HEADERS_COPY = {
  title: "Sender authentication can’t be checked",
  text: "Gmail gave no readable headers in the last 3 conversations, so a forged sender address can go unnoticed. The other checks still run.",
};

// The notice's second state: this tab runs a copy of the extension whose context is gone (src/session/health.js).
// Local checks go on in the old copy, so the sentence names only what stops; the button does the rest.
export const RELOAD_COPY = {
  title: "Reload this tab",
  text: "Phishing Check was updated, so this tab is running the old copy. Reload to keep header checks and AI review working.",
  button: "Reload tab",
};

// The icon at the start of the card, per state.
const ICON = { unreadable: "differ", headers: "differ", reload: "reload" };
export const NOTICE_COPY = { unreadable: HEALTH_COPY, headers: HEADERS_COPY, reload: RELOAD_COPY };

// Opens the prefilled issue in a new tab that knows nothing of this page.
export function openIssue(view, { kind, diagnostics }) {
  view.open(issueUrl({ kind, diagnostics }), "_blank", "noopener,noreferrer");
}

// Copies `text`, or shows it for manual copying when the clipboard is unavailable. `current` says whether the notice
// that asked is still the one on screen; a copy that finishes after it was hidden or shown again says nothing.
export function copyDiagnostics(text, { status, output, current = () => true }) {
  output.textContent = text;
  output.hidden = false;
  const done = (message) => {
    if (current()) status.textContent = message;
  };
  if (!navigator.clipboard?.writeText) return done(HEALTH_COPY.shown);
  navigator.clipboard.writeText(text).then(
    () => done(HEALTH_COPY.copied),
    () => done(HEALTH_COPY.shown),
  );
}

// One card for every state (see noticeKind in src/session/health.js): an icon, the title and sentence, then the state's
// actions. "unreadable" and "headers" offer Report on GitHub, and Copy diagnostics with its status line and output;
// "headers" can also be dismissed; "reload" offers Reload tab, which only
// reloads the page and so needs no extension call. The title is the alert; its text changes only with the state, so
// a state is announced once, however often the page repaints the notice.
export function createHealthNotice(document, { diagnostics, dismiss = () => {}, own = () => {} }) {
  const node = element(document, "section", { className: "gpc-health" });
  node.setAttribute("aria-label", "Phishing check status");
  // Focusable from script only, so a disabled control can lead to it when it has no button.
  node.tabIndex = -1;
  const body = element(document, "div", { className: "gpc-health-body" });
  const title = element(document, "p", { className: "gpc-health-title", text: HEALTH_COPY.title });
  title.setAttribute("role", "alert");
  const text = element(document, "p", { className: "gpc-health-text", text: HEALTH_COPY.text });
  body.append(title, text);
  const actions = element(document, "div", { className: "gpc-health-actions" });
  const report = element(document, "button", { className: "gpc-button", text: "Report on GitHub" });
  report.type = "button";
  const button = element(document, "button", { className: "gpc-button", text: "Copy diagnostics" });
  button.type = "button";
  const reload = element(document, "button", { className: "gpc-button gpc-health-reload", text: RELOAD_COPY.button });
  reload.type = "button";
  reload.hidden = true;
  const dismissal = element(document, "button", { className: "gpc-button", text: "Dismiss" });
  dismissal.type = "button";
  dismissal.hidden = true;
  actions.append(report, button, dismissal, reload);
  const status = element(document, "p", { className: "gpc-health-status" });
  status.setAttribute("role", "status");
  const output = element(document, "pre", { className: "gpc-health-output" });
  output.hidden = true;
  // Scrollable, so keyboard-reachable and named.
  output.tabIndex = 0;
  output.setAttribute("role", "group");
  output.setAttribute("aria-label", "Diagnostics");
  output.setAttribute("translate", "no");
  let mark = icon(document, ICON.unreadable, "gpc-icon gpc-health-icon");
  node.append(mark, body, actions, status, output);
  own(node);
  // Counts the times the notice was hidden, so a copy started before can tell it is no longer the one shown.
  let hidings = 0;
  button.addEventListener("click", (event) => {
    if (!event.isTrusted) return;
    event.stopPropagation();
    const started = hidings;
    copyDiagnostics(diagnostics(), { status, output, current: () => hidings === started && node.isConnected });
  });
  report.addEventListener("click", (event) => {
    if (!event.isTrusted) return;
    event.stopPropagation();
    openIssue(document.defaultView, { kind: node.dataset.kind, diagnostics: diagnostics() });
  });
  dismissal.addEventListener("click", (event) => {
    if (!event.isTrusted) return;
    event.stopPropagation();
    dismiss();
  });
  reload.addEventListener("click", (event) => {
    if (!event.isTrusted) return;
    event.stopPropagation();
    document.defaultView.location.reload();
  });
  function hide() {
    if (node.isConnected) {
      node.remove();
      hidings++;
    }
    status.textContent = "";
    output.hidden = true;
  }
  return {
    node,
    // Moves focus to the shown state's action (Reload tab), or to the card when it has none to offer first.
    focus() {
      if (!reload.hidden) reload.focus({ preventScroll: true });
      else node.focus({ preventScroll: true });
    },
    // Shows the notice of `kind` ("unreadable", "headers" or "reload", see noticeKind in src/session/health.js) after `anchor`
    // (or first in `container`), or removes it when `kind` is null.
    paint({ kind, container, after, theme }) {
      if (!kind || !container) return hide();
      const copy = NOTICE_COPY[kind];
      if (node.dataset.kind !== kind) {
        // A new state starts without the other state's diagnostics.
        if (node.isConnected) hide();
        node.dataset.kind = kind;
        title.textContent = copy.title;
        text.textContent = copy.text;
        report.hidden = button.hidden = kind === "reload";
        dismissal.hidden = kind !== "headers";
        reload.hidden = kind !== "reload";
        const next = icon(document, ICON[kind], "gpc-icon gpc-health-icon");
        mark.replaceWith(next);
        mark = next;
      }
      if (theme && node.dataset.gpcTheme !== theme) node.dataset.gpcTheme = theme;
      else if (!theme && node.dataset.gpcTheme) delete node.dataset.gpcTheme;
      if (after?.isConnected && after.parentNode === container) {
        if (after.nextSibling !== node) after.after(node);
      } else if (container.firstChild !== node) container.prepend(node);
    },
  };
}
