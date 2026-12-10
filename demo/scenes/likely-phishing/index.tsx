import { Camera, Stage, clock, type Act, type Rect } from '../../kit'
import { Banner, type BannerPhase, type HeaderCheck } from '../../shared/Banner'
import { HEADER_BUTTON } from '../../shared/headers-story'
import { BodyFiller, InboxList, MailWindow, MessageView, type MailRow, type MailView } from '../../shared/MailShell'
import { STAGE } from '../../shared/stage'
import { LIKELY_HEADER_RESULT as HEADER_RESULT, LIKELY_MESSAGE as MESSAGE, LIKELY_RESULT as RESULT } from '../../shared/likely-phishing-story'
import './likely-phishing.css'

// The likely-phishing video, the banner video's companion at the top band. The inbox, with the message unread at
// the top. The cursor opens it: the panel changes from the list to the message in place. The extension's banner above
// the body says "Not checked" for a moment (automatic mode), then the check lands on its own: the label rolls to
// Likely phishing with its octagon, the card turns red, the score and the summary arrive, and the details open on
// their own (as the real banner does on a warning); the link gets the extension's wavy underline. Then the header
// check runs on its own ("Check Gmail headers automatically" is on by default), quietly: only Check headers dims while
// it runs. The headers are in: Headers retrieved; SPF, DKIM and DMARC pass for the look-alike domain, the verdict stays
// Likely phishing, 100, and the details gain the Authentication section after the weak line. This banner is
// taller than the stage, so the view eases in (1.24x) on its top: the subject and sender, the label and score, what to
// do and why stay whole, and the findings under them run off the stage's foot, as the window does. It holds there;
// the video ends on the verdict and the next loop starts with a cut.
//
// The row carries no risk marker: the extension's inbox rule gives this sender none, so the video shows none.
//
// Real strings: the sender name, the subject and the time in the row; in the message the subject, the sender name
// and address, the body's two sentences with the link, and the banner.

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
export const LOOP_MS = 6_800
/** The frame that tells the story alone: the verdict, what to do and why, eased in. */
export const POSTER_MS = 6_300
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
/** Where it waits while the result is read: the empty right end of the open details, clear of their words both
 * before and after the view eases in. */
const READ_REST = { x: 1120, y: 768 }

/** The camera's room around the banner, so it eases in to exactly ZOOM with the banner centred across and clear
 * of the feathered edge. Vertically see payoffRect. */
const FOCUS_PAD = (banner: Rect) => (STAGE.width / ZOOM - banner.width) / 2

/** What the view eases in on: the banner from its top through the Links finding. That centres it low enough that the
 * view rests where the banner video's does (the window's top and the search bar above the frame, the toolbar cut by
 * the top edge), with the label, what to do and why whole; the findings after Links run off the foot. */
function payoffRect(a: Act<S>): Rect {
  const banner = a.rect('banner', { layout: true })
  const links = a.rect('finding-links', { layout: true })
  return { x: banner.x, y: banner.y, width: banner.width, height: links.y + links.height - banner.y }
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

  // The header check starts by itself (the default) and is quiet: only Check headers dims
  await a.wait(250)
  a.mark('checking')
  await a.set({ header: 'loading' })
  await a.wait(1000)

  // The headers are in: everything passes for the look-alike domain, and the verdict stays
  a.mark('headers')
  await a.set({ header: 'success', headers: true })
  await a.wait(500)

  // Ease in on the verdict: label, score, what to do and why, readable at README width
  a.mark('zoom')
  await a.set({ focus: payoffRect(a) })
  await a.wait(1100)
  // The verdict holds: four steps of advice and two reasons take longer to read than the banner video's three. The
  // findings under them run off the stage's foot, as the window does; the label, the advice and "Why" stay whole.
  a.mark('payoff')
  // A short hold: the owner cut the video to 6 s; with the header check it is 6.8 s (at most 7 s).
  await a.wait(900)

  // The video ends here, on the result. The next loop starts with a cut back to the inbox (the reset at the top).

  const left = LOOP_MS - (clock.now() - start)
  if (left < 300) console.warn(`[likely-phishing] the script needs ${Math.round(LOOP_MS - left + 300)}ms; raise LOOP_MS`)
  await a.wait(Math.max(0, left))
}

export default function LikelyPhishingScene() {
  return (
    <Stage
      width={STAGE.width}
      height={STAGE.height}
      initial={initial}
      poster={poster}
      script={script}
      // The resting cursor fades sooner than the kit's 4 s, so the short loop ends on still frames
      cursor={{ at: REST, idle: 2500 }}
      fidelity="standard"
      className="sc-likely-phishing"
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
                    result={s.headers ? HEADER_RESULT : RESULT}
                    sequence={[RESULT, HEADER_RESULT]}
                    header={s.header}
                    checking={HEADER_BUTTON.checking}
                    quiet
                    noteExit="collapse"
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
