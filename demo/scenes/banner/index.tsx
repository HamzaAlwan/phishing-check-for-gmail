import { Camera, Stage, clock, type Act, type Rect } from '../../kit'
import { Banner, type BannerPhase, type HeaderCheck } from '../../shared/Banner'
import { HEADER_BUTTON } from '../../shared/headers-story'
import { BodyFiller, InboxList, MailWindow, MessageView, type MailRow, type MailView } from '../../shared/MailShell'
import { STAGE } from '../../shared/stage'
import { MESSAGE, STORY_HEADER_RESULT, STORY_LOCAL_RESULT } from '../../shared/story'
import './banner.css'

// Video 1, the banner. The inbox, with the suspicious message unread at the top. The cursor opens it: the panel
// changes from the list to the message in place. The extension's banner above the body says "Not checked", then
// the check lands: the label rolls to Suspicious, the score and the summary arrive, and the details open on their
// own (as the real banner does on a warning) with why, what to do, and the two findings; the link the Links
// finding names gets the extension's wavy underline. Then the header check runs on its own ("Check Gmail headers
// automatically" is on by default): only Check headers dims while it runs: an automatic check is quiet (no spinning
// mark, no status line; src/content.js paintHeader). The headers are in: the button says Headers retrieved, "Authentication was not checked." leaves
// (the sentence for passed authentication stays hidden while the details are open) and the details gain the
// Authentication section: SPF, DKIM and DMARC pass for the look-alike domain, and the verdict stays Suspicious, 50.
// The view eases in on the banner (1.24x) so the reasons read at README width, and holds. The video ends there; the
// next loop starts with a cut.
//
// The row carries no risk marker: the extension's inbox rule gives this sender none, so the video shows none.
//
// Real strings: the sender name, the subject and the time in the row; in the message the subject, the sender name
// and address, the body's one sentence with the link, and the banner.

type S = {
  view: MailView
  phase: BannerPhase
  /** Which result the banner shows: the local one, then the one with the headers */
  headers: boolean
  header: HeaderCheck
  open: boolean
  /** The camera's framing, or null for the whole stage */
  focus: Rect | null
}

const initial: S = { view: 'inbox', phase: 'not-checked', headers: false, header: 'idle', open: false, focus: null }
const poster: S = { view: 'message', phase: 'result', headers: true, header: 'success', open: true, focus: null }

/** One loop, exactly. The script pads its end to this length, so the recorder and the scene agree. */
export const LOOP_MS = 8_500
/** The frame that tells the story alone: the result, its reasons and the flagged link, eased in. */
export const POSTER_MS = 6_200
/** The video ends on the result; the next loop starts with a cut (see the top of the script). */
export const ENDS_WITH_CUT = true

/** How far the view eases in on the message column for the payoff. */
const ZOOM = 1.24

// The story row and the quiet rows under it: real words only on the story's message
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

/** Where the cursor rests between beats in the list: the toolbar's empty middle, just above the story row. */
const REST = { x: 720, y: 164 }
/** Where it opens the message: on the row, right of the subject, off its words. */
const ROW_CLICK = { at: 'row-story', x: 0.82, y: 0.55 }
/** Where it waits while the result is read: empty body to the right of the message's one sentence, clear of the
 * banner both before and after the view eases in. */
const READ_REST = { x: 1120, y: 768 }

/** The camera's room around the banner, so it eases in to exactly ZOOM with the banner centred across and clear
 * of the feathered edge. Vertically the view rests on the stage's foot (the camera never leaves the scene), which
 * keeps the subject, the sender and the flagged link in the shot. */
const FOCUS_PAD = (banner: Rect) => (STAGE.width / ZOOM - banner.width) / 2

/** What the view eases in on: the banner from its top through the Authentication section. With that section the whole
 * banner no longer fits the push-in clear of the feathered edge; the arithmetic and the note row under it may run
 * toward the foot, as the window does. */
function payoffRect(a: Act<S>): Rect {
  const banner = a.rect('banner', { layout: true })
  const auth = a.rect('auth-section', { layout: true })
  return { x: banner.x, y: banner.y, width: banner.width, height: auth.y + auth.height - banner.y }
}

async function script(a: Act<S>) {
  // A cut, not a transition: the previous loop ended on the result, zoomed in. Everything returns to the opening
  // frame at once, with the cursor back at its rest point.
  await a.snap({ ...initial })
  a.place(REST)
  await a.move(REST, { duration: 0 })
  // The loop's clock starts here, after the reset, so the padding at the end fills exactly LOOP_MS from this mark and
  // no frame of the next loop's reset falls inside the recording.
  const start = clock.now()
  a.mark('start')
  await a.wait(900)

  // Open the message: the panel changes from the list to the message
  a.mark('open')
  await a.click(ROW_CLICK)
  await a.set({ view: 'message' })
  await a.wait(150)
  void a.move(READ_REST, { duration: 700 })
  // Automatic mode, the extension's default: the check runs on its own as the message opens, so "Not checked"
  // shows only for a moment. A longer hold reads as Manual mode, where nothing happens until a click.
  await a.wait(300)

  // The check lands: the label rolls, the score and summary arrive, the details open on a warning
  a.mark('result')
  await a.set({ phase: 'result', open: true })

  // The header check starts by itself (the default setting); kept short, the headers video dwells on it
  await a.wait(250)
  a.mark('checking')
  await a.set({ header: 'loading' })
  await a.wait(1000)

  // The headers are in: everything passes for the look-alike domain, and the verdict stays
  a.mark('headers')
  await a.set({ header: 'success', headers: true })
  await a.wait(800)

  // Ease in on the message column so the reasons read at README width
  a.mark('zoom')
  await a.set({ focus: payoffRect(a) })
  await a.wait(1100)
  a.mark('payoff')
  await a.wait(2000)

  // The video ends here, on the result. The next loop starts with a cut back to the inbox (the reset at the top).

  const left = LOOP_MS - (clock.now() - start)
  if (left < 300) console.warn(`[banner] the script needs ${Math.round(LOOP_MS - left + 300)}ms; raise LOOP_MS`)
  await a.wait(Math.max(0, left))
}

export default function BannerScene() {
  return (
    <Stage
      width={STAGE.width}
      height={STAGE.height}
      initial={initial}
      poster={poster}
      script={script}
      cursor={{ at: REST }}
      fidelity="standard"
      className="sc-banner"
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
                    open={s.open}
                    result={s.headers ? STORY_HEADER_RESULT : STORY_LOCAL_RESULT}
                    sequence={[STORY_LOCAL_RESULT, STORY_HEADER_RESULT]}
                    header={s.header}
                    checking={HEADER_BUTTON.checking}
                    noteExit="collapse"
                    quiet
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
