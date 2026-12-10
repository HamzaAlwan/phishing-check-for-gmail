import { Camera, Stage, clock, type Act, type Rect } from '../../kit'
import { AiPanel, type AiPhase } from '../../shared/AiPanel'
import { TOGGLE } from '../../shared/ai-story'
import { Banner, type BannerPhase, type HeaderCheck } from '../../shared/Banner'
import { HEADER_BUTTON } from '../../shared/headers-story'
import { BodyFiller, InboxList, MailWindow, MessageView, type MailRow, type MailView } from '../../shared/MailShell'
import { STAGE } from '../../shared/stage'
import { MESSAGE, STORY_HEADER_RESULT, STORY_LOCAL_RESULT } from '../../shared/story'
import './ai.css'

// Video 4, the AI second opinion, in the default flow (a preview before anything leaves the browser).
//
// The inbox, the suspicious message unread at the top. The cursor opens it: "Not checked" for a moment, then the local
// result lands with its details open, as the real banner opens them on a warning, and an AI connection adds "Review
// with AI". The header check runs on its own ("Check Gmail headers automatically" is on by default): only Check headers
// dims while it runs (an automatic check is quiet: no spinning mark, no status line); then Headers retrieved, and the details gain the Authentication section
// (SPF, DKIM and DMARC pass for the look-alike domain; the verdict stays). The cursor clicks Review with AI: as in src/content.js the details close and the panel opens under the banner in its
// preview, and the button now says "Hide AI review". The view eases in (1.24x) so the consent reads at README width:
// the email choice, what is sent, to which route and model, what is redacted. The cursor clicks Send; the preview
// gives way to the waiting line; the verdict card arrives beside the local result, its label and evidence in the
// extension's own words, and holds (the poster). With the details closed, the summary shows the sentence for passed
// authentication beside the score, as applyChrome does. The video ends there; the next loop starts with a cut.

type S = {
  view: MailView
  phase: BannerPhase
  /** Which result the banner shows: the local one, then the one with the headers */
  headers: boolean
  header: HeaderCheck
  /** The banner's details: open on arrival (a warning), closed when the AI panel opens over them */
  details: boolean
  ai: AiPhase
  /** The waiting line, held a moment past the answer */
  waiting: boolean
  focus: Rect | null
}

const initial: S = { view: 'inbox', phase: 'not-checked', headers: false, header: 'idle', details: false, ai: 'closed', waiting: false, focus: null }
const poster: S = { view: 'message', phase: 'result', headers: true, header: 'success', details: false, ai: 'success', waiting: false, focus: null }

/** One loop, exactly. The script pads its end to this length, so the recorder and the scene agree. */
export const LOOP_MS = 14_400
/** The frame that tells the story alone: the AI's card beside the local result, eased in. */
export const POSTER_MS = 10_100
/** The video ends on the result; the next loop starts with a cut (see the top of the script). */
export const ENDS_WITH_CUT = true

const ZOOM = 1.24

const ROWS: MailRow[] = [
  { id: 'story', unread: true, from: MESSAGE.sender.name, subject: MESSAGE.subject, date: '9:41 AM', snippet: 220 },
  { id: 'r1', unread: true, bars: [96, 150, 200, 44] },
  { id: 'r2', bars: [110, 120, 236, 40] },
  { id: 'r3', bars: [84, 168, 180, 46] },
  { id: 'r4', bars: [120, 132, 220, 40] },
  { id: 'r5', bars: [92, 176, 168, 44] },
  { id: 'r6', bars: [104, 140, 210, 40] },
  { id: 'r7', bars: [88, 160, 190, 46] },
  { id: 'r8', bars: [116, 124, 230, 40] },
  { id: 'r9', bars: [98, 150, 200, 44] },
  { id: 'r10', bars: [108, 136, 186, 40] },
  { id: 'r11', bars: [90, 170, 214, 46] },
  { id: 'r12', bars: [112, 128, 196, 40] },
  { id: 'r13', bars: [94, 158, 222, 44] },
  { id: 'r14', bars: [106, 144, 178, 40] },
]

/** The toolbar's empty middle, above the story row: the rest in the list, and the loop's first and last point */
const REST = { x: 720, y: 164 }
const ROW_CLICK = { at: 'row-story', x: 0.82, y: 0.55 }
/** While the result and the panel are read: the empty title row of the panel, right of "AI second opinion" */
const PANEL_REST = { at: 'ai-panel', x: 0.86, y: 0.035 }
/** While the local result and the header check land: empty surface at the stage's foot, away from every button */
const READ_REST = { x: 1120, y: 768 }

/** The room around the banner so the camera eases in to exactly ZOOM with the banner centred across */
const FOCUS_PAD = (banner: Rect) => (STAGE.width / ZOOM - banner.width) / 2

async function script(a: Act<S>) {
  // A cut, not a transition: the previous loop ended on the verdict card, zoomed in.
  await a.snap({ ...initial })
  a.place(REST)
  await a.move(REST, { duration: 0 })
  // The loop's clock starts here, after the reset, so the padding at the end fills exactly LOOP_MS from this mark and
  // no frame of the next loop's reset falls inside the recording.
  const start = clock.now()
  a.mark('start')
  await a.wait(500)

  // Open the message: the panel changes from the list to the message
  a.mark('open')
  await a.click(ROW_CLICK)
  await a.set({ view: 'message' })
  await a.wait(150)
  void a.move(READ_REST, { duration: 700 })
  // Automatic mode: "Not checked" shows only for a moment
  await a.wait(300)

  // The local result lands, its details open on a warning
  a.mark('result')
  await a.set({ phase: 'result', details: true })

  // The header check starts by itself (the default); kept short
  await a.wait(250)
  a.mark('checking')
  await a.set({ header: 'loading' })
  await a.wait(1000)
  a.mark('headers')
  await a.set({ header: 'success', headers: true })
  await a.wait(500)

  // To Review with AI
  await a.move({ at: 'review-ai', x: 0.95, y: 0.82 }, { duration: 650 })
  await a.wait(120)

  // Review with AI: the details close and the panel opens in its preview; the button becomes Hide AI review
  a.mark('review')
  await a.click({ at: 'review-ai', x: 0.95, y: 0.82 })
  await a.set({ details: false, ai: 'preview' })
  void a.move(PANEL_REST, { duration: 650 })
  await a.wait(700)

  // Ease in on the banner so the consent reads
  a.mark('zoom')
  await a.set({ focus: a.rect('banner', { layout: true }) })
  await a.wait(2100)

  // Send
  a.mark('send')
  await a.click({ at: 'ai-send', x: 0.94, y: 0.86 })
  await a.set({ ai: 'loading', waiting: true })
  void a.move(PANEL_REST, { duration: 600 })
  await a.wait(1300)

  // The answer: the card arrives under the local result
  a.mark('verdict')
  await a.set({ ai: 'success' })
  await a.wait(220)
  await a.set({ waiting: false })
  await a.wait(680)
  a.mark('payoff')
  await a.wait(2000)

  // The video ends here, on the AI's card beside the local result. The next loop starts with a cut back to the inbox
  // (the reset at the top).

  const left = LOOP_MS - (clock.now() - start)
  if (left < 300) console.warn(`[ai] the script needs ${Math.round(LOOP_MS - left + 300)}ms; raise LOOP_MS`)
  await a.wait(Math.max(0, left))
}

export default function AiScene() {
  return (
    <Stage
      width={STAGE.width}
      height={STAGE.height}
      initial={initial}
      poster={poster}
      script={script}
      cursor={{ at: REST }}
      fidelity="standard"
      className="sc-ai"
    >
      {(s) => (
        <Camera focus={s.focus} pad={s.focus ? FOCUS_PAD(s.focus) : 0} max={ZOOM}>
          <MailWindow
            view={s.view}
            inbox={<InboxList rows={ROWS} />}
            message={
              <MessageView
                subject={MESSAGE.subject}
                sender={MESSAGE.sender}
                date={MESSAGE.date}
                banner={
                  <Banner
                    phase={s.phase}
                    open={s.details}
                    result={s.headers ? STORY_HEADER_RESULT : STORY_LOCAL_RESULT}
                    sequence={[STORY_LOCAL_RESULT, STORY_HEADER_RESULT]}
                    header={s.header}
                    checking={HEADER_BUTTON.checking}
                    noteExit="collapse"
                    quiet
                    ai
                    aiLabel={s.ai === 'closed' ? TOGGLE.closed : TOGGLE.open}
                    aiPanel={<AiPanel phase={s.ai} waiting={s.waiting} />}
                  />
                }
                body={
                  <>
                    <p>
                      {MESSAGE.bodyBefore}
                      <span className="mc-link gpc-flag" data-flagged={s.phase === 'result' || undefined} data-target="link">
                        {MESSAGE.link.text}
                      </span>
                      {MESSAGE.bodyAfter}
                    </p>
                    <BodyFiller widths={[640, 600, 420]} />
                  </>
                }
              />
            }
          />
        </Camera>
      )}
    </Stage>
  )
}
