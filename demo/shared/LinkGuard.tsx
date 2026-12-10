import { Button } from '../kit'
import { MESSAGE } from './story'
import './link-guard.css'

// The extension's two link surfaces, as src/ui/link-guard.js builds them, for the one link in shared/story.ts:
//   <LinkTip show>       the destination tip (#gpc-link-tip) under a flagged link: "Goes to <host>"
//   <LinkWarning show>   the warning dialog a click on that link opens instead of the page
// Both are placed as the real `place()` places them: 6px under the link's box, at the link's left edge. Put them
// inside a positioned wrapper around the link (`.gpc-link-anchor`), after the link.
//
// The texts are not written for the video: they are what the extension returns for this link. linkWarning
// (src/detection/click-risk.js) on the analyzed message gives kind "mismatch", text "larkfield.example/verify",
// destination and registrable "larkfield-verify.example"; splitHost (src/ui/host.js) gives no prefix, so the host
// is one domain span. For a mismatch the dialog leaves out its reason sentence (link-guard.js, showDialog), so the
// video shows none. Re-run reports/demo-probe/probe-link.mjs (kept out of git) after any rule change.

export const LINK_GUARD = {
  /** showTip: tip.replaceChildren("Goes to ", renderHost(...)) */
  tipLead: 'Goes to ',
  /** linkWarning(...).destination; its registrable domain is the whole host */
  host: 'larkfield-verify.example',
  /** showDialog: the title paragraph */
  title: 'Check this link before opening it',
  /** showDialog: the facts list, row("Link text", …) and row("Goes to", …); the text is linkWarning(...).text */
  facts: { linkText: 'Link text', linkValue: MESSAGE.link.text, goesTo: 'Goes to' },
  /** showDialog: the source label and the two buttons */
  source: 'Phishing Check',
  cancel: 'Cancel',
  proceed: 'Open anyway',
} as const

/** renderHost (src/ui/host.js): a bdi with the registrable domain in its own span (no prefix for this host). */
function Host() {
  return (
    <bdi className="gpc-host" translate="no" dir="ltr">
      <span className="gpc-host-domain">{LINK_GUARD.host}</span>
    </bdi>
  )
}

/** The destination tip. `via` is how it was opened: hover, or focus returned to the link. */
export function LinkTip({ show, via = 'hover' }: { show: boolean; via?: 'hover' | 'focus' }) {
  return (
    <div className="gpc-link-tip" role="tooltip" data-show={show || undefined} data-via={via} data-target="link-tip">
      {LINK_GUARD.tipLead}
      <Host />
    </div>
  )
}

/** The click warning. The real one is removed at once on Cancel; here it fades out quickly so the close reads. */
export function LinkWarning({ show }: { show: boolean }) {
  return (
    <div className="gpc-link-warning" role="alertdialog" data-show={show || undefined} data-target="link-warning">
      <p className="gpc-link-warning-title">{LINK_GUARD.title}</p>
      <dl className="gpc-link-warning-facts">
        <div className="gpc-link-warning-row">
          <dt>{LINK_GUARD.facts.linkText}</dt>
          <dd>
            <bdi>{LINK_GUARD.facts.linkValue}</bdi>
          </dd>
        </div>
        <div className="gpc-link-warning-row">
          <dt>{LINK_GUARD.facts.goesTo}</dt>
          <dd>
            <Host />
          </dd>
        </div>
      </dl>
      <div className="gpc-link-warning-actions">
        <span className="gpc-link-warning-source">{LINK_GUARD.source}</span>
        <Button size="large" className="gpc-button gpc-link-cancel" data-target="link-cancel">
          {LINK_GUARD.cancel}
        </Button>
        <Button size="large" className="gpc-button gpc-link-open" data-target="link-open">
          {LINK_GUARD.proceed}
        </Button>
      </div>
    </div>
  )
}
