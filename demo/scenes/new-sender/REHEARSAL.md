# Rehearsal: new-sender

Took over from the `low-risk` video, whose banner no longer exists (a message with nothing to act on draws none). Kept: the window, ground, inbox, cursor path to the row, "Not checked" for about 0.45 s, the end on the result with a cut. Changed: the message, the "Can’t vouch for this sender" banner, the link's dotted underline, the tip and the warning.

## What the detector returned

Input (`demo/shared/new-sender-story.ts`): sender `Tess Varga <tess@fernlow.example>`, one link `View document` to `https://fernlow.example/documents/spring-programme`, the body in the story file, the header block `NEW_SENDER_HEADERS`; Standard sensitivity, automatic mode, default settings, commit ce30fca. Probe: `reports/demo-probe/new-sender.mjs` (kept out of git), which runs the functions and the built extension on a fixture page with the sender history started 30 days earlier and empty.

| Function | Result |
|---|---|
| `analyzeMessage(snapshot, { firstContact: true })` | `Safe`, 0, one 0-point first-contact note, `unvouched { sender: "fernlow.example", reason: "action" }` |
| `presentResult` with one flagged link | `Can’t vouch for this sender`, `First message from fernlow.example, with a link that asks you to sign in or open something.`, `1 link asks before opening`, no score |
| `linkWarning` | `new-sender`, `This is the first message from fernlow.example, and this link asks you to sign in, pay or download something at fernlow.example.` |
| the built extension | `Headers retrieved`, `Authentication passed, but that alone does not make an email safe.`, details closed; tip `Goes to fernlow.example`; dialog with Cancel focused |

## Beats

Inbox (0 to 0.9 s) … the message opens … "Not checked" for about 0.45 s … the banner lands with its sentence, the count of links, Headers retrieved and Details; the link gets its dotted underline … the view eases in from the sender to the warning's foot (1.32x) … the cursor rests on the link; the tip opens … click: the warning opens, held 2.6 s … the cursor goes to Cancel and the video ends. Loop 11.8 s; poster at 8.8 s. The next loop starts with a cut.

## Choices

- The local state before the headers ("Authentication was not checked.") is not stopped on: it lasts a moment in the real extension, and showing it made the banner hop by a line in the video.
- The banner's sentence is cut with an ellipsis, as the built extension cuts it at this width (900 px in the probe). The warning gives the whole reason.
- The tip covers the sign-off under the link, as the real one does.

## Checks

Gate (`demo/out/shots/new-sender.png`): `rehearsal passed`. Candidates left: `lopsided` on the label (the status dot, as in the other scenes), the cut's `jump` and `no exit` lines, `settle snap` where Details grows in beside the label. Recorded video checked at 2.6, 6.4 and 11.6 s and at the poster.

Not checked: `--states`, `--reduced`, the dark look, a fresh-eye review.
