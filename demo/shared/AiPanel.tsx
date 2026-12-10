import { Button, Collapse } from '../kit'
import { CONSENT, PANEL, VERDICT } from './ai-story'
import { GpcIcon } from './icons'
import './ai-panel.css'

// The extension's inline AI panel under the banner, as src/ui/inline-ai.js builds it and paints each phase from
// inlineAiView (src/session/ai-panel.js), in the default flow (a preview before anything is sent):
//   closed    the panel is not open
//   preview   the consent: the email choice (ticked by default), the three rows of what is sent, to whom and what
//             is redacted, the Settings tip, the three disclosures (closed, their default), Cancel and Send
//   loading   the waiting line; the preview is gone
//   success   the verdict card (src/ui/ai-verdict.js renderAiVerdict) and Start another AI review
//
// Motion: the real panel's row eases open (gmail.css .gpc-ai-region) and the card glides 4px in (report.css
// gpc-verdict-in); between phases the real panel changes height at once. The video eases those changes so they can
// be followed; the end states are the real ones. Targets: "ai-panel", "ai-send", "ai-card".

export type AiPhase = 'closed' | 'preview' | 'loading' | 'success'

/** `waiting` holds the waiting line a moment after the answer arrives, so the card comes in under it rather than
 * into an empty band; it defaults to the loading phase. */
export function AiPanel({ phase, waiting = phase === 'loading' }: { phase: AiPhase; waiting?: boolean }) {
  return (
    <Collapse open={phase !== 'closed'} solid className="gpc-ai-region">
      <section className="gpc-ai-inline" data-phase={phase} aria-label="AI second opinion" data-target="ai-panel">
        <header className="gpc-ai-heading">
          <div className="gpc-ai-title">
            <GpcIcon name="sparkle" />
            {PANEL.title}
          </div>
        </header>
        <Collapse open={waiting}>
          <p className="gpc-feedback" data-kind="loading" role="status">
            {PANEL.waiting}
          </p>
        </Collapse>
        <Collapse open={phase === 'success'} reveal="drop">
          <div className="gpc-ai-opinion">
            <VerdictCard />
          </div>
        </Collapse>
        <Collapse open={phase === 'success'}>
          <div className="gpc-ai-recovery">
            <Button size="large" className="gpc-button">
              {PANEL.again}
            </Button>
          </div>
        </Collapse>
        <Collapse open={phase === 'preview'}>
          <Preview />
        </Collapse>
      </section>
    </Collapse>
  )
}

function Preview() {
  return (
    <div className="gpc-ai-preview">
      <div className="gpc-ai-sharing">
        <label className="gpc-ai-email-choice">
          <input type="checkbox" checked readOnly tabIndex={-1} />
          {PANEL.emailOption}
        </label>
        <dl className="gpc-ai-consent">
          {CONSENT.rows.map(([label, value]) => (
            <Row key={label} label={label} value={value} />
          ))}
        </dl>
        <p className="gpc-ai-hint">{CONSENT.hint}</p>
      </div>
      <div className="gpc-ai-footer">
        <div className="gpc-ai-inspect">
          {PANEL.disclosures.map((text) => (
            <div key={text} className="gpc-ai-summary">
              <span>{text}</span>
              <GpcIcon name="chevron" className="gpc-icon gpc-chevron" />
            </div>
          ))}
        </div>
        <div className="gpc-ai-controls">
          <Button size="large" variant="ghost" className="gpc-button gpc-ai-cancel">
            {PANEL.cancel}
          </Button>
          <Button size="large" variant="primary" className="gpc-button gpc-scan-button" data-target="ai-send">
            {PANEL.send}
          </Button>
        </div>
      </div>
    </div>
  )
}

/** renderConsent: the To row draws the model's name strong. */
function Row({ label, value }: { label: string; value: string }) {
  const at = label === 'To' ? value.lastIndexOf(CONSENT.model) : -1
  return (
    <>
      <dt>{label}</dt>
      <dd data-row={label === 'To' ? 'route' : undefined} data-target={label === 'To' ? 'ai-route' : undefined}>
        {at >= 0 ? (
          <>
            {value.slice(0, at)}
            <strong className="gpc-ai-model">{CONSENT.model}</strong>
            {value.slice(at + CONSENT.model.length)}
          </>
        ) : (
          value
        )}
      </dd>
    </>
  )
}

/** renderAiVerdict for a verdict that matches the local check: the head, the reason, the evidence, the scope. */
function VerdictCard() {
  return (
    <div className="gpc-ai-verdict" data-verdict={VERDICT.verdict} data-target="ai-card">
      <div className="gpc-ai-verdict-head">
        <GpcIcon name="suspicious" className="gpc-icon gpc-ai-verdict-icon" />
        <strong className="gpc-ai-verdict-label">{VERDICT.label}</strong>
        <span className="gpc-ai-agreement" data-agrees="true">
          <GpcIcon name="agree" />
          {VERDICT.agreement}
        </span>
      </div>
      <p className="gpc-ai-reason">{VERDICT.reason}</p>
      <div className="gpc-ai-evidence" role="list" aria-label="Evidence the AI named">
        <span className="gpc-ai-evidence-lead" aria-hidden>
          {VERDICT.lead}
        </span>
        {VERDICT.evidence.map((label) => (
          <span key={label} role="listitem">
            {label}
          </span>
        ))}
      </div>
      <p className="gpc-note gpc-review-scope">{VERDICT.scope}</p>
    </div>
  )
}
