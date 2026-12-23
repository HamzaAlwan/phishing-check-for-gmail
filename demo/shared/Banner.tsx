import type { CSSProperties, ReactNode } from 'react'
import { Button, Collapse, Roll } from '../kit'
import { GpcIcon } from './icons'
import { BUTTONS, NOT_CHECKED, STORY_LOCAL_RESULT } from './story'
import { HEADER_BUTTON } from './headers-story'
import './gpc.css'
import './headers.css'
import './auto-headers.css'

// The extension's banner above the message, as src/content.js builds it and src/ui/report.js fills it, for the one
// message in shared/story.ts unless `result` names another. Two moments:
//   phase "not-checked"  the label "Not checked" and Check headers: the banner before a result (automatic mode)
//   phase "result"       the result; `open` shows the details, as the real banner does on a warning
// `result` is another message's result (new-sender-story.ts, likely-phishing-story.ts); without it the banner shows
// story.ts's Suspicious result. A result without `details` is the concise low-risk banner: the summary line only,
// no Details button and nothing to open (renderReport's "concise" mode).
// `ai` adds Review with AI, shown when an AI provider is connected (video 4). `aiLabel` is that button's label as
// aiToggleView (src/session/one-click.js) names it ("Hide AI review" while the panel is open); `aiPanel` is the
// inline AI panel, which src/content.js appends to the banner after the details.
// The headers videos add three optional props; without them the banner renders exactly as before:
//   `header`    the header check's state as paintHeader (src/content.js) draws it: "loading" dims Check headers, shows
//               the spinning mark after it and the status line under the buttons; "success" names the button Headers
//               retrieved with its check mark
//   `checking`  the status line's text while loading (HEADER_CHECKING)
//   `sequence`  every result this banner shows in turn, so a later result's details (and an earlier one's summary
//               sentences) stay mounted and the change between them eases instead of popping
// The five videos made after automatic header checks became the default add, all optional (auto-headers.css):
//   result `authNote`         the summary sentence that restates the results row; applyChrome (src/content.js) shows it
//                             only while the details are closed
//   result `unvouched`        the neutral "Can’t vouch" banner's one-line sentence, and `flaggedNote` the count of links
//                             that ask first; its Details button is there (`expandable`) though no video opens it
//   result `summaryAuth`      the results row a concise banner draws in its summary, titled (renderReport's concise
//                             branch)
//   details `auth`            the titled Authentication section after the findings, when no check failed
//   `quiet`                   an automatic header check, as paintHeader draws it since 555468d: while it loads only
//                             Check headers dims; no spinning mark, no status line (a clicked check keeps both)
//   `noteExit="collapse"`     a summary sentence that leaves also gives up its place, so the ones after it close up
//                             (the real banner redraws the summary at once); without it a leaving sentence only fades

export type BannerPhase = 'not-checked' | 'result'

/** The header check, as paintHeader draws it */
export type HeaderCheck = 'idle' | 'loading' | 'success'

/** One finding: its first line (a sentence, or the link comparison), its points and its explanation. */
export interface BannerFinding {
  detail?: string
  /** The link comparison: "Link text <visible> · Destination <host>" */
  link?: { visible: string; host: string }
  points: string
  why: string
}

/** One group of findings under its title (guidance.js GROUP_ORDER); `id` names its data-target, finding-<id>. */
export interface BannerGroup {
  id: string
  title: string
  items: BannerFinding[]
  /** The authentication results renderAuthentication draws after the Authentication group's findings, untitled */
  auth?: AuthResults
}

/** What renderAuthentication draws: the source ("From Gmail") and each method's result */
export interface AuthResults {
  source: string
  methods: readonly { method: string; status: string; text: string }[]
}

/** What the banner shows for one result, every text from the extension's own functions (see the story files). */
export interface BannerResult {
  /** displayRiskLabel(result.label) */
  label: string
  risk: 'safe' | 'unvouched' | 'suspicious' | 'likely-phishing'
  /** Empty where the banner shows none: beside a result without a warning */
  score: string
  unvouched?: string
  flaggedNote?: string
  expandable?: boolean
  /** The summary sentences after the score */
  notes: readonly string[]
  /** The sentence that restates the results row, shown after the score only while the details are closed */
  authNote?: string
  /** A concise banner's results row in its summary, titled Authentication */
  summaryAuth?: AuthResults
  /** The details; absent on the concise low-risk banner */
  details?: {
    actions: readonly string[]
    reassurance: string
    why: readonly string[]
    groups: BannerGroup[]
    /** The line that folds weaker findings on a long warning */
    weak?: { text: string; points: string }
    arithmetic: string
    /** The titled Authentication section after the findings (no check failed, so no Authentication group) */
    auth?: AuthResults
    /** Further lines under the arithmetic (renderReport's note when several authentication checks failed) */
    arithmeticNotes?: readonly string[]
    note: string
  }
}

/** story.ts's Suspicious result, the banner's default */
const DEFAULT_RESULT: BannerResult = STORY_LOCAL_RESULT

export interface BannerProps {
  phase: BannerPhase
  open: boolean
  result?: BannerResult
  ai?: boolean
  aiLabel?: string
  aiPanel?: ReactNode
  className?: string
  header?: HeaderCheck
  checking?: string
  sequence?: readonly BannerResult[]
  noteExit?: 'fade' | 'collapse'
  quiet?: boolean
}

/** The details arrive in reading order, 100ms apart from the first group; the note row follows the arithmetic. */
const delay = (ms: number) => ({ transitionDelay: `${ms}ms` })

export function Banner({ phase, open, result: result_,  ai = false, aiLabel = BUTTONS.ai, aiPanel, className, header, checking, sequence, noteExit = 'fade', quiet = false }: BannerProps) {
  const shown = result_ ?? DEFAULT_RESULT
  const result = phase === 'result'
  const risk = result ? shown.risk : 'not-checked'
  const warning = result && (shown.risk === 'suspicious' || shown.risk === 'likely-phishing')
  // With a sequence, the details of a later result wait mounted and closed while this one has none
  const details = shown.details ?? sequence?.find((item) => item.details)?.details
  const hasDetails = Boolean(shown.details)
  // With a sequence, every result's summary sentences stay mounted; those of another result wait hidden
  const notes = sequence ? [...new Set(sequence.flatMap((item) => item.notes))] : shown.notes
  // The sentence that restates the results row: drawn after the other sentences, only while the details are closed
  const authNotes = [...new Set((sequence ?? [shown]).flatMap((item) => (item.authNote ? [item.authNote] : [])))]
  const detailsOpen = result && open && hasDetails
  const noteShown = (note: string) =>
    result && (shown.notes.includes(note) || (note === shown.authNote && !detailsOpen))
  const summaryAuth = shown.summaryAuth ?? sequence?.find((item) => item.summaryAuth)?.summaryAuth
  // The Authentication section of a later result waits closed while this result has none
  const detailsAuth = details?.auth ?? sequence?.find((item) => item.details?.auth)?.details?.auth
  const groupsEnd = 320 + 100 * (details?.groups.length ?? 0)
  const authAt = groupsEnd + (details?.weak ? 100 : 0)
  const arithmeticAt = authAt + (details?.auth ? 100 : 0)
  return (
    <section
      className={`gpc-banner${className ? ` ${className}` : ''}`}
      data-risk={risk}
      data-target="banner"
      data-header={header}
      aria-label="Phishing check"
    >
      <div className="gpc-banner-heading">
        <div className="gpc-summary" data-target="banner-summary">
          <strong className="gpc-label" data-warning={warning || undefined} data-target="banner-label">
            <span className="gpc-label__mark" aria-hidden>
              <span className="gpc-label__dot" />
              <GpcIcon name={shown.risk === 'likely-phishing' ? 'likely-phishing' : 'suspicious'} className="gpc-label__shape" strokeWidth={2.25} />
            </span>
            {/* The status word rolls on its own pill: the old word leaves upward at its old size as the new one rises in.
                A long word (another result's label) is pinned to its start, so it widens to the right and is never cut at
                its first letter; the default result keeps the roll its video was recorded with. */}
            <Roll className="gpc-label__text" align={result_ ? 'start' : undefined}>{result ? shown.label : NOT_CHECKED}</Roll>
          </strong>
          {(sequence ?? [shown]).some((item) => item.score) && (
          <span className="gpc-summary-note gpc-summary-score" data-hidden={!result || undefined}>
            {sequence ? <Roll align="start">{shown.score}</Roll> : shown.score}
          </span>
          )}
          {result && shown.unvouched && <span className="gpc-summary-note gpc-unvouched-note">{shown.unvouched}</span>}
          {result && shown.flaggedNote && <span className="gpc-flagged-note">{shown.flaggedNote}</span>}
          {[...notes, ...authNotes.filter((note) => !notes.includes(note))].map((note) =>
            noteExit === 'collapse' ? (
            // The sentence's slot closes after it fades, and opens before it fades in
            <span key={note} className="gpc-note-slot" data-open={noteShown(note) || undefined}>
              <span className="gpc-note-slot__clip">
                <span className="gpc-summary-note" data-hidden={!noteShown(note) || undefined}>
                  {note}
                </span>
              </span>
            </span>
            ) : (
            <span key={note} className="gpc-summary-note" data-hidden={!noteShown(note) || undefined}>
              {note}
            </span>
            ),
          )}
          {summaryAuth && (
          // A concise banner's results row (renderAuthentication inline and titled, in the summary). On this banner it
          // takes a line of its own under the label; the line opens as the row fades in.
          <span className="gpc-summary-auth-slot" data-open={(result && shown.summaryAuth) || undefined}>
            <span className="gpc-summary-auth-slot__clip" data-crop>
              <AuthSection auth={summaryAuth} titled target="summary-auth" />
            </span>
          </span>
          )}
        </div>
        <div className="gpc-banner-actions">
          <span className="gpc-reveal" data-open data-first>
            <span className="gpc-reveal__clip">
              <span className="gpc-reveal__pad">
              <Button
                size="large"
                className={header ? 'gpc-button gpc-header-button' : 'gpc-button'}
                data-target="check-headers"
                data-busy={header === 'loading' || undefined}
                data-checked={header === 'success' || undefined}
                icon={header === 'success' ? <span className="gpc-header-check" /> : undefined}
              >
                {header === 'success' ? HEADER_BUTTON.done : BUTTONS.headers}
              </Button>
              </span>
            </span>
          </span>
          {header && !quiet && (
          // The spinning mark after the button while the check runs (gpc-header-mark, report.css); it turns before it
          // shows and keeps turning while it fades
          <span className="gpc-reveal gpc-header-reveal" data-open={header === 'loading' || undefined}>
            <span className="gpc-reveal__clip">
              <span className="gpc-reveal__pad">
                <span className="gpc-header-mark" data-kind="loading" role="img" aria-label={checking} />
              </span>
            </span>
          </span>
          )}
          {ai && (
          <span className="gpc-reveal" data-open>
            <span className="gpc-reveal__clip">
              <span className="gpc-reveal__pad">
              <Button size="large" className="gpc-button" icon={<GpcIcon name="sparkle" />} data-target="review-ai">
                {aiLabel}
              </Button>
              </span>
            </span>
          </span>
          )}
          {(details || shown.expandable) && (
          <span className="gpc-reveal" data-open={(result && (hasDetails || shown.expandable)) || undefined}>
            <span className="gpc-reveal__clip">
              <span className="gpc-reveal__pad">
              <Button
                size="large"
                className="gpc-button"
                trailingIcon={<GpcIcon name="chevron" className={`gpc-icon gpc-chevron${result && open && hasDetails ? " gpc-chevron--up" : ""}`} />}
                data-target="details"
              >
                {BUTTONS.details}
              </Button>
              </span>
            </span>
          </span>
          )}
          {header && !quiet && (
          // The status line under the buttons (gpc-feedback, gmail.css): shown while loading; after a success the
          // button's own label says it, so the line is announced but not drawn
          <span className="gpc-feedback-row" data-open={header === 'loading' || undefined}>
            <span className="gpc-feedback-row__clip">
              <span className="gpc-feedback" data-kind="loading" data-target="header-status">{checking}</span>
            </span>
          </span>
          )}
        </div>
      </div>
      {details && (
      <Collapse open={result && open && hasDetails} className="gpc-details" data-shown={(result && open && hasDetails) || undefined} data-waiting={!hasDetails || undefined}>
        <div className="gpc-report">
          <div className="gpc-extra">
            {/* Why first, then What to do: the order of the extension's details (src/ui/report.js). */}
            <p className="gpc-why-line" style={delay(120)} data-target="why">
              <strong>Why</strong>
              <span>{details.why.join(' ')}</span>
            </p>
            <div className="gpc-guidance" style={delay(220)}>
              <strong>What to do</strong>
              <ol className="gpc-actions">
                {details.actions.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ol>
              <p className="gpc-reassure">{details.reassurance}</p>
            </div>
            {details.groups.map((group, index) => (
            <div key={group.id} className="gpc-group-block" style={delay(320 + 100 * index)} data-target={`finding-${group.id}`}>
              <strong className="gpc-group">{group.title}</strong>
              <ul className="gpc-findings">
                {group.items.map((item) => (
                <li key={item.why} className="gpc-finding">
                  <span className="gpc-finding-line">
                    {item.link ? (
                    <span className="gpc-link-comparison">
                      Link text <bdi>{item.link.visible}</bdi> · Destination{' '}
                      <bdi className="gpc-host" translate="no">
                        <span className="gpc-host-domain">{item.link.host}</span>
                      </bdi>
                    </span>
                    ) : (
                    <span className="gpc-detail">{item.detail}</span>
                    )}{' '}
                    <span className="gpc-points">{item.points}</span>
                  </span>
                  <span className="gpc-why">{item.why}</span>
                </li>
                ))}
              </ul>
              {group.auth && (
              // renderAuthentication, inline and untitled after the group's findings (report.js)
              <section className="gpc-auth gpc-auth-inline" aria-label="Authentication results" data-target={`auth-${group.id}`}>
                <span className="gpc-auth-source">{group.auth.source}</span>
                <dl className="gpc-auth-methods">
                  {group.auth.methods.map((item) => (
                  <div key={item.method}>
                    <dt>
                      <span className="gpc-auth-term">{item.method}</span>
                    </dt>
                    <dd data-status={item.status}>{item.text}</dd>
                  </div>
                  ))}
                </dl>
              </section>
              )}
            </div>
            ))}
            {details.weak && (
            <p className="gpc-weak" style={delay(groupsEnd)} data-target="weak">
              {details.weak.text} <span className="gpc-points">{details.weak.points}</span>
            </p>
            )}
            {detailsAuth && (
            // renderAuthentication, titled, after the findings: no check failed, so there is no Authentication group.
            // When it arrives with a later result in open details, its slot opens and carries the rows under it down.
            <div className="gpc-auth-slot" data-open={Boolean(details.auth) || undefined}>
              <div className="gpc-auth-slot__clip" data-crop>
                <AuthSection auth={detailsAuth} titled target="auth-section" />
              </div>
            </div>
            )}
            <div className="gpc-arithmetic" style={delay(arithmeticAt)}>
              <p className="gpc-note">{details.arithmetic}</p>
              {details.arithmeticNotes?.map((text) => (
              <p key={text} className="gpc-note">
                {text}
              </p>
              ))}
            </div>
            <div className="gpc-note-row" style={delay(arithmeticAt + 40)}>
              <span className="gpc-text-button">{details.note}</span>
            </div>
          </div>
        </div>
      </Collapse>
      )}
      {aiPanel}
    </section>
  )
}

/** renderAuthentication (src/ui/report.js), inline: the title when it stands alone, the source and the three results */
function AuthSection({ auth, titled, target, style }: { auth: AuthResults; titled: boolean; target: string; style?: CSSProperties }) {
  return (
    <section className="gpc-auth gpc-auth-inline gpc-auth-titled" aria-label={titled ? undefined : 'Authentication results'} data-target={target} style={style}>
      {titled && <strong>Authentication</strong>}
      <span className="gpc-auth-source">{auth.source}</span>
      <dl className="gpc-auth-methods">
        {auth.methods.map((item) => (
        <div key={item.method}>
          <dt>
            <span className="gpc-auth-term">{item.method}</span>
          </dt>
          <dd data-status={item.status}>{item.text}</dd>
        </div>
        ))}
      </dl>
    </section>
  )
}
