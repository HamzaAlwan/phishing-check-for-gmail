import { HeadersScene } from '../../shared/HeadersScene'
import { CAPTION_CLICK } from '../../shared/headers-story'
import './headers-click.css'

// The headers video with "Check Gmail headers automatically" turned off in Settings: headers are not read on their
// own, so after the local result the cursor clicks Check headers, and Gmail's failed SPF and DMARC raise the verdict. The companion of the headers video:
// the same message, results, timing to the local result and final framing.
// The story, the beats and every text's source are in shared/HeadersScene.tsx and shared/headers-story.ts.

/** One loop, exactly. The script pads its end to this length, so the recorder and the scene agree. */
export const LOOP_MS = 10_500
/** The frame that tells the story alone: Headers retrieved, the Suspicious verdict and the Authentication group. */
export const POSTER_MS = 10_000
/** The video ends on the result; the next loop starts with a cut (see the top of the script). */
export const ENDS_WITH_CUT = true
/** For the README: what the reader is looking at. */
export const CAPTION = CAPTION_CLICK

export default function HeadersClickScene() {
  return <HeadersScene trigger="click" loopMs={LOOP_MS} className="sc-headers-click" />
}
