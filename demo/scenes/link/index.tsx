import { Camera, Stage, clock, type Act, type Rect } from '../../kit'
import { Banner } from '../../shared/Banner'
import { LinkTip, LinkWarning } from '../../shared/LinkGuard'
import { BodyFiller, InboxList, MailWindow, MessageView } from '../../shared/MailShell'
import { STAGE } from '../../shared/stage'
import { HEADER_BUTTON } from '../../shared/headers-story'
import { MESSAGE, STORY_HEADER_RESULT } from '../../shared/story'
import './link.css'

// Video 2, the link. The message is already open; the extension's banner shows its verdict with the details closed,
// after the header check it ran on its own ("Check Gmail headers automatically" is on by default): Headers retrieved,
// and beside the score the sentence for passed authentication, which the real banner shows while its details are
// closed. The one link in the body carries the extension's wavy underline. The view eases in on the body so the
// tip and the warning read at README width. The cursor rests on the link: the tip opens under it and says where the
// link really goes. The cursor clicks the link: nothing opens; the extension's warning opens instead (the payoff,
// held). The cursor chooses Cancel: the warning closes and, as the extension does, focus returns to the link, so the
// tip shows again. The cursor clicks the empty body beside the sentence: focus leaves the link and the tip goes (a
// seen cause). The view eases back out to the opening frame.
//
// Real strings: the subject, the sender, the banner's one line, the body's one sentence with the link, the tip and
// the warning (shared/LinkGuard.tsx, from src/ui/link-guard.js and linkWarning's result for this link).

type S = {
  /** The destination tip: hidden, shown by the pointer, or shown because focus returned to the link */
  tip: 'none' | 'hover' | 'focus'
  warning: boolean
  /** The camera's framing, or null for the whole stage */
  focus: Rect | null
}

const initial: S = { tip: 'none', warning: false, focus: null }

/** One loop, exactly. The script pads its end to this length, so the recorder and the scene agree. */
export const LOOP_MS = 13_600
/** The frame that tells the story alone: the warning open over the message, eased in. */
export const POSTER_MS = 6_400

/** How far the view eases in on the body. */
const ZOOM = 1.5
/** Room kept around the framed region, clear of the camera's feathered edge. */
const FOCUS_PAD = 24

/** Where the cursor rests at the start and the end: empty body right of the sentence's line both unzoomed and zoomed,
 * clear of every word, bar, the banner and the tip. The click that moves focus off the link lands here. */
const REST = { x: 1090, y: 372 }
/** Where it rests on the link: on the wavy underline under its last letters, so the hand never covers its words. */
const LINK_AT = { at: 'link', x: 0.9, y: 0.98 }
/** Cancel, off its label. */
const CANCEL_AT = { at: 'link-cancel', x: 0.8, y: 0.62 }

/** The camera's framing: the banner's one line down to the warning's foot, so the verdict, the sentence, the tip and the
 * warning are all in the shot (the warning is laid out while hidden, so it can be measured before it opens). */
function focusRect(a: Act<S>): Rect {
  const banner = a.rect('banner', { layout: true })
  // From the sender's avatar, so the crop never cuts it to a sliver
  const sender = a.rect('sender', { layout: true })
  const warning = a.rect('link-warning', { layout: true })
  const x = Math.min(sender.x, banner.x, warning.x)
  const right = Math.max(banner.x + banner.width, warning.x + warning.width)
  const bottom = warning.y + warning.height
  return { x, y: banner.y, width: right - x, height: bottom - banner.y }
}

async function script(a: Act<S>) {
  const start = clock.now()
  a.mark('start')
  await a.wait(1200)

  // Ease in on the body: the sentence with its link, and the room under it where the tip and the warning open
  a.mark('zoom')
  await a.set({ focus: focusRect(a) })
  await a.wait(1150)

  // The pointer rests on the link: the tip says where it goes
  a.mark('hover')
  await a.move(LINK_AT, { duration: 750 })
  await a.set({ tip: 'hover' })
  await a.wait(1700)

  // Click: nothing opens; the warning does
  a.mark('click')
  await a.click(LINK_AT)
  await a.set({ tip: 'none', warning: true })
  a.mark('payoff')
  await a.wait(2300)

  // Cancel: the warning closes, focus goes back to the link and its tip shows again
  a.mark('cancel')
  await a.move(CANCEL_AT, { duration: 650 })
  await a.wait(200)
  await a.click(CANCEL_AT)
  await a.set({ warning: false })
  // The tip follows once the warning has faded, so the two never blend in one place
  await a.wait(190)
  await a.set({ tip: 'focus' })
  await a.wait(1000)

  // A click on the empty body moves focus off the link: the tip goes
  a.mark('away')
  await a.move(REST, { duration: 800 })
  await a.wait(150)
  await a.click(REST)
  await a.set({ tip: 'none' })
  await a.wait(500)

  // Ease back out to the opening frame
  a.mark('unzoom')
  await a.set({ focus: null })
  await a.wait(1150)

  const left = LOOP_MS - (clock.now() - start)
  if (left < 300) console.warn(`[link] the script needs ${Math.round(LOOP_MS - left + 300)}ms; raise LOOP_MS`)
  await a.wait(Math.max(0, left))
}

export default function LinkScene() {
  return (
    <Stage width={STAGE.width} height={STAGE.height} initial={initial} poster={{ ...initial, warning: true }} script={script} cursor={{ at: REST, style: 'large' }} fidelity="standard" className="sc-link">
      {(s) => (
        <Camera focus={s.focus} pad={FOCUS_PAD} max={ZOOM}>
          <MailWindow
            view="message"
            inbox={<InboxList rows={[]} />}
            message={
              <MessageView
                subject={MESSAGE.subject}
                sender={MESSAGE.sender}
                date={MESSAGE.date}
                banner={<Banner phase="result" open={false} result={STORY_HEADER_RESULT} header="success" checking={HEADER_BUTTON.checking} />}
                body={
                  <div className="lk-body">
                    <div className="lk-sentence">
                      {MESSAGE.bodyBefore}
                      <span className="gpc-link-anchor">
                        <span className="mc-link gpc-flag" data-flagged data-target="link" data-cursor="pointer">
                          {MESSAGE.link.text}
                        </span>
                        <LinkTip show={s.tip !== 'none'} via={s.tip === 'focus' ? 'focus' : 'hover'} />
                        <LinkWarning show={s.warning} />
                      </span>
                      {MESSAGE.bodyAfter}
                    </div>
                    <BodyFiller widths={[640, 600, 420]} />
                    <BodyFiller widths={[560, 520, 240]} />
                    <BodyFiller widths={[150, 210]} />
                    <BodyFiller widths={[700, 680, 520]} />
                  </div>
                }
              />
            }
          />
        </Camera>
      )}
    </Stage>
  )
}
