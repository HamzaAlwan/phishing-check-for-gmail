import { AUTH_STATUS_LABELS, presentResult } from "./guidance.js";
import { icon } from "./icons.js";
import { LABELS } from "../settings.js";
import { renderHost } from "./host.js";

const scoreLabels = {
  identity: "Sender and reply address",
  links: "Links",
  wording: "Wording",
  files: "Files",
  authentication: "Authentication",
  combination: "Combined signals",
};

export function element(document, tag, { className, text } = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

// Renders the report and returns how it was rendered, so callers keep it instead of reading the DOM back:
//   mode      "concise"  compact, Safe, nothing to list: the summary line only, no details
//             "summary"  no result: the summary line only
//             "folded"   foldDetails with reasons: advice and reason in view, the findings in a closed Details
//             "full"     everything else
//   concise   mode === "concise"; also written to `data-concise` for the stylesheet
//   authNote  the summary sentence that restates the authentication row, or null; the caller hides it while the row
//             is in view (the folded popup report does it here)
export function renderReport(container, result, options = {}) {
  const document = container.ownerDocument;
  const { privateDetails = true } = options;
  const view = presentResult(result, options);
  container.replaceChildren();
  container.dataset.risk = view.risk;

  const summary = options.summaryContainer ?? element(document, "div", { className: "gpc-summary" });
  summary.replaceChildren();
  summary.dataset.risk = view.risk;
  const label = element(document, "strong", { className: "gpc-label", text: view.displayLabel });
  // A warning carries its own shape, so the two levels differ without colour (triangle, octagon).
  if (view.risk === "suspicious" || view.risk === "likely-phishing") {
    label.classList.add("gpc-label-warning");
    label.prepend(icon(document, view.risk, "gpc-icon gpc-label-icon"));
  }
  summary.append(label);
  // The score stays beside a warning's label, at one size, open or closed (banner and popup). A result without a
  // warning keeps a score it may have for its details: beside the label a low number reads as "safe".
  if ((options.compact || options.foldDetails) && view.score && view.why.length) {
    summary.append(
      element(document, "span", { className: "gpc-summary-note gpc-score gpc-summary-score", text: view.score }),
    );
  }
  // First of the notes, and the first to give way: it takes only the space the others leave (report.css).
  // Only in the banner: the popup shows the whole sentence right below.
  if (view.unvouched && options.compact)
    summary.append(
      element(document, "span", { className: "gpc-summary-note gpc-unvouched-note", text: view.unvouched.note }),
    );
  if (view.flaggedNote)
    summary.append(
      element(document, "span", { className: "gpc-link-coverage gpc-flagged-note", text: view.flaggedNote }),
    );
  if (view.linkCoverage)
    summary.append(element(document, "span", { className: "gpc-link-coverage", text: view.linkCoverage }));
  if (view.coverageNote)
    summary.append(element(document, "span", { className: "gpc-summary-note", text: view.coverageNote }));
  const concise =
    options.compact === true &&
    view.label === LABELS.safe &&
    view.emptyRules &&
    !view.trust &&
    view.chips.length === 0 &&
    !view.flaggedNote;
  // A sentence that restates the results row is shown only where the row starts out of view: behind the banner's
  // Details, or in the popup's folded findings. The banner hides it again while its details are open (content.js).
  const rowFolded = (options.compact === true && !concise) || (options.foldDetails === true && view.why.length > 0);
  let authNote = null;
  if (view.authPrompt && (!view.authPromptRepeatsRow || rowFolded)) {
    const note = element(document, "span", { className: "gpc-summary-note", text: view.authPrompt });
    if (view.authPromptRepeatsRow) {
      note.dataset.authResult = "true";
      authNote = note;
    }
    summary.append(note);
  }
  if (!options.summaryContainer) container.append(summary);
  const extra = element(document, "div", { className: "gpc-extra" });
  container.dataset.concise = String(concise);
  if (concise) {
    summary.append(element(document, "span", { className: "gpc-summary-note", text: "No matching rules." }));
    // When no result could be read, the summary sentence says so; a row of "Unavailable" would only repeat it.
    if (view.authentication && !view.authentication.methods.every(({ status }) => status === "unavailable"))
      renderAuthentication(summary, view.authentication, { inline: true });
    // Last and on a line of its own (report.css), so it never moves the label beside it.
    summary.append(element(document, "span", { className: "gpc-summary-note gpc-limits", text: view.limits }));
    return { mode: "concise", concise, authNote };
  }
  if (!result) return { mode: "summary", concise, authNote };
  const folded = options.foldDetails === true && view.why.length > 0;

  const privateText = (code, details) =>
    !privateDetails && code === "header-reply-to" ? ["The Reply-To address differs from the From address."] : details;
  // The whole sentence again: the summary cuts it short on a narrow banner.
  if (view.unvouched) {
    const { note, advice } = view.unvouched;
    extra.append(element(document, "p", { className: "gpc-unvouched-advice", text: `${note} ${advice}` }));
  }
  // Why comes first: one sentence of reasons, built from the two strongest findings' own words. The reader should know
  // what is wrong before being told what to do about it; the steps follow, then the full list.
  if (view.why.length) {
    const why = element(document, "p", { className: "gpc-why-line" });
    why.append(
      element(document, "strong", { text: "Why" }),
      " ",
      view.why.map(({ code, text }) => privateText(code, [text])[0]).join(" "),
    );
    extra.append(why);
  }
  const actions = view.actions.length ? element(document, "ol", { className: "gpc-actions" }) : null;
  if (actions) {
    for (const action of view.actions) {
      if (!options.practice || action.id !== "report") actions.append(element(document, "li", { text: action.text }));
    }
    const guidance = element(document, "div", { className: "gpc-guidance" });
    guidance.append(element(document, "strong", { text: "What to do" }), actions);
    if (view.reassurance)
      guidance.append(element(document, "p", { className: "gpc-reassure", text: view.reassurance }));
    extra.append(guidance);
  }
  if (view.emptyRules) extra.append(element(document, "p", { className: "gpc-note", text: "No matching rules." }));
  if (view.limits) extra.append(element(document, "p", { className: "gpc-note gpc-limits", text: view.limits }));
  if (!options.compact && view.sender) {
    const from = element(document, "p", { className: "gpc-from" });
    from.append(element(document, "span", { text: "From " }));
    if (view.sender.name) from.append(element(document, "span", { text: view.sender.name + " " }));
    const address = element(document, "span", { className: "gpc-address", text: view.sender.address });
    address.setAttribute("translate", "no");
    from.append(address);
    extra.append(from);
  }
  const pointsText = (points) => `${points > 0 ? "+" : ""}${points}`;
  let authenticationShown = false;
  for (const group of view.groups) {
    const block = element(document, "div", { className: "gpc-group-block" });
    block.append(
      element(document, options.compact ? "strong" : "h" + (options.headingLevel ?? 3), {
        className: "gpc-group",
        text: group.title,
      }),
    );
    const list = element(document, "ul", { className: "gpc-findings" });
    for (const item of group.items) {
      const row = element(document, "li", { className: "gpc-finding" });
      privateText(item.code, item.details).forEach((text, index) => {
        const chip =
          item.code === "link-domain-mismatch" &&
          view.chips.find(({ detail, viaRedirect }) => detail === text && !viaRedirect);
        let content;
        if (chip) {
          content = element(document, "span", { className: "gpc-link-comparison" });
          content.append(
            "Link text ",
            element(document, "bdi", { text: chip.visible }),
            " · Destination ",
            renderHost(document, chip.host, chip.registrable, "gpc-host gpc-address"),
          );
        } else content = element(document, "span", { className: "gpc-detail", text });
        const line = element(document, "span", { className: "gpc-finding-line" });
        line.append(content);
        // The rule's points close the finding's first line, small and quiet: a reference, not the message.
        if (index === 0)
          line.append(" ", element(document, "span", { className: "gpc-points", text: pointsText(item.points) }));
        row.append(line);
      });
      row.append(element(document, "span", { className: "gpc-why", text: item.why }));
      list.append(row);
    }
    block.append(list);
    // Failed checks and the results they come from are one section: the results follow the findings, untitled.
    if (group.id === "authentication" && view.authentication) {
      renderAuthentication(block, view.authentication, { inline: options.compact === true, titled: false });
      authenticationShown = true;
    }
    extra.append(block);
  }
  if (view.weak) {
    const weak = element(document, "p", { className: "gpc-weak" });
    weak.append(
      `${view.weak.count} weaker ${view.weak.count === 1 ? "sign" : "signs"}: ${view.weak.names.join(", ")} `,
      element(document, "span", { className: "gpc-points", text: pointsText(view.weak.points) }),
    );
    extra.append(weak);
  }
  for (const text of view.coverage) {
    if (text !== view.coverageNote) extra.append(element(document, "p", { className: "gpc-note", text }));
  }
  if (view.trust) {
    const text =
      "Trusted sender match" +
      (privateDetails ? ": " + view.trust.entry : "") +
      (view.trust.discount ? " (−" + view.trust.discount + " points)." : ".");
    extra.append(element(document, "p", { className: "gpc-trust", text }));
  }
  if (view.authentication && !authenticationShown)
    renderAuthentication(extra, view.authentication, { inline: options.compact === true });
  // The arithmetic sits last: score and thresholds, then how the parts add up.
  const thresholds = `Suspicious from ${view.cuts.suspicious} · Likely phishing from ${view.cuts.likely}`;
  const arithmetic = element(document, "div", { className: "gpc-arithmetic" });
  if (!options.compact && view.score) {
    const scale = element(document, "div", { className: "gpc-scale" });
    scale.style.setProperty("--gpc-score", result.score);
    scale.style.setProperty("--gpc-cut-suspicious", view.cuts.suspicious);
    scale.style.setProperty("--gpc-cut-likely", view.cuts.likely);
    scale.setAttribute("role", "img");
    scale.setAttribute(
      "aria-label",
      "Risk score " +
        result.score +
        " out of 100. " +
        view.scaleCaption +
        ". Suspicious starts at " +
        view.cuts.suspicious +
        ". Likely phishing starts at " +
        view.cuts.likely +
        ".",
    );
    const track = element(document, "div", { className: "gpc-scale-track" });
    track.append(element(document, "span", { className: "gpc-scale-fill" }));
    track.append(element(document, "span", { className: "gpc-scale-mark gpc-scale-suspicious" }));
    track.append(element(document, "span", { className: "gpc-scale-mark gpc-scale-likely" }));
    scale.append(
      element(document, "p", { className: "gpc-score", text: view.score }),
      track,
      element(document, "p", { className: "gpc-note", text: thresholds }),
    );
    arithmetic.append(scale);
  } else if (view.score) {
    // Compact: the score sits beside the label, so the details keep only the thresholds and the arithmetic.
    const numeric = element(document, "p", { className: "gpc-note gpc-score-summary" });
    // Only a warning has its score beside the label; another result states it here, before the levels it stayed under.
    if (!view.why.length)
      numeric.append(element(document, "span", { className: "gpc-score", text: view.score }), " · ");
    numeric.append(element(document, "span", { className: "gpc-thresholds", text: thresholds }), ".");
    arithmetic.append(numeric);
  }
  const applied = Object.entries(view.scoreParts ?? {}).filter(([, points]) => points > 0);
  if (applied.length) {
    const scoreNotes = applied.map(([part, points]) => `${scoreLabels[part]} ${points}`);
    if (view.trust?.discount) scoreNotes.push(`Trust −${view.trust.discount}`);
    if (applied.reduce((total, [, points]) => total + points, 0) - (view.trust?.discount ?? 0) > 100)
      scoreNotes.push("Total capped at 100");
    const caps =
      view.groups.length || view.weak ? " Category caps apply, so parts can be lower than the weights above." : "";
    const parts = "Applied points · " + scoreNotes.join(" · ") + "." + caps;
    const line = arithmetic.querySelector(".gpc-score-summary");
    if (line) line.append(" " + parts);
    else arithmetic.append(element(document, "p", { className: "gpc-note", text: parts }));
    if (result.findings.filter(({ code }) => /^header-(?:dmarc|dkim|spf)$/u.test(code)).length > 1) {
      arithmetic.append(
        element(document, "p", {
          className: "gpc-note",
          text: "Only the strongest authentication failure contributes to the score.",
        }),
      );
    }
  }
  if (arithmetic.childElementCount) extra.append(arithmetic);
  // Popup: a warning keeps its advice, reason and score in view and puts the findings in a closed Details.
  if (folded) {
    const fold = element(document, "details", { className: "gpc-findings-details" });
    const summary = element(document, "summary");
    summary.append(element(document, "span", { text: "Details" }), icon(document, "chevron", "gpc-icon gpc-chevron"));
    fold.append(summary, ...[...extra.children].filter((child) => !child.matches(".gpc-guidance, .gpc-why-line")));
    extra.append(fold);
    if (authNote) fold.addEventListener("toggle", () => (authNote.hidden = fold.open));
  }
  container.append(extra);
  return { mode: folded ? "folded" : "full", concise, authNote };
}

// Plain-language help shown when a method name is hovered or focused.
const methodHelp = {
  spf: "SPF checks whether the server that sent this email is allowed to send mail for the sender’s domain.",
  dkim: "DKIM checks whether the email carries a valid signature from the sending domain and was not changed on the way.",
  dmarc:
    "DMARC checks whether the domain in the From address matches the one that passed SPF or DKIM. It is the check that catches a forged From address.",
};
const failedHelp =
  "the check did not succeed. The sender may be forged; forwarded mail and mailing lists can also fail.";
const statusHelp = {
  pass: "the check succeeded. A scammer’s own domain can pass too, so this alone does not make an email safe.",
  fail: failedHelp,
  hardfail: failedHelp,
  softfail: "the domain’s owner says this server is probably not allowed to send for it.",
  neutral: "the domain’s owner makes no statement about this server.",
  none: "the sender’s domain has not set this check up.",
  policy: "the receiving service applied its own policy to this result.",
  temperror: "the check could not be completed when the email arrived.",
  permerror: "the domain’s record for this check is missing or broken.",
  unavailable: "this result could not be read from the email’s headers.",
};
let tipSerial = 0;
const hoverDismissal = new WeakSet();

// Escape also hides a tip the pointer opened while focus is elsewhere (WCAG 1.4.13). One listener per document;
// it acts only while a tip is shown under the pointer. The key goes on to Gmail (closing compose or search), since
// the user's focus is not on the tip. A tip whose term has focus is left to the term's own handler, which keeps the key.
function dismissHoveredTips(document) {
  if (hoverDismissal.has(document)) return;
  hoverDismissal.add(document);
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape") return;
      for (const item of document.querySelectorAll(".gpc-auth-methods > div:hover:not([data-tip-dismissed])")) {
        if (!item.contains(document.activeElement)) item.dataset.tipDismissed = "true";
      }
    },
    true,
  );
}

function methodTip(document, control, item, method) {
  dismissHoveredTips(document);
  const tip = element(document, "span", { className: "gpc-auth-tip" });
  tip.id = "gpc-auth-tip-" + ++tipSerial;
  tip.setAttribute("role", "tooltip");
  tip.append(
    element(document, "span", { text: methodHelp[method.method] ?? "" }),
    element(document, "span", {
      text: AUTH_STATUS_LABELS[method.status] + ": " + (statusHelp[method.status] ?? statusHelp.unavailable),
    }),
  );
  control.setAttribute("aria-describedby", tip.id);
  // Escape hides the tip and keeps focus where it is; it shows again once focus or the pointer leaves (WCAG 1.4.13).
  control.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || item.dataset.tipDismissed === "true") return;
    event.stopPropagation();
    event.preventDefault();
    item.dataset.tipDismissed = "true";
  });
  const reset = () => {
    delete item.dataset.tipDismissed;
  };
  control.addEventListener("blur", reset);
  item.addEventListener("mouseleave", reset);
  item.addEventListener("mouseenter", reset);
  return tip;
}

export function renderAuthentication(container, authentication, { inline = false, titled = true } = {}) {
  const document = container.ownerDocument;
  const section = element(document, "section", { className: inline ? "gpc-auth gpc-auth-inline" : "gpc-auth" });
  if (titled) section.append(element(document, "strong", { text: "Authentication" }));
  else section.setAttribute("aria-label", "Authentication results");
  section.append(
    element(document, "span", {
      className: "gpc-auth-source",
      text: authentication?.source ?? "Headers not checked",
    }),
  );
  if (authentication) {
    const methods = element(document, "dl", { className: "gpc-auth-methods" });
    for (const method of authentication.methods) {
      const item = element(document, "div");
      const term = element(document, "dt");
      // A real button carries the explanation, so the term is focusable with a role screen readers expect.
      const control = element(document, "button", { className: "gpc-auth-term", text: method.method.toUpperCase() });
      control.type = "button";
      term.append(control);
      item.append(term);
      const value = element(document, "dd", { text: AUTH_STATUS_LABELS[method.status] });
      value.dataset.status = method.status;
      if (method.reported?.length) {
        const summary = "Reported: " + method.reported.map((status) => AUTH_STATUS_LABELS[status]).join(", ");
        value.append(element(document, "small", { className: "gpc-auth-reported", text: summary }));
      }
      item.append(value, methodTip(document, control, item, method));
      methods.append(item);
    }
    section.append(methods);
    const note =
      authentication.binding === "weak"
        ? "Only the sender matched. These reports are informational."
        : authentication.context === "unavailable"
          ? "No single Gmail report was found in these headers."
          : "";
    if (note) section.append(element(document, "p", { className: "gpc-note", text: note }));
  }
  container.append(section);
}
