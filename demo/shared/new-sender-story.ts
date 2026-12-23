import type { BannerResult } from './Banner'
import type { LinkStory } from './LinkGuard'

// The new-sender video's message, and what the extension really says about it: an ordinary-looking first message from
// a sender the device has not seen, on its own reserved .example domain, whose one link asks the reader to open a
// document on that same domain. No rule fires. The extension still does not vouch for it (src/detection/unvouched.js,
// reason "action"), and the link asks before it opens (src/detection/click-risk.js, kind "new-sender").
//
// The texts are not written for the video. reports/demo-probe/new-sender.mjs (kept out of git) runs both the
// repository's functions and the built extension on a plain fixture page with this message and these headers, the
// sender history started 30 days earlier and empty, automatic mode, default settings (commit ce30fca):
//   analyzeMessage (src/detection/analyze.js), firstContact  -> "Safe", 0, one 0-point first-contact note,
//                                                              unvouched { sender: "fernlow.example", reason: "action" }
//   presentResult (src/ui/guidance.js), one flagged link     -> risk "unvouched", "Can’t vouch for this sender", the
//                                                              note below, "1 link asks before opening", no score
//   linkWarning (src/detection/click-risk.js)                -> kind "new-sender", text "View document", destination
//                                                              fernlow.example, the reason below
//   the built extension                                      -> the headers are read on their own: "Headers
//                                                              retrieved", and the pass sentence replaces
//                                                              "Authentication was not checked."; the details stay
//                                                              closed; the tip reads "Goes to fernlow.example"; the
//                                                              dialog opens with Cancel focused
// The list marker: markerVerdict (src/detection/list-verdict.js) gives none for this sender.

export const NEW_SENDER_MESSAGE = {
  subject: 'A proposal for the spring programme',
  sender: { name: 'Tess Varga', address: 'tess@fernlow.example' },
  date: '9:41 AM (3 minutes ago)',
  greeting: 'Hi Sam,',
  opening: 'It was good to hear about your plans for the spring. I have put a short proposal together for you.',
  link: { text: 'View document', href: 'https://fernlow.example/documents/spring-programme' },
  signOff: ['Best,', 'Tess'],
} as const

/** The header block Gmail's original shows for the message (the part inspectHeaders reads), as the probe served it. */
export const NEW_SENDER_HEADERS = `Delivered-To: sam.reed@mail.example
Received: from mail.fernlow.example (mail.fernlow.example. [203.0.113.31])
        by mx.google.com with ESMTPS id d9443c01a7336-21f1a9b2c3dsi1234567plb.12.2026.11.26.01.41.06
        for <sam.reed@mail.example>;
        Thu, 26 Nov 2026 01:41:07 -0800 (PST)
Authentication-Results: mx.google.com;
       dkim=pass header.i=@fernlow.example header.s=fl2026 header.b=Qm9vT3Vu;
       spf=pass (google.com: domain of tess@fernlow.example designates 203.0.113.31 as permitted sender) smtp.mailfrom=tess@fernlow.example;
       dmarc=pass (p=QUARANTINE sp=QUARANTINE dis=NONE) header.from=fernlow.example
DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=fernlow.example; s=fl2026; h=from:to:subject:date; bh=Zm9v; b=YmFy
From: Tess Varga <tess@fernlow.example>
To: sam.reed@mail.example
Subject: A proposal for the spring programme`

const BANNER = {
  /** presentResult(...).displayLabel */
  label: 'Can’t vouch for this sender',
  risk: 'unvouched',
  /** A score of 0 is not shown */
  score: '',
  /** presentResult(...).unvouched.note: one line, cut with an ellipsis where the row has no room for it */
  unvouched: 'First message from fernlow.example, with a link that asks you to sign in or open something.',
  /** presentResult(...).flaggedNote */
  flaggedNote: '1 link asks before opening',
  /** The Details button shows (the view is expandable); the video never opens it */
  expandable: true,
} as const

/** The banner after the automatic header check, the state the video shows. Before it, the same banner read
 * "Authentication was not checked." for a moment. */
export const NEW_SENDER_RESULT: BannerResult = {
  ...BANNER,
  notes: ['Authentication passed, but that alone does not make an email safe.'],
}

/** The link's tip and warning: linkWarning(...).destination, .text and .reason */
export const NEW_SENDER_LINK: LinkStory = {
  host: 'fernlow.example',
  text: 'View document',
  reason:
    'This is the first message from fernlow.example, and this link asks you to sign in, pay or download something at fernlow.example.',
}
