// What the extension's inline AI panel shows for the fictional message in story.ts, and the one illustrated answer.
//
// Not written for the video: every string is what the extension's own functions return for this message, on the
// route the extension offers by default (DEFAULT_PROVIDER "openrouter", DEFAULT_MODEL "gpt-6-luna" in
// src/ai/providers.js), with the default "Include the email in AI reviews by default" on (extension/options.html,
// src/ai/connection.js), one-click off. Re-run reports/demo-probe-ai/probe.mjs (kept out of git) after a change:
//   analyzeMessage + buildPayload + buildEmailContext   the payload (validatePayload says it is valid)
//   inlineAiView (src/session/ai-panel.js)              the phases, consent rows, send label, hint, waiting text
//   consentRows / describeRoute                         "OpenRouter → Azure (OpenAI GPT-6 Luna)"
//   aiToggleView (src/session/one-click.js)             the banner button's label
//   requestOpinion (src/ai/opinion.js), stubbed fetch   the illustrated answer, parsed as a real response is
//   verdictView (src/ui/ai-verdict.js)                  the card's label, agreement chip and evidence labels
// Checked again on 2026-11-26 with the headers read, as the default now does before the reader asks the AI
// (reports/autoheaders-probe/ai-probe.mjs, the header block MESSAGE_HEADERS in story.ts): buildPayload then sends
// authentication { spf: "pass", dkim: "pass", dmarc: "pass" }, authenticationSource "gmail" and replyTo
// "no-difference-reported" instead of "not-checked" (validatePayload: valid). Those fields show only inside the closed
// disclosure "What the AI receives". Every string below is unchanged: the consent rows, the send label (not disabled),
// the hint, the disclosure labels, the waiting line, the illustrated answer through requestOpinion and verdictView, and
// the scope line, which names only the email choice.

/** The banner button (aiToggleView): closed with no review, and while the panel is open. */
export const TOGGLE = { closed: 'Review with AI', open: 'Hide AI review' } as const

/** src/ui/inline-ai.js */
export const PANEL = {
  title: 'AI second opinion',
  emailOption: 'Include full visible email context',
  /** The three disclosures, closed (createEmailPreview's label with the body's length; the two summaries) */
  disclosures: ['Preview email content (87 characters of body text)', 'What the AI receives', 'Data to send (JSON)'],
  cancel: 'Cancel',
  /** inlineAiView sendLabel with the email box ticked (the default) */
  send: 'Send email context for AI review',
  /** POPUP_COPY.aiWaiting (src/session/present.js) */
  waiting: 'Waiting for the AI review…',
  /** retryLabel({ kind: "success" }) */
  again: 'Start another AI review',
} as const

/** consentRows (src/ui/ai-disclosure.js); the To row's model name is drawn strong (renderConsent). */
export const CONSENT = {
  rows: [
    [
      'Sends',
      'The check summary, plus the subject, sender address and body text (87 characters), which can include quoted replies.',
    ],
    ['To', 'OpenRouter → Azure (OpenAI GPT-6 Luna). Billed to your OpenRouter account.'],
    ['Redacted', 'Labelled passwords and codes only; other secrets can remain.'],
  ] as [string, string][],
  model: 'GPT-6 Luna',
  /** SETTINGS_TIP, shown while the email is included */
  hint: 'To make the summary-only review the default, turn off “Include the email in AI reviews by default” in Settings.',
}

/**
 * The illustrated answer. The model's JSON { verdict, reason, evidence } went through requestOpinion's parser and
 * verdictView; the label, the chip and the evidence labels are the extension's fixed words (VERDICTS, EVIDENCE in
 * src/session/review.js), the reason is the model's one sentence.
 */
export const VERDICT = {
  verdict: 'suspicious',
  label: 'Suspicious',
  agreement: 'Matches the local check',
  reason:
    'The sender name shows a bank address, but the message comes from another domain, and the link opens a different site than its text names.',
  lead: 'Based on',
  evidence: ['Sender identity', 'Link destination'],
  /** renderAiVerdict's scope line: review.includeEmail, review.startedAt (en-US, the recording's clock) */
  scope: 'Reviewed · Check summary and email · Nov 26, 2026, 9:44 AM',
} as const
