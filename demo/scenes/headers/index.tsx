import { HeadersScene } from '../../shared/HeadersScene'
import { CAPTION_AUTO } from '../../shared/headers-story'
import './headers.css'

// The headers video, with the default settings ("Check Gmail headers automatically" is on by default since 555468d):
// after the local result, the extension reads the message's headers by itself, quietly (only Check headers dims while
// it loads), and Gmail's failed SPF and DMARC raise the verdict.
// The story, the beats and every text's source are in shared/HeadersScene.tsx and shared/headers-story.ts.

/** One loop, exactly. The script pads its end to this length, so the recorder and the scene agree. */
export const LOOP_MS = 9_200
/** The frame that tells the story alone: Headers retrieved, the Suspicious verdict and the Authentication group. */
export const POSTER_MS = 8_700
/** The video ends on the result; the next loop starts with a cut (see the top of the script). */
export const ENDS_WITH_CUT = true
/** For the README: what the reader is looking at. */
export const CAPTION = CAPTION_AUTO

export default function HeadersAutoScene() {
  return <HeadersScene trigger="auto" loopMs={LOOP_MS} className="sc-headers" />
}
