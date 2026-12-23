# Rehearsal: headers

A message opened with the default settings: right after the local check, the extension reads the message’s authentication headers by itself.

(“Check Gmail headers automatically” is on by default since 555468d; with nothing stored, every opened message with an ID and a sender address is checked, at most three automatic fetches at a time. The setting sits under Settings → Local checks and works only in Automatic mode. With “Only when the result could depend on them” also on, this message would not be fetched: `headerTrigger` returns null for its local result.)

Gold: the `banner` and `likely-phishing` scenes (structure, window, ground, inbox, cursor path, "Not checked" for about 0.45 s, the 1.24x push-in, the end on the result with a cut). Changed: the message is an exact-domain spoof the local rules cannot catch; after the local result the header check runs by itself, and the verdict rises. The scene is one of two over one component (`demo/shared/HeadersScene.tsx`, `trigger="auto"`); its companion is `headers-click`.

## What the detector returned

Probe: `reports/headers-probe/probe.mjs c none` (kept out of git), which runs the repository's `src/` in Chrome through an esbuild bundle (`bundle.js` from `entry.js`); output `reports/headers-probe/final.json`. Default settings (Standard sensitivity, automatic mode), no own address, no thread, no first-contact signal, working tree at commit 40978c9.

Input (`demo/shared/headers-story.ts`):

- Sender: name `Larkfield Bank`, address `security@larkfield.example` (the bank's own domain, no look-alike)
- Subject: `We paused a card payment`
- Body: `We paused a card payment of £1,240.00 on your debit card. If this was not you, call our fraud team on 0161 496 0718.` No links, no attachments.
- Headers: `HEADERS_SOURCE` in the story file, as Gmail's "Show original" gives them: one `Received: from mail.relay-7.example (… [203.0.113.47]) by mx.google.com with ESMTP …`, then `Received-SPF: fail`, then `Authentication-Results: mx.google.com; spf=fail (…) smtp.mailfrom=security@larkfield.example; dkim=none (no signatures found); dmarc=fail (p=NONE sp=NONE dis=NONE) header.from=larkfield.example`, all before `From: Larkfield Bank <security@larkfield.example>`, plus Delivered-To, an internal Received, X-Received, ARC-Seal, ARC-Authentication-Results, Return-Path, To, Subject, Date, Message-ID. Only reserved names and 203.0.113.0/24.

First result, no headers (setting off, or before the fetch returns), `analyzeMessage`:

| Label | Score | Findings |
|---|---|---|
| `Safe`, shown `No strong warning signs` | 0 | none |

The banner is the concise low-risk banner: `No strong warning signs` · `0 / 100` · `Authentication was not checked.` · `No matching rules.`, button Check headers, no Details.

Headers: `inspectHeaders(source, { address, messageId: "", date: NaN }, { fromGmail: true })` → status `strong`, binding `strong`, context `gmail`, source `From Gmail`, methods SPF `fail`, DKIM `none`, DMARC `fail`, no Reply-To. `checkImportedHeaders` → authentication findings:

| Code | Points | First line |
|---|---|---|
| `header-spf` | 8 | Gmail reported that SPF failed. |
| `header-dmarc` | 25 | Gmail reported that DMARC failed. |

Second result, `analyzeMessage` with those headers: label `Suspicious`, score 25 (parts: Authentication 25; only the strongest failure counts). `presentResult`, `renderReport` (compact) and `applyChrome`: the details open on a warning; the summary sentence `Authentication did not pass: SPF Fail, DKIM None, DMARC Fail.` is drawn but hidden while the details are open (it restates the results row), so the summary shows only the label and score. Details: Why `Gmail reported that DMARC failed. Gmail reported that SPF failed.`; What to do (3 steps) and the reassurance; the group Authentication with the two findings, their explanations and the inline results `From Gmail · SPF Fail · DKIM None · DMARC Fail`; the arithmetic `Suspicious from 25 · Likely phishing from 65. Applied points · Authentication 25. Category caps apply, so parts can be lower than the weights above.` and `Only the strongest authentication failure contributes to the score.`; `Not phishing? Mark as false alarm`. `paintHeader`: while loading, Check headers is aria-disabled (0.62 opacity), the spinning mark shows after it and `Checking headers…` (HEADER_CHECKING) under the buttons; after success the button reads `Headers retrieved` with a green check and the status line is announced but not drawn. `paintHeader` shows no sign that a check was automatic, so the video shows none. `markerVerdict` gives no list marker. A reference picture of the real banner, rendered from the same report with the extension's own CSS, is in `reports/headers-probe/ref/` (`local.png`, `checking.png`, `headers.png`); the scene matches it.

Other header blocks tried: without a DKIM clause the result is the same (Suspicious, 25) but DKIM reads `Unavailable` and `Some authentication results unavailable.` stays beside the score; with a passing DKIM signature for the relay's domain a third, zero-point finding (`header-other-domain`) is added and the banner grows. `dkim=none` gives the shortest, clearest banner.

## Beats

Inbox still, cursor rests in the toolbar (0 to 0.9 s) … row click, the panel swaps to the message (about 1.7 s) … "Not checked" for about 0.45 s … the local result lands: No strong warning signs, 0 / 100, Authentication was not checked. (about 2.3 s) … 0.2 s later, by itself, Check headers dims, the mark spins after it and Checking headers… opens a line under the buttons (2.5 to 3.8 s) … the headers are in: the button crossfades to Headers retrieved with its check, the label rolls to Suspicious with its triangle, the score rolls to 25 / 100, the card turns amber, the two summary sentences fade, the status line closes and the details open with Why, What to do and the Authentication group (about 3.8 s) … the view eases in 1.24x on the banner from its top through the results row (4.8 to 5.9 s) … the result holds to the end (about 3.6 s); the resting cursor fades. Loop 9.5 s, 570 frames; poster at 9.0 s. The next loop starts with a cut (`ENDS_WITH_CUT`).

The cursor never goes near the banner after opening the message: it waits in empty surface at the stage's foot (1150, 772), right of the body sentence both before and after the push-in, so nothing suggests a click.

## Framing

The view eases in on the banner from its top through the authentication results. At this banner's height the whole card, the note row and the body sentence below it are in frame at 1.24x (`docs/videos/headers-poster.png`); the view rests a little lower than the likely-phishing video's, with the toolbar whole at the top.

Captured: 1280 wide, light look, standard fidelity. Gate loop at 500 ms (`demo/out/shots/headers-gate.png`); the checking beat (`headers-checking.png`); the result's arrival at 4x on the banner (`headers-swap.png`); the payoff still (`headers-payoff.png`). Recorded video checked at seven points (`demo/out/check-headers/`); its last 40 frames are byte-identical PNGs showing the final result.

Gate: `rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)`

## Film

- `hard edge: span.gpc-header-mark is cut by span.gpc-reveal__clip's edge` → fixed: the mark fades before its slot closes (`.gpc-header-reveal` in `shared/headers.css`).
- `lopsided: strong.gpc-label` (both labels) → stands: the dot or the 16px triangle and its gap count as padding; the pill is the extension's (`report.css`, 3px 10px 3px 8px), as in the other videos.
- `layout: div.mc-message__content leaves -69px below its last child` → stands: the window runs past the stage's foot by design, as in the banner video.
- `settle snap` on the label, the actions and the reveal slots (1 to 23 px) → the camera's push-in starts after the result has settled; the shift is the view's scale, which the detector reads as a hop (the same lines as the banner and likely-phishing videos).
- `appears with no entrance` / `vanishes with no exit` on `div.mc-view`, the `jump:` lines and the `loop seam` warnings → the cut at the loop start and the camera's scale; expected for a scene that ends with a cut.

## Review (fresh-eye agent, from frames, both videos)

1. The checking beat is filmed wide; the camera comes in only after the result → stands: the set's shape (the owner's) is the result first, then the push-in on it; the spinner and the dimmed button carry the beat. Listed under Unresolved.
2. Empty pane under the one-line local banner → stands: the same body and filler as the banner and likely-phishing videos; the window runs off the foot.
3. Check headers moves left as the spinner's slot opens, and the status line pushes the body down a line → stands: that is the real banner's layout (`.gpc-header-mark` after the button, `.gpc-feedback` on its own row); the video eases both. In `headers-click` the cursor is already leaving.
4. The click lands at the button's right edge, "a near miss" → stands: the arrow's tip is inside the button's padding by rule (the cursor never covers the label it clicks), and the button takes its hover fill and press.
5. The arithmetic footnote is the lowest thing in the final frame → stands: the brief asks for the Authentication group in frame; the whole card fits, so nothing is cut.
6. Check headers "stays dark" in `headers` but greys in `headers-click`; the status line shows before the spinner → the first is not so (crops of both at the same state are identical, `demo/out/review-ab.png`); the second fixed: the mark and the line now fade in together (`headers-mark-in.png`).
7. The window stops short of the right edge at the payoff → stands: the same framing as likely-phishing (the banner centred across).
8. The idle cursor in the corner on the result → stands: as in the other videos; it fades after 4 s at rest.
9. Old and new text faint in one frame at the swap → the kit's label crossfade (Roll fade), one frame at 4x slow; stands.
10. The false-alarm link starts 3 px right of the column → the text button's own 2 px padding (report.css `.gpc-text-button`), as in the other videos; stands.

Assumptions: no first-contact finding; Gmail's original is fetched in about 1.3 s (the real time depends on Gmail). The real banner starts the header check in the same pass that draws the local result; the video lets the result show 0.2 s first so the eye sees it land.

Unresolved: at README width (about 830 px) the unzoomed `Checking headers…` line is small (about 8 px); the spinner and the dimmed button carry the beat, and the push-in comes after the result, as in the other videos.

Not checked: 390 px width and a compact design; `--states` and `--reduced`; the dark look; live pacing in a real browser.

## 2026-11-26: the default, and a quiet automatic check (recorded again)

"Check Gmail headers automatically" is now on by default, and since 555468d an automatic check is quiet: `paintHeader` (`src/content.js`) draws no spinning mark and no status line for a check with `status.automatic`, and announces nothing; only Check headers is unavailable while it loads (aria-disabled, 0.62 opacity). A failed automatic check leaves `Authentication was not checked.` with Check headers available. The earlier recording showed the mark and `Checking headers…`, which only a clicked check shows. The scene now passes `quiet` to the Banner for `trigger="auto"` (`demo/shared/HeadersScene.tsx`); the checking beat is the dimmed button for 1.0 s (was 1.3 s with the mark and line). Message, header block, both results and framing are unchanged; up to the trigger the scene is still parallel with `headers-click`, which is not changed and not recorded again (a clicked check, with the setting turned off, keeps the mark and the line). Caption now `CAPTION_AUTO`: "A message opened with the default settings: right after the local check, the extension reads the message’s authentication headers by itself."

Loop 9.2 s (was 9.5 s), 552 frames; poster 8.7 s.

Gate (`demo/out/shots/v2/headers-gate.png`): `rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)`. `settle snap` on the label (12 px) stands as in the notes above: the camera's push-in after the result. Other lines as before.

Recording: `docs/videos/headers.mp4` 1159 KB, `headers.webm` 1215 KB, `headers-poster.png` 271 KB; 1280 x 800, 60 fps, 9.2 s, 552 frames; recorder `seam: the scene ends with a cut; the next loop resets before its first frame`; the last 40 saved frames are identical and show the result. Checked frames: `demo/out/check-headers-v2/local.png` (2.5 s), `checking.png` (3.1 s, the dimmed button, no mark, no line), `final.png`.

## 2026-12-23: a message with nothing to act on has no banner

The local result for this message is now silent (`src/session/silence.js`), so the video opens the message with no banner; the Suspicious banner appears when the headers are read. Watched in the built extension (`reports/demo-probe/headers-appear.mjs`, kept out of git): no banner while the header request is held; after it, `Suspicious`, `25 / 100`, `Headers retrieved`, details open, the same texts as `HEADER_RESULT`. The video opens the banner's place over 420 ms; the real one appears at once. The scene now lives in `scenes/headers/index.tsx`; `shared/HeadersScene.tsx` is only read by the retired headers-click scene. Loop 8.6 s, poster 8.1 s. Gate `rehearsal passed`; checked frames at 2.0, 3.0 and 6.0 s and the poster. Not checked: `--states`, `--reduced`, a fresh-eye review.
