import { consentRows, createEmailPreview, renderAiDisclosure, renderConsent } from "./ai-disclosure.js";
import { icon, renderAiVerdict } from "./ai-verdict.js";
import { element } from "./report.js";
import { ONE_CLICK_COPY, sentNote, sentProviderName } from "../session/one-click.js";

export function createInlineAi(document, id, actions) {
  const make = (tag, className, text) => element(document, tag, { className, text });
  function button(text, action, className = "") {
    const control = make("button", `gpc-button ${className}`, text);
    control.type = "button";
    control.addEventListener("click", (event) => {
      if (!event.isTrusted) return;
      event.stopPropagation();
      action();
    });
    return control;
  }
  const panel = make("section", "gpc-ai-inline");
  panel.id = `gpc-ai-${id}`;
  panel.setAttribute("aria-label", "AI second opinion");
  const heading = make("header", "gpc-ai-heading");
  const title = make("h3", "gpc-ai-title");
  title.append(icon(document, "sparkle"), "AI second opinion");
  title.tabIndex = -1;
  heading.append(title);
  const feedback = make("p", "gpc-feedback");
  feedback.setAttribute("role", "status");
  const opinion = make("div", "gpc-ai-opinion");
  opinion.setAttribute("aria-live", "polite");
  const retry = button("Review data again", actions.prepare);
  const summaryOnly = button("Preview summary only", actions.summary);
  const settingsLink = button("Open AI settings", actions.settings);
  const recovery = make("div", "gpc-ai-recovery");
  recovery.append(retry, summaryOnly, settingsLink);
  // The one-click parts are built on first use, so with the option off the panel is exactly the preview flow's.
  let stop,
    sent,
    sentLine,
    sentText,
    sentSettings,
    sentInspect,
    sentDetails,
    sentSummary,
    sentConsent,
    sentEmail,
    sentJson,
    sentData,
    sentJsonSummary;
  function buildSent() {
    // Stops a review sent in one click; the preview flow's own Cancel closes an unsent draft instead.
    stop = button("Cancel", actions.cancelReview, "gpc-ai-cancel");
    // A review sent in one click: why it went without a preview, and afterwards exactly what was sent.
    sent = make("div", "gpc-ai-sent");
    // One plain sentence, then the banner's quiet text button.
    sentLine = make("p", "gpc-ai-hint");
    sentText = make("span");
    sentSettings = make("button", "gpc-text-button");
    sentSettings.type = "button";
    sentSettings.addEventListener("click", (event) => {
      if (!event.isTrusted) return;
      event.stopPropagation();
      actions.settings();
    });
    sentInspect = make("div", "gpc-ai-inspect");
    sentDetails = make("details", "gpc-ai-sent-details");
    sentSummary = make("summary");
    sentSummary.append(make("h4", "", ONE_CLICK_COPY.whatWasSent), icon(document, "chevron", "gpc-icon gpc-chevron"));
    sentConsent = make("dl", "gpc-ai-consent");
    sentEmail = createEmailPreview(document);
    sentJson = make("details");
    sentData = make("pre", "gpc-ai-json");
    sentData.tabIndex = 0;
    sentData.setAttribute("role", "group");
    sentData.setAttribute("translate", "no");
    sentData.setAttribute("aria-label", "Exact message data sent");
    sentJsonSummary = make("summary", "", ONE_CLICK_COPY.dataSent);
    sentJsonSummary.append(icon(document, "chevron", "gpc-icon gpc-chevron"));
    sentJson.append(sentJsonSummary, sentData);
    sentDetails.append(sentSummary, sentConsent, sentEmail.details, sentJson);
    sentInspect.append(sentDetails);
    sent.append(sentLine, sentInspect);
    recovery.prepend(stop);
    panel.insertBefore(sent, recovery);
  }
  const preview = make("div", "gpc-ai-preview");
  const fields = make("dl", "gpc-ai-fields");
  const receives = make("details", "gpc-ai-receives");
  const receivesSummary = make("summary");
  receivesSummary.append(make("h4", "", "What the AI receives"));
  receives.append(receivesSummary, fields);
  const sharing = make("div", "gpc-ai-sharing");
  const option = make("label", "gpc-ai-email-choice");
  const email = make("input");
  // What is sent, where to and what is hidden: three plain rows, then one Settings tip.
  const consent = make("dl", "gpc-ai-consent");
  const hint = make("p", "gpc-ai-hint");
  const routeNotes = make("p", "gpc-ai-hint");
  const emailPreview = createEmailPreview(document);
  consent.id = `${panel.id}-consent`;
  email.type = "checkbox";
  email.setAttribute("aria-describedby", consent.id);
  option.append(email, "Include full visible email context");
  sharing.append(option, consent, routeNotes, hint);
  const footer = make("div", "gpc-ai-footer");
  const inspect = make("div", "gpc-ai-inspect");
  const json = make("details");
  const data = make("pre", "gpc-ai-json");
  data.tabIndex = 0;
  data.setAttribute("role", "group");
  data.setAttribute("translate", "no");
  data.setAttribute("aria-label", "Exact message data to send");
  json.append(make("summary", "", "Data to send (JSON)"), data);
  for (const summary of [receivesSummary, json.querySelector("summary")]) {
    summary.append(icon(document, "chevron", "gpc-icon gpc-chevron"));
  }
  // The three disclosures sit together, in one order: the email, what the AI receives, the exact JSON.
  inspect.append(emailPreview.details, receives, json);
  const controls = make("div", "gpc-ai-controls");
  const send = button("Send summary for AI review", actions.send, "gpc-scan-button");
  controls.append(button("Cancel", actions.close, "gpc-ai-cancel"), send);
  const sendStatus = make("p", "gpc-ai-send-status gpc-ai-hint");
  sendStatus.setAttribute("role", "status");
  footer.append(inspect, sendStatus, controls);
  preview.append(sharing, footer);
  panel.append(heading, feedback, opinion, recovery, preview);
  email.addEventListener("change", (event) => {
    if (!event.isTrusted) return;
    event.stopPropagation();
    actions.setEmail(email.checked);
  });

  let opinionKey;
  let displayedRequest;
  let sentRequest;
  let shown = null;

  function paintSent(view) {
    const record = view.sent;
    if (record && !sent) buildSent();
    if (!sent) return;
    sent.hidden = !record;
    stop.hidden = !view.showStop;
    if (!record) return;
    sentSettings.hidden = !view.showSentSettings;
    const note = sentNote(sentProviderName(record));
    sentText.textContent = note.text;
    sentSettings.textContent = note.link;
    if (!sentLine.firstChild) sentLine.append(sentText, " ", sentSettings);
    // The disclosure starts closed for each request.
    sentInspect.hidden = !view.showSentInspect;
    if (sentRequest !== record.requestId) {
      sentRequest = record.requestId;
      sentDetails.open = sentJson.open = false;
      renderConsent(
        sentConsent,
        consentRows({ includeEmail: true, email: record.payload.email, route: record.route, account: record.account }),
        { model: record.model },
      );
      sentEmail.paint(record.payload.email);
      sentData.textContent = JSON.stringify(record.payload, null, 2);
    }
  }

  return {
    panel,
    focus: () => title.focus(),
    focusPreview: () => email.focus(),
    focusRecovery: () => (shown?.showRetry ? retry : title).focus(),
    previewContainsFocus: () => preview.contains(document.activeElement),
    // Copies a view from inlineAiView (src/session/ai-panel.js) to the DOM; every decision is made there.
    paint(view) {
      shown = view;
      panel.hidden = view.hidden;
      renderConsent(consent, view.consentRows, { model: view.consentModel });
      routeNotes.textContent = view.routeNotes.join(" ");
      routeNotes.hidden = view.routeNotes.length === 0;
      panel.dataset.phase = view.phase;
      feedback.dataset.kind = view.feedbackKind;
      feedback.textContent = view.feedbackText;
      opinion.setAttribute("aria-busy", String(view.busy));
      opinion.setAttribute("aria-live", view.opinionLive);
      opinion.hidden = !view.showOpinion;
      // A card kept while the panel is closed shows again without its entry animation when the panel reopens.
      if (view.hidden) opinion.querySelector(".gpc-ai-verdict")?.setAttribute("data-animate", "false");
      if (!view.hidden && view.opinionKey !== opinionKey) {
        opinionKey = view.opinionKey;
        opinion.replaceChildren();
        if (view.opinion) {
          const { requestId } = view.opinion.review;
          renderAiVerdict(opinion, { ...view.opinion, animate: displayedRequest !== requestId });
          displayedRequest = requestId;
        }
      }
      retry.hidden = !view.showRetry;
      retry.textContent = view.retryLabel;
      paintSent(view);
      summaryOnly.hidden = !view.showSummaryOnly;
      settingsLink.hidden = !view.showSettings;
      recovery.hidden = !view.showRecovery;
      preview.hidden = !view.showPreview;
      email.checked = view.emailChecked;
      send.textContent = view.sendLabel;
      send.disabled = view.sendDisabled;
      sendStatus.textContent = view.sendStatus;
      sendStatus.hidden = !view.sendStatus;
      if (data.textContent !== view.json) data.textContent = view.json;
      hint.textContent = view.hint;
      hint.hidden = !view.hint;
      emailPreview.paint(view.email);
      renderAiDisclosure(fields, view.payload);
      if (view.closeDisclosures) json.open = receives.open = false;
    },
  };
}
