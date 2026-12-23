import { Camera, Stage, clock, type Act, type Rect } from '../../kit'
import { Banner, type BannerPhase } from '../../shared/Banner'
import { HEADER_BUTTON } from '../../shared/headers-story'
import { LinkTip, LinkWarning } from '../../shared/LinkGuard'
import { InboxList, MailWindow, MessageView, type MailRow, type MailView } from '../../shared/MailShell'
import {
  NEW_SENDER_LINK as LINK,
  NEW_SENDER_MESSAGE as MESSAGE,
  NEW_SENDER_RESULT as RESULT,
} from '../../shared/new-sender-story'
import { STAGE } from '../../shared/stage'
import './new-sender.css'

// The new-sender video. The inbox, with an ordinary first message from an unknown sender unread at the top. The cursor
// opens it: "Not checked" for a moment (automatic mode), then the banner says "Can’t vouch for this sender" in its
// neutral colour, with why, and the link gets the dotted underline. The headers have been read on their own and
// pass: the button says Headers retrieved, beside the pass sentence. The view eases in.
// The cursor rests on the link (the tip says where it goes) and clicks it: nothing opens; the warning does, with the
// reason and the address as the only way through. The cursor goes to Cancel and the video ends there; the next loop
// starts with a cut.
//
// Real strings: the row, the message, the banner, the tip and the warning (shared/new-sender-story.ts).

type S = {
  view: MailView
  phase: BannerPhase
  tip: boolean
  warning: boolean
  /** The camera's framing, or null for the whole stage */
  focus: Rect | null
}

const initial: S = { view: 'inbox', phase: 'not-checked', tip: false, warning: false, focus: null }
const poster: S = { view: 'message', phase: 'result', tip: false, warning: true, focus: null }

/** One loop, exactly. The script pads its end to this length, so the recorder and the scene agree. */
export const LOOP_MS = 11_800
/** The frame that tells the story alone: the warning open under the banner. */
export const POSTER_MS = 8_800
/** The video ends on the warning; the next loop starts with a cut (see the top of the script). */
export const ENDS_WITH_CUT = true

/** How far the view eases in on the message. */
const ZOOM = 1.32

// The story row and the quiet rows under it: real words only on the story's message
const ROWS: MailRow[] = [
  { id: 'story', unread: true, from: MESSAGE.sender.name, subject: MESSAGE.subject, date: '9:41 AM', snippet: 260 },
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
/** Where it waits while the result is read: empty body, clear of the banner and the message's words. */
const READ_REST = { x: 1090, y: 700 }
/** Where it rests on the link: on the underline under its last letters, so the hand never covers its words. */
const LINK_AT = { at: 'link', x: 0.9, y: 0.98 }
/** Cancel, off its label. */
const CANCEL_AT = { at: 'link-cancel', x: 0.8, y: 0.62 }

/** The camera's room around the framed region, so it eases in to exactly ZOOM with the region centred across. */
const FOCUS_PAD = (region: Rect) => (STAGE.width / ZOOM - region.width) / 2

/** What the view eases in on: the sender down to the foot of the warning, measured while it is still hidden */
function payoffRect(a: Act<S>): Rect {
  const banner = a.rect('banner', { layout: true })
  const sender = a.rect('sender', { layout: true })
  const warning = a.rect('link-warning', { layout: true })
  // From the sender's avatar, so the crop never cuts it to a sliver
  return { x: sender.x, y: sender.y, width: banner.x + banner.width - sender.x, height: warning.y + warning.height - sender.y }
}

async function script(a: Act<S>) {
  // A cut, not a transition: the previous loop ended on the warning, zoomed in. Everything returns to the opening
  // frame at once, with the cursor back at its rest point.
  await a.snap({ ...initial })
  a.place(REST)
  await a.move(REST, { duration: 0 })
  // The loop's clock starts here, after the reset, so the padding at the end fills exactly LOOP_MS from this mark and
  // no frame of the next loop's reset falls inside the recording.
  const start = clock.now()
  a.mark('start')
  await a.wait(900)

  a.mark('open')
  await a.click(ROW_CLICK)
  await a.set({ view: 'message' })
  await a.wait(150)
  void a.move(READ_REST, { duration: 700 })
  await a.wait(300)

  // The check lands: the neutral label, why, the count of links that ask first, and the headers already read (the
  // default reads them right after the local check; the video does not stop on that moment)
  a.mark('result')
  await a.set({ phase: 'result' })
  await a.wait(1900)

  a.mark('zoom')
  await a.set({ focus: payoffRect(a) })
  await a.wait(1200)

  // The pointer rests on the link: the tip says where it goes
  a.mark('hover')
  await a.move(LINK_AT, { duration: 750 })
  await a.set({ tip: true })
  await a.wait(900)

  // Click: nothing opens; the warning does
  a.mark('click')
  await a.click(LINK_AT)
  await a.set({ tip: false, warning: true })
  a.mark('payoff')
  await a.wait(2600)

  // To Cancel, the way out
  a.mark('cancel')
  await a.move(CANCEL_AT, { duration: 700 })

  const left = LOOP_MS - (clock.now() - start)
  if (left < 800) console.warn(`[new-sender] the end holds only ${Math.round(left)}ms; raise LOOP_MS`)
  await a.wait(Math.max(0, left))
}

export default function NewSenderScene() {
  return (
    <Stage
      width={STAGE.width}
      height={STAGE.height}
      initial={initial}
      poster={poster}
      script={script}
      cursor={{ at: REST }}
      fidelity="standard"
      className="sc-new-sender"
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
                    open={false}
                    result={RESULT}
                    header={s.phase === 'result' ? 'success' : undefined}
                    checking={HEADER_BUTTON.checking}
                  />
                }
                body={
                  <>
                    <p>{MESSAGE.greeting}</p>
                    <p>{MESSAGE.opening}</p>
                    {/* A div: the tip and the warning are blocks, which a paragraph cannot hold */}
                    <div className="ns-line">
                      <span className="gpc-link-anchor">
                        <span
                          className="mc-link gpc-flag"
                          data-flagged={s.phase === 'result' ? 'new-sender' : undefined}
                          data-target="link"
                          data-cursor="pointer"
                        >
                          {MESSAGE.link.text}
                        </span>
                        <LinkTip show={s.tip} story={LINK} />
                        <LinkWarning show={s.warning} story={LINK} />
                      </span>
                    </div>
                    <p>
                      {MESSAGE.signOff[0]}
                      <br />
                      {MESSAGE.signOff[1]}
                    </p>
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
