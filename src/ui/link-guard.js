import { element } from "./report.js";
import { renderHost } from "./host.js";

const LINK = "a[href]";
const FLAG = "data-gpc-flag";
const TONE = "data-gpc-flag-theme";

// Interrupts clicks on links that `lookup(anchor)` flags, marks them, and shows their destination on hover and focus.
// Everything runs in the content script's isolated world; nothing is injected into the page's own scripts.
export function createLinkGuard(document, { lookup, own = () => {}, theme = () => null }) {
  const view = document.defaultView;
  let open = null;

  const tip = element(document, "div", { className: "gpc-link-tip" });
  tip.id = "gpc-link-tip";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  own(tip);
  let tipAnchor = null;

  function anchorOf(target) {
    return target instanceof view.Element ? target.closest(LINK) : null;
  }

  function applyTheme(node) {
    const name = theme();
    if (name) node.dataset.gpcTheme = name;
    else delete node.dataset.gpcTheme;
  }

  function place(node, anchor) {
    const rect = anchor.getBoundingClientRect();
    const width = node.offsetWidth;
    const height = node.offsetHeight;
    const below = rect.bottom + 6;
    const preferred =
      below + height > view.innerHeight - 8 && rect.top - 6 - height >= 8 ? rect.top - 6 - height : below;
    // Clamped at both edges, so the buttons are inside the window even when neither side of the link has room
    // (the dialog itself scrolls when it is taller than the window).
    node.style.top = Math.max(8, Math.min(preferred, view.innerHeight - height - 8)) + "px";
    node.style.left = Math.max(8, Math.min(rect.left, view.innerWidth - width - 8)) + "px";
  }

  function hideTip() {
    if (!tipAnchor) return;
    if (tipAnchor.getAttribute("aria-describedby") === tip.id) tipAnchor.removeAttribute("aria-describedby");
    tipAnchor = null;
    tip.hidden = true;
  }

  // Escape hides the tip until the pointer or focus leaves the link (WCAG 1.4.13).
  let dismissed = null;

  // The destination tip. `tipAnchor` is null exactly when the tip is hidden.
  //
  // | State          | Held as                                       | Enter                       | Leave                     |
  // | -------------- | --------------------------------------------- | --------------------------- | ------------------------- |
  // | hidden         | `tipAnchor` null, `tip.hidden`                | start; any hideTip          | mouseover or focusin      |
  // | shown by hover | `tipAnchor` set, `data-via="hover"`           | mouseover a flagged link    | pointer leaves link + tip |
  // | shown by focus | `tipAnchor` set, `data-via="focus"`           | focusin on a flagged link   | focusout                  |
  // | dismissed      | `dismissed === anchor`, hidden for that link  | Escape while shown          | pointer and focus leave   |
  //
  // Also hidden: when the warning dialog opens (and never shown while it is open), when its link loses its flag or
  // is no longer in the document (`refresh`, scroll), and when its message goes (`clear`).
  //
  // The warning dialog is `open`: null when closed, `{ node, anchor }` when open. A trusted click or middle click on
  // a flagged link opens it with Cancel focused; Cancel and Escape close it and return focus to the link. The only way
  // through is to select the real destination it shows, which closes it and opens the captured address; there is no
  // one-click button, so the reader has to look at the address. A pointer press outside closes it without moving focus;
  // `refresh` closes it when its link loses its flag or is no longer in the document, and `clear` when its message goes.
  function showTip(anchor, via = "hover") {
    if (dismissed === anchor || open) return;
    // Only a tip the pointer opened needs to be hoverable; one shown for keyboard focus lets clicks pass through.
    if (tipAnchor !== anchor || via === "hover") tip.dataset.via = via;
    const warning = anchor.hasAttribute(FLAG) ? lookup(anchor) : null;
    if (!warning) return hideTip();
    if (tipAnchor !== anchor) hideTip();
    tipAnchor = anchor;
    tip.replaceChildren("Goes to ", renderHost(document, warning.destination, warning.registrable));
    applyTheme(tip);
    if (!tip.isConnected) document.body.append(tip);
    tip.hidden = false;
    if (!anchor.hasAttribute("aria-describedby")) anchor.setAttribute("aria-describedby", tip.id);
    place(tip, anchor);
  }

  function close({ restoreFocus = true } = {}) {
    if (!open) return;
    const { node, anchor } = open;
    open = null;
    node.remove();
    if (restoreFocus && anchor.isConnected) anchor.focus({ preventScroll: true });
  }

  function row(label, value) {
    const item = element(document, "div", { className: "gpc-link-warning-row" });
    const definition = element(document, "dd");
    definition.append(value);
    item.append(element(document, "dt", { text: label }), definition);
    return item;
  }

  function showDialog(anchor, warning) {
    close({ restoreFocus: false });
    hideTip();
    const href = anchor.href;
    const node = element(document, "div", { className: "gpc-link-warning" });
    const id = "gpc-link-warning-" + Math.random().toString(36).slice(2);
    node.setAttribute("role", "alertdialog");
    node.setAttribute("aria-modal", "true");
    // Focusable, so a click on the dialog's own text keeps the focus inside it and Escape and Tab keep working.
    node.tabIndex = -1;
    node.setAttribute("aria-labelledby", id + "-title");
    const title = element(document, "p", {
      className: "gpc-link-warning-title",
      text: "Check this link before opening it",
    });
    title.id = id + "-title";
    // For a plain mismatch the two rows already say it all, so the sentence that repeats them is left out.
    const reason =
      warning.kind === "mismatch"
        ? null
        : element(document, "p", { className: "gpc-link-warning-reason", text: warning.reason });
    const facts = element(document, "dl", { className: "gpc-link-warning-facts" });
    facts.id = id + "-facts";
    if (reason) reason.id = id + "-reason";
    const linkText = element(document, "bdi", { text: warning.text || "(no visible text)" });
    const address = element(document, "button", { className: "gpc-button gpc-link-address" });
    address.type = "button";
    address.setAttribute("aria-label", `Open ${warning.destination} in a new tab`);
    address.append(renderHost(document, warning.destination, warning.registrable));
    facts.append(row("Link text", linkText), row("Goes to", address));
    const hint = element(document, "p", {
      className: "gpc-link-warning-hint",
      text: "To continue, select the address.",
    });
    hint.id = id + "-hint";
    const actions = element(document, "div", { className: "gpc-link-warning-actions" });
    actions.append(element(document, "span", { className: "gpc-link-warning-source", text: "Phishing Check" }));
    const cancel = element(document, "button", { className: "gpc-button gpc-link-cancel", text: "Cancel" });
    cancel.type = "button";
    actions.append(cancel);
    node.setAttribute("aria-describedby", [reason, facts, hint].flatMap((part) => part?.id ?? []).join(" "));
    node.append(...[title, reason, facts, hint, actions].filter(Boolean));
    applyTheme(node);
    own(node);
    open = { node, anchor };

    // A page script can dispatch clicks, but not trusted ones, so it cannot click through the warning.
    cancel.addEventListener("click", (event) => {
      if (!event.isTrusted) return;
      close();
    });
    address.addEventListener("click", (event) => {
      if (!event.isTrusted) return;
      close({ restoreFocus: false });
      view.open(href, "_blank", "noopener,noreferrer");
    });
    node.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (!event.isTrusted) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      } else if (event.key === "Tab") {
        event.preventDefault();
        (document.activeElement === cancel ? address : cancel).focus();
      }
    });
    document.body.append(node);
    place(node, anchor);
    cancel.focus({ preventScroll: true });
  }

  function intercept(event) {
    if (event.type === "click" ? event.button !== 0 : event.button !== 1) return;
    const anchor = anchorOf(event.target);
    if (!anchor || open?.node.contains(anchor)) return;
    const warning = lookup(anchor);
    if (!warning) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    showDialog(anchor, warning);
  }

  view.addEventListener("click", intercept, true);
  view.addEventListener("auxclick", intercept, true);
  view.addEventListener(
    "pointerdown",
    (event) => {
      if (open && !open.node.contains(event.target)) close({ restoreFocus: false });
    },
    true,
  );
  view.addEventListener(
    "scroll",
    () => {
      if (open) place(open.node, open.anchor);
      if (tipAnchor && !tipAnchor.isConnected) hideTip();
      if (tipAnchor) place(tip, tipAnchor);
    },
    true,
  );
  view.addEventListener(
    "mouseover",
    (event) => {
      const anchor = anchorOf(event.target);
      if (anchor?.hasAttribute(FLAG)) showTip(anchor);
    },
    true,
  );
  // The pointer can move from the link onto the tip and rest there; the tip goes when it leaves both.
  const leaves = (event) => !tipAnchor?.contains(event.relatedTarget) && !tip.contains(event.relatedTarget);
  view.addEventListener(
    "mouseout",
    (event) => {
      const anchor = anchorOf(event.target);
      if (
        dismissed &&
        anchor === dismissed &&
        !dismissed.contains(event.relatedTarget) &&
        document.activeElement !== dismissed
      )
        dismissed = null;
      if (!tipAnchor || !leaves(event) || document.activeElement === tipAnchor) return;
      if (anchor === tipAnchor || tip.contains(event.target)) hideTip();
    },
    true,
  );
  view.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape" || !tipAnchor || open || tip.hidden) return;
      event.stopPropagation();
      event.preventDefault();
      dismissed = tipAnchor;
      hideTip();
    },
    true,
  );
  view.addEventListener(
    "focusin",
    (event) => {
      const anchor = anchorOf(event.target);
      if (anchor?.hasAttribute(FLAG)) showTip(anchor, "focus");
      else if (!tip.contains(event.target)) hideTip();
    },
    true,
  );
  view.addEventListener(
    "focusout",
    (event) => {
      const anchor = anchorOf(event.target);
      if (anchor === dismissed) dismissed = null;
      if (anchor === tipAnchor) hideTip();
    },
    true,
  );

  return {
    // Marks the flagged links in a message body and unmarks the rest.
    refresh(body) {
      // All reads (each lookup reads the link's text) before any write, so marking many links costs one layout.
      const decisions = [...(body?.querySelectorAll(LINK) ?? [])].map((anchor) => [anchor, lookup(anchor)]);
      const tone = theme() === "dark" ? "dark" : "light";
      for (const [anchor, warning] of decisions) {
        if (warning) {
          if (anchor.getAttribute(FLAG) !== warning.kind) anchor.setAttribute(FLAG, warning.kind);
          // The mark's colour follows the page's theme so it keeps 3:1 against a dark message too.
          if (anchor.getAttribute(TONE) !== tone) anchor.setAttribute(TONE, tone);
        } else if (anchor.hasAttribute(FLAG)) {
          anchor.removeAttribute(FLAG);
          anchor.removeAttribute(TONE);
          if (anchor === tipAnchor) hideTip();
        }
      }
      // Gmail can replace a link in place; the tip and the warning go with the link they belong to.
      if (tipAnchor && !tipAnchor.isConnected) hideTip();
      if (open && (!open.anchor.isConnected || !lookup(open.anchor))) close({ restoreFocus: false });
      // How many links in this body ask before opening, for the banner's summary.
      return decisions.filter(([, warning]) => warning).length;
    },
    clear(body) {
      for (const anchor of body?.querySelectorAll("[" + FLAG + "]") ?? []) {
        anchor.removeAttribute(FLAG);
        anchor.removeAttribute(TONE);
      }
      if (tipAnchor && body?.contains(tipAnchor)) hideTip();
      if (open && body?.contains(open.anchor)) close({ restoreFocus: false });
    },
  };
}
