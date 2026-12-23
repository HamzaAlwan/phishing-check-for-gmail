# Rehearsal: link

Gold: `close-up` (one control read at about 1.4x with its window's chrome, a large cursor to match) and the banner scene beside it for the frame. Kept: the banner scene's ground, window and gutter, one `Camera` push-in and back, the extension's own tokens. Changed: the push-in frames the sender's avatar, the one-line banner, the sentence with its link and the warning's foot (about 1.42x); the cursor is `large`; the reading column ends at 900 px so the whole banner and the warning fit one push-in with nothing cut.

Beats: the open message, banner on one line, link with its wavy underline, cursor resting right of the sentence (0 to 1.2 s) … the view eases in (1.2 to 2.35 s) … the cursor rests on the link's underline; the tip "Goes to larkfield-verify.example" opens (about 3.1 s), held to 4.8 s … click: nothing opens, the warning opens under the link (about 5.1 s), held about 2.3 s; poster at 6.4 s … Cancel: the warning closes, focus returns to the link and its tip shows again, as `close()` in link-guard.js does (about 8.7 s) … a click on the empty body right of the sentence moves focus off the link and the tip goes (about 10.9 s) … the view eases out (11.4 to 12.55 s); the opening frame. Loop 13.6 s.

Captured: 1280 wide only (a fixed 1280 x 800 recording), light look, standard fidelity. Gate loop at 500 ms; close-ups of the click, Cancel and the clearing click (`out/shots/link-close-click.png`, `link-close-cancel.png`, `link-close-away.png`); slowed sheets (`link-slow-*.png`); `--states` (`link-states.png`, taken before the last rest-point change); payoff and opening stills (`link-payoff.png`, `link-start.png`, `link-rest-zoomed.png`). The recorded video checked at six points (`demo/out/check-link/`).

Gate: `rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)`

Film:

- `lopsided: strong.gpc-label "Suspicious"` → `link-payoff.png` → stands, as in the banner scene: the checker counts the warning icon as padding; the pill matches `extension/styles/report.css`.
- `touching: div.lk-sentence … overlapping div.mc-body__filler` → `link-start.png` → stands: the sentence's line ends 24 px above the first bar. The checker counts the tip and the warning, which sit in the link's wrapper laid out but hidden, as part of the sentence. They stay laid out on purpose: the camera measures the warning before it opens.
- `touching: placeholder span.ss-bar … running into p.gpc-link-warning-title / dt / bdi / span.gpc-link-warning-source` → `link-payoff.png` → stands: the warning is an overlay on the message body, as the real one is (position fixed over Gmail); the bars are under its opaque card, not beside its words.
- `layout: div.mc-message__content leaves 28.77px below its last child` → stands: the body filler runs off the stage's foot by design (the window bleeds off the bottom).
- `steps in its box: span.mc-item "Inbox12" / span.mc-compose` (one earlier run) → stands: it follows the camera's scale, as in the banner scene; not visible at speed.
- `vanishes with no exit: div.gpc-link-tip` (earlier runs) → fixed: the tip now always fades; when the warning opens, its card is there at once (the real one never fades) and settles from its top-left corner, so it covers the fading tip from the first frame.
- `[link] the script needs …ms` → fixed: LOOP_MS 13 600.

Review (fresh-eye agent, from the frames):

1. Wide shot floats on a plate → stands: the same window, ground and gutter as the banner video, so the README's videos share one figure language; the push-in carries the story.
2. Avatar cut to a crescent, plate at the zoomed edges → fixed the avatar (the push-in now starts at it); the soft edges are the camera's feather.
3. Lower half of the zoom is bars; write more sentences → stands: the body is exactly what the detector read; adding sentences would change the evidence.
4. The warning is neutral, quieter than the banner → stands: that is the real dialog's styling (`extension/styles/gmail.css`).
5. The cursor is a speck → fixed: `style: 'large'`.
6. Link text in sans, destination in bold mono → stands: the real `renderHost` styling (`report.css`, `.gpc-host-domain`).
7. The tip returns with no visible cause → stands, shortened: it is real (Cancel returns focus to the link, whose focusin shows the tip); the cursor now holds near Cancel for 1 s while it shows. A focus ring would be untrue: focus moved by script after mouse use does not match `:focus-visible`.
8. Onion skin in the hand-offs → fixed on opening (card covers the tip at once); the close fade is 140 ms.
9. The clearing click happens at the frame's edge → fixed: it lands right of the sentence, near the tip.
10. Loop start holds the wide shot only 0.5 s → fixed: 1.2 s.
11. Tip's two fonts on different lines → stands: the real tip's styling.
12. Lopsided chip → stands (see Film).
13. Lone bar in the toolbar → stands: the shared mail client's pager, also in the banner video.

Assumptions: the click that clears the tip lands on non-focusable body; any focus move off the link fires focusout and hides the tip (link-guard.js, focusout listener). The real warning is placed by script under the link; here it sits in a positioned wrapper at the same offset.

Unresolved: the warning's surface settles from its top-left corner, where the real one scales from its center (a 3% difference over 180 ms).

Not checked: 390 px width and a compact design (a fixed-size README video has none); `--reduced`; the dark look; GitHub's dark page around the video; live pacing in a real browser (the recording steps a virtual clock); `--states` after the last rest-point change.

## 2026-11-26: automatic header checks are the default

The owner made "Check Gmail headers automatically" the default, so by the time a reader rests on the link, the extension has read the message's headers on its own.

### What the detector returned

The same message and the same header block as the banner video (`MESSAGE` and `MESSAGE_HEADERS` in `demo/shared/story.ts`; probe `reports/autoheaders-probe/probe.mjs banner pass`, output `banner-pass.json`; full record in `demo/scenes/banner/REHEARSAL.md`). Deciding lines: `Received: from mail.larkfield-secure.example (… [203.0.113.88]) by mx.google.com`, `Authentication-Results: mx.google.com; dkim=pass header.i=@larkfield-secure.example …; spf=pass (…) smtp.mailfrom=alerts@larkfield-secure.example; dmarc=pass (p=NONE sp=NONE dis=NONE) header.from=larkfield-secure.example`, `From: "security@larkfield.example" <alerts@larkfield-secure.example>`. `inspectHeaders` → `strong`, `From Gmail`, SPF, DKIM and DMARC `pass`; `checkImportedHeaders` → no findings.

| Result | Label | Score | Findings (code, points) |
|---|---|---|---|
| Local, no headers | `Suspicious` | 50 | `sender-name-address` 25, `link-domain-mismatch` 25 |
| With the headers | `Suspicious` | 50 | `sender-name-address` 25, `link-domain-mismatch` 25 |

The link's own surfaces do not change: `linkWarning` gives the same mismatch warning for both results (text `larkfield.example/verify`, destination `larkfield-verify.example`), so the tip and the dialog keep their texts. The banner, shown here with its details closed, changes: its button reads `Headers retrieved` with its check, and the summary sentence beside `50 / 100` is `Authentication passed, but that alone does not make an email safe.` (`authNote`; `applyChrome` shows it while the details are closed).

### The video, recorded again

The video starts inside the open message, as before, and its loop still returns to its own opening frame by its own causes, so the header check is not shown running here: it has already run by the time the video opens (the default reads the headers right after the local check, before a reader gets to the link). Showing the check would need the banner to go back to its local state at the end of the loop, which would rewind data in view. The opening frame is therefore the real banner after the automatic check, with its details closed: `Suspicious` · `50 / 100` · `Authentication passed, but that alone does not make an email safe.` · `Headers retrieved` · `Details`. Beats and timings are unchanged; loop 13.6 s, 816 frames; poster at 6.4 s.

Framing: the reading column is 912 px instead of 900 px. At 900 px the sentence wrapped under the label (the real summary wraps the same way at that width), which the gate counted as `loose stack: … "50 / 100" sits 15.5px of ink above … "Authentication passed, b"`; 12 px more keeps the summary on one line. The push-in eases in a touch less.

`demo/shared/auto-headers.css`: after a success, the closed status line under the buttons takes no width (`contain: inline-size`). It held the width of `Checking headers…` and narrowed the summary by about 100 px; the real banner draws that line empty.

Gate (`demo/out/shots/v2/link-gate.png`): `rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)`. Remaining candidate lines are the ones settled in the notes above (`lopsided`, `touching` on the hidden tip and warning and the bars under the warning, `layout: div.mc-message__content`, `steps in its box`).

Recording: `docs/videos/link.mp4` 874 KB, `link.webm` 1031 KB, `link-poster.png` 142 KB; 1280 x 800, 60 fps, 13.6 s, 816 frames; the recorder ended `seam: the frame after the last saved frame starts the next loop`; the first and last saved frames are byte-identical, and the last 40 saved frames are identical. Checked frames: `demo/out/check-link-v2/opening.png` (0.5 s), `payoff.png` (6.4 s, the warning), `final.png`.

Unresolved: in the payoff a sliver of the window's pager chevron shows at the right edge under the feather.

## 2026-12-23: the warning has no "Open anyway"

The dialog is drawn as link-guard.js now builds it (checked against the built extension, `reports/demo-probe/new-sender.mjs`): "Link text", "Goes to" with the destination as a control, "To continue, select the address." and Cancel. The story and timings are unchanged; the cursor still goes to Cancel. The mismatch warning still has no reason sentence (probe `reports/demo-probe/probe-link.mjs`: same text and destination). Fixed on the way: the kit's reset dropped the dialog's paragraph margins (`shared/link-guard.css`). Gate: `rehearsal passed`.
