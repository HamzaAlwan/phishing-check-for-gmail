import { Camera, Stage, clock, type Act, type Rect } from '../kit'
import { Banner, type BannerPhase, type HeaderCheck } from './Banner'
import { BodyFiller, InboxList, MailWindow, MessageView, type MailRow, type MailView } from './MailShell'
import { STAGE } from './stage'
import { HEADER_BUTTON, HEADER_RESULT, HEADERS_MESSAGE as MESSAGE, LOCAL_RESULT } from './headers-story'
import './headers.css'

// The two headers videos, one component: the same message, the same two results and the same framing; only what starts
// the header check differs.
//   trigger "auto"   the default (Check Gmail headers automatically on): the check starts by itself as the local
//                    result lands (src/content.js runs it in the same pass that draws that result; the video lets the
//                    result show first, 200 ms ahead), and it is quiet: only Check headers dims while it loads
//   trigger "click"  the setting turned off: nothing more happens until the cursor clicks Check headers; a clicked
//                    check shows the spinning mark and "Checking headers…"
// The inbox, with the bank's message unread at the top. The cursor opens it: the panel changes from the list to the
// message in place. "Not checked" shows only for a moment (automatic mode) and the local result lands on its own: Low
// risk in available checks, 0 / 100, "Authentication was not checked." Then the header check runs: Check headers dims
// (and, for a click only, the mark spins after it and "Checking headers…" opens a line under the buttons). It ends: the button says Headers
// retrieved with its check, the label rolls to Suspicious, the score to 25 / 100, the card turns amber and the details
// open with the Authentication group, its two failed checks and the SPF, DKIM and DMARC results. The view eases in
// (1.24x) on the banner from its top through those results, and the video ends there; the next loop starts with a cut.
//
// The row carries no risk marker: the extension's inbox rule gives this sender none, so the video shows none.
//
// Real strings: the sender name, the subject and the time in the row; in the message the subject, the sender name and
// address, the body's two sentences, and the banner.

export type HeadersTrigger = 'auto' | 'click'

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
/** Where it waits while the result is read: empty surface at the foot of the stage, right of the text, clear of the
 * banner's words both before and after the details open and the view eases in. */
const READ_REST = { x: 1150, y: 772 }
/** Where it presses Check headers: in the button's right padding, below the middle, so the arrow never covers the
 * label. */
const HEADERS_CLICK = { at: 'check-headers', x: 0.93, y: 0.62 }

/** The camera's room around the banner, so it eases in to exactly ZOOM with the banner centred across. */
const FOCUS_PAD = (banner: Rect) => (STAGE.width / ZOOM - banner.width) / 2

/** What the view eases in on: the banner from its top through the authentication results, the subject of the video. */
function payoffRect(a: Act<S>): Rect {
  const banner = a.rect('banner', { layout: true })
  const auth = a.rect('auth-authentication', { layout: true })
  return { x: banner.x, y: banner.y, width: banner.width, height: auth.y + auth.height - banner.y }
}

/** The script for one trigger. Both share the opening and the local result's moment, and end on the same framing. */
function scriptFor(trigger: HeadersTrigger, loopMs: number) {
  return async function script(a: Act<S>) {
    // A cut, not a transition: the previous loop ended on the result, zoomed in. Everything returns to the opening
    // frame at once, with the cursor back at its rest point; a hover left from the last loop is cleared.
    await a.snap({ ...initial })
    a.place(REST)
    await a.move(REST, { duration: 0 })
    // The loop's clock starts here, after the reset, so the padding at the end fills exactly the loop from this mark
    // and no frame of the next loop's reset falls inside the recording.
    const start = clock.now()
    a.mark('start')
    await a.wait(900)

    // Open the message: the panel changes from the list to the message
    a.mark('open')
    await a.click(ROW_CLICK)
    await a.set({ view: 'message' })
    await a.wait(150)
    void a.move(READ_REST, { duration: 700 })
    // Automatic mode, the extension's default: the local check runs on its own as the message opens, so "Not checked"
    // shows only for a moment.
    await a.wait(300)

    // The local result lands: the concise low-risk banner
    a.mark('result')
    await a.set({ phase: 'result' })

    if (trigger === 'auto') {
      // The setting is on: the header check starts by itself
      await a.wait(200)
      a.mark('checking')
      await a.set({ header: 'loading' })
      await a.wait(1000)
    } else {
      // The default: the reader asks for the header check with one click
      await a.wait(500)
      await a.move(HEADERS_CLICK, { duration: 650 })
      await a.wait(120)
      await a.click(HEADERS_CLICK)
      a.mark('checking')
      await a.set({ header: 'loading' })
      // Off the button once it is pressed, to the same resting place as the other video
      void a.move(READ_REST, { duration: 650 })
      await a.wait(1100)
    }

    // The headers are in: the button says so, the verdict rises and the details open with the Authentication group
    a.mark('headers')
    await a.set({ header: 'success', headers: true, open: true })
    await a.wait(1000)

    // Ease in on the banner through the authentication results, readable at README width
    a.mark('zoom')
    await a.set({ focus: payoffRect(a) })
    await a.wait(1100)
    a.mark('payoff')

    // The video ends on the result. The next loop starts with a cut back to the inbox (the reset at the top).
    const left = loopMs - (clock.now() - start)
    if (left < 1500) console.warn(`[headers-${trigger}] the payoff holds only ${Math.round(left)}ms; raise the loop`)
    await a.wait(Math.max(0, left))
  }
}

export function HeadersScene({ trigger, loopMs, className }: { trigger: HeadersTrigger; loopMs: number; className: string }) {
  return (
    <Stage
      width={STAGE.width}
      height={STAGE.height}
      initial={initial}
      poster={poster}
      script={scriptFor(trigger, loopMs)}
      cursor={{ at: REST }}
      fidelity="standard"
      className={className}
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
                    result={s.headers ? HEADER_RESULT : LOCAL_RESULT}
                    sequence={[LOCAL_RESULT, HEADER_RESULT]}
                    header={s.header}
                    checking={HEADER_BUTTON.checking}
                    quiet={trigger === 'auto'}
                  />
                }
                body={
                  <>
                    <p>{MESSAGE.body}</p>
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
