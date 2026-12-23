import { Camera, Stage, clock, type Act, type Rect } from '../../kit'
import { Banner } from '../../shared/Banner'
import { CAPTION_AUTO, HEADER_BUTTON, HEADER_RESULT, HEADERS_MESSAGE as MESSAGE } from '../../shared/headers-story'
import { BodyFiller, InboxList, MailWindow, MessageView, type MailRow, type MailView } from '../../shared/MailShell'
import { STAGE } from '../../shared/stage'
import './headers.css'

// The headers video, with the default settings ("Check Gmail headers automatically" is on by default). The inbox, with
// the bank's message unread at the top. The cursor opens it: the sender is the bank's own address and nothing on screen
// is wrong, so the local check has nothing to act on and draws no banner. The extension reads the headers without a
// click; Gmail reports that SPF and DMARC failed, and the Suspicious banner appears with its details open. The view
// eases in (1.24x) on the banner through the authentication results, and the video ends there; the next loop starts
// with a cut.
//
// The row carries no risk marker: the extension's inbox rule gives this sender none, so the video shows none.
//
// Real strings: the row, the message and the banner (shared/headers-story.ts). That the banner is absent before the
// headers and what it says after them were watched in the built extension (reports/demo-probe/headers-appear.mjs, kept
// out of git).

type S = {
  view: MailView
  /** The headers are read and the warning is up */
  warned: boolean
  /** The camera's framing, or null for the whole stage */
  focus: Rect | null
}

const initial: S = { view: 'inbox', warned: false, focus: null }
const poster: S = { view: 'message', warned: true, focus: null }

/** One loop, exactly. The script pads its end to this length, so the recorder and the scene agree. */
export const LOOP_MS = 8_600
/** The frame that tells the story alone: the Suspicious verdict and the Authentication group. */
export const POSTER_MS = 8_100
/** The video ends on the result; the next loop starts with a cut (see the top of the script). */
export const ENDS_WITH_CUT = true
/** For the README: what the reader is looking at. */
export const CAPTION = CAPTION_AUTO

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
/** Where it waits while the message is read: empty surface at the foot of the stage, right of the text, clear of the
 * banner's words. */
const READ_REST = { x: 1150, y: 772 }

/** The camera's room around the banner, so it eases in to exactly ZOOM with the banner centred across. */
const FOCUS_PAD = (banner: Rect) => (STAGE.width / ZOOM - banner.width) / 2

/** What the view eases in on: the banner from its top through the authentication results, the subject of the video. */
function payoffRect(a: Act<S>): Rect {
  const banner = a.rect('banner', { layout: true })
  const auth = a.rect('auth-authentication', { layout: true })
  return { x: banner.x, y: banner.y, width: banner.width, height: auth.y + auth.height - banner.y }
}

async function script(a: Act<S>) {
  // A cut, not a transition: the previous loop ended on the result, zoomed in. Everything returns to the opening
  // frame at once, with the cursor back at its rest point.
  await a.snap({ ...initial })
  a.place(REST)
  await a.move(REST, { duration: 0 })
  // The loop's clock starts here, after the reset, so the padding at the end fills exactly the loop from this mark
  // and no frame of the next loop's reset falls inside the recording.
  const start = clock.now()
  a.mark('start')
  await a.wait(900)

  // Open the message: an ordinary-looking note from the bank, with nothing from the extension on it
  a.mark('open')
  await a.click(ROW_CLICK)
  await a.set({ view: 'message' })
  await a.wait(150)
  void a.move(READ_REST, { duration: 700 })
  await a.wait(1600)

  // The headers are in: the warning appears with its details open
  a.mark('warning')
  await a.set({ warned: true })
  await a.wait(1400)

  // Ease in on the banner through the authentication results, readable at README width
  a.mark('zoom')
  await a.set({ focus: payoffRect(a) })
  await a.wait(1100)
  a.mark('payoff')

  // The video ends on the result. The next loop starts with a cut back to the inbox (the reset at the top).
  const left = LOOP_MS - (clock.now() - start)
  if (left < 1500) console.warn(`[headers] the payoff holds only ${Math.round(left)}ms; raise LOOP_MS`)
  await a.wait(Math.max(0, left))
}

export default function HeadersAutoScene() {
  return (
    <Stage
      width={STAGE.width}
      height={STAGE.height}
      initial={initial}
      poster={poster}
      script={script}
      cursor={{ at: REST }}
      fidelity="standard"
      className="sc-headers"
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
                  // The real banner is simply absent until it warns; the video opens its place so the change can be followed
                  <div className="hd-slot" data-open={s.warned || undefined}>
                    <div className="hd-slot__clip" data-crop>
                      <Banner phase="result" open result={HEADER_RESULT} header="success" checking={HEADER_BUTTON.checking} />
                    </div>
                  </div>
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
