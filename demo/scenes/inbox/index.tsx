import { Bar, Collapse, Stage, clock, type Act, type Rect } from '../../kit'
import { GpcIcon, Sym } from '../../shared/icons'
import { MailWindow } from '../../shared/MailShell'
import { STAGE } from '../../shared/stage'
import { LIST_MARKER, LIST_ROWS } from './story'
import '../../shared/gpc.css'
import '../../shared/link-guard.css'
import './inbox.css'

// Video 3, the inbox. The message list, populated, before any message is opened. New mail arrives at the top; a
// moment later the extension's marker (the Suspicious triangle) appears on its own before the sender's name, as
// src/ui/list-markers.js puts it first in the visible sender line once the row is near the viewport (Automatic mode;
// nobody clicks for it). The cursor goes to the marker and rests on it; about 100 ms later the extension's own tip
// (src/ui/list-tip.js) opens directly under the marker, aligned with its start, and says in the extension's sentence
// what is wrong with the sender. The tip holds so the sentence can be read, and the video ends there, on the tip. The
// next loop starts with a cut back to the list before the new message (the reset at the top of the script).
//
// The window is drawn at 1.6x (the close-up layout) with its folder list collapsed to icons, inset 40px from the top
// and both sides and running off the bottom, so the row, the marker and the tip read at README width without a
// camera move. The tip wears the link tip's look (shared/link-guard.css, .gpc-link-tip), as the real one does.

type S = {
  /** The new message is in the list */
  arrived: boolean
  /** The extension has read the row and put its marker on it */
  marked: boolean
  /** The extension's tip is open under the marker */
  tip: boolean
}

const initial: S = { arrived: false, marked: false, tip: false }
const poster: S = { arrived: true, marked: true, tip: true }

/** One loop, exactly. The script pads its end to this length. */
export const LOOP_MS = 8_200
/** The frame that tells the story alone: the marker with its tip open. */
export const POSTER_MS = 6_400
/** The video ends on the tip; the next loop starts with a cut (see the top of the script). */
export const ENDS_WITH_CUT = true

/** The window's scale and its inset on the stage (left, top), in stage pixels. Matches inbox.css. */
const SCALE = 1.6
const LEFT = 40
const TOP = 40

/** Where the cursor rests at the start: the list toolbar's empty middle, above the first row. */
const REST = { x: 700, y: 236 }
/** Where the pointer's tip rests on the marker: in the triangle's upper right (the marker's box is the 16px icon and the
 * 6px before the name, see inbox.css), so the arrow hangs right of the tip's first words. */
const ON_MARKER = { at: 'marker', x: 0.55, y: 0.3 }
/** list-tip.js, GAP: the tip sits this far under the marker's box, in page (window) pixels. */
const TIP_GAP = 6

/** list-tip.js, place: directly under the marker's box and aligned with its start, in window pixels. */
function tipAt(m: Rect) {
  return { left: (m.x - LEFT) / SCALE, top: (m.y + m.height - TOP) / SCALE + TIP_GAP }
}

async function script(a: Act<S>) {
  // A cut, not a transition: the previous loop ended on the tip. Everything returns to the opening frame at once, with
  // the cursor back at its rest point.
  await a.snap({ ...initial })
  a.place(REST)
  // place() moves the cursor but leaves the row it rested on marked as hovered; a move of no distance hands the hover
  // to what is under REST (nothing), so the new row does not arrive already lifted with its actions showing.
  await a.move(REST, { duration: 0 })
  // The loop's clock starts here, after the reset, so the padding at the end fills exactly LOOP_MS from this mark and
  // no frame of the next loop's reset falls inside the recording.
  const start = clock.now()
  a.mark('start')
  await a.wait(1100)

  // New mail: the row opens at the top and carries the list down
  a.mark('arrive')
  await a.set({ arrived: true })
  await a.wait(900)

  // The extension reads the new row near the viewport and marks it, before the sender's name
  a.mark('marker')
  await a.set({ marked: true })
  await a.wait(1100)

  // To the marker; the extension's tip opens about 100 ms after the pointer rests on it
  a.mark('hover')
  await a.move(ON_MARKER, { duration: 900 })
  await a.wait(100)
  await a.set({ tip: true })
  a.mark('payoff')

  // The video ends here, on the tip. The next loop starts with a cut back to the list (the reset at the top).

  const left = LOOP_MS - (clock.now() - start)
  if (left < 3000) console.warn(`[inbox] the tip holds only ${Math.round(left)}ms; raise LOOP_MS`)
  await a.wait(Math.max(0, left))
}

function Actions() {
  return (
    <span className="in-actions">
      <span className="in-act" data-cursor="pointer">
        <Sym d="archive" size={20} />
      </span>
      <span className="in-act" data-cursor="pointer">
        <Sym d="trash" size={20} />
      </span>
      <span className="in-act" data-cursor="pointer">
        <Sym d="mail" size={20} />
      </span>
      <span className="in-act" data-cursor="pointer">
        <Sym d="clock" size={20} />
      </span>
    </span>
  )
}

/** The extension's marker: a span with role img, its aria-label and aria-description, the Suspicious triangle inside,
 * first in the sender line (data-place="line"). No native title: the extension's own tip shows the sentence. */
function Marker({ shown }: { shown: boolean }) {
  return (
    <span
      className="gpc-list-marker"
      role="img"
      aria-label={LIST_MARKER.label}
      aria-description={LIST_MARKER.tooltip}
      data-code={LIST_MARKER.code}
      data-place="line"
      data-shown={shown || undefined}
      data-target="marker"
    >
      <GpcIcon name="suspicious" className="gpc-icon gpc-list-icon" strokeWidth={2.25} />
    </span>
  )
}

function Row({ row, marker, story }: { row: (typeof LIST_ROWS)[number]; marker?: boolean; story?: boolean }) {
  return (
    <div className="mc-row in-row" data-target={`row-${row.id}`} data-unread={row.unread || undefined}>
      <span className="mc-row__icons">
        <Sym d="box" size={18} />
        <Sym d="star" size={18} />
      </span>
      {'from' in row ? (
        <>
          <span className="mc-row__from in-from">
            {story && <Marker shown={!!marker} />}
            <span className="mc-row__name">{row.from}</span>
          </span>
          <span className="mc-row__text">
            <span className="mc-row__subject">{row.subject}</span>
            <span className="mc-row__dash">-</span>
            <Bar w={row.snippet} h={6} tone={2} className="mc-row__snippet" />
          </span>
          <span className="mc-row__date">{row.date}</span>
        </>
      ) : (
        <>
          <span className="mc-row__from">
            <Bar w={row.bars[0]} h={6} tone={row.unread ? 5 : 4} />
          </span>
          <span className="mc-row__text">
            <Bar w={row.bars[1]} h={6} tone={row.unread ? 5 : 4} />
            <Bar w={row.bars[2]} h={6} tone={2} className="mc-row__snippet" />
          </span>
          <span className="mc-row__date">
            <Bar w={row.bars[3]} h={6} tone={row.unread ? 4 : 3} />
          </span>
        </>
      )}
      <Actions />
    </div>
  )
}

function Inbox({ s }: { s: S }) {
  const [arrival, ...rest] = LIST_ROWS
  return (
    <div className="mc-inbox">
      <div className="mc-tools">
        <span className="mc-tools__group">
          <Sym d="box" size={18} />
          <span className="mc-tools__drop">
            <Sym d="drop" size={16} />
          </span>
          <Sym d="refresh" size={20} />
          <Sym d="more" size={20} />
        </span>
        <span className="mc-tools__pager">
          <Bar w={64} h={6} tone={3} />
          <Sym d="left" size={20} />
          <Sym d="right" size={20} />
        </span>
      </div>
      <div className="mc-list">
        <Collapse open={s.arrived} className="in-arrival">
          <Row row={arrival} marker={s.marked} story />
        </Collapse>
        {rest.map((r) => (
          <Row key={r.id} row={r} />
        ))}
      </div>
    </div>
  )
}

/** The marker's tip (list-tip.js): one div, "gpc-link-tip gpc-list-tip", whose text is the marker's aria-description. */
function ListTip({ show, at }: { show: boolean; at: { left: number; top: number } }) {
  return (
    <div className="gpc-link-tip gpc-list-tip" aria-hidden="true" data-show={show || undefined} data-target="list-tip" style={at}>
      {LIST_MARKER.tooltip}
    </div>
  )
}

export default function InboxScene() {
  return (
    <Stage
      width={STAGE.width}
      height={STAGE.height}
      initial={initial}
      poster={poster}
      script={script}
      cursor={{ at: REST, style: 'large', idle: false }}
      fidelity="standard"
      className="sc-inbox"
    >
      {(s, rect) => (
        <div className="in-zoom">
          <MailWindow view="inbox" inbox={<Inbox s={s} />} message={null} />
          <ListTip show={s.tip} at={tipAt(rect('marker'))} />
        </div>
      )}
    </Stage>
  )
}
