# Rehearsal: headers-click

A message opened with “Check Gmail headers automatically” turned off in Settings: one click on “Check headers” reads the headers.

Gold: the `banner` and `likely-phishing` scenes, and its companion `headers` (the same component, `demo/shared/HeadersScene.tsx` with `trigger="click"`). Kept from `headers`: the message, the header block, both detector results, the banner, the moment of the local result (about 2.3 s) and the final framing (the two posters are byte-identical). Changed: the header check starts only when the cursor clicks Check headers, as it does with the default settings (`autoHeaders: false` in `src/settings.js`).

## What the detector returned

The same input and results as `demo/scenes/headers/REHEARSAL.md` (probe `reports/headers-probe/probe.mjs c none`, output `final.json`): first `Safe` (Low risk in available checks), 0, no findings, `Authentication was not checked.`; after the headers `Suspicious`, 25, `header-spf` 8 and `header-dmarc` 25, the Authentication group with `From Gmail · SPF Fail · DKIM None · DMARC Fail`. A click runs the same `checkHeaders` (`src/content.js`) as the automatic latch, with `automatic` false; `paintHeader` draws the button, the mark and the status line the same way, so the banner's states are the same as in `headers`.

## Beats

Inbox still, cursor rests in the toolbar (0 to 0.9 s) … row click, the panel swaps to the message (about 1.7 s) … "Not checked" for about 0.45 s … the local result lands: Low risk in available checks, 0 / 100, Authentication was not checked. (about 2.3 s) … the cursor travels to Check headers (from about 2.8 s), the button takes its hover fill, and the cursor presses it in its right padding, off the label (about 3.6 s) … at once the button dims, the mark spins after it and Checking headers… opens a line under the buttons; the cursor leaves for the same resting place as in `headers` (empty surface at the stage's foot) … the headers are in (about 4.8 s): Headers retrieved with its check, the label rolls to Suspicious, the score to 25 / 100, the card turns amber and the details open with the Authentication group … the view eases in 1.24x (5.8 to 6.9 s) … the result holds to the end (about 3.6 s). Loop 10.5 s, 630 frames; poster at 10.0 s. The next loop starts with a cut (`ENDS_WITH_CUT`).

The checking state lasts about 1.2 s after the click (1.3 s in `headers`), so the result follows its cause promptly.

## Framing

As `headers`: the view eases in on the banner from its top through the authentication results; the whole card, the note row and the body sentence are in frame.

Captured: 1280 wide, light look, standard fidelity. Gate loop at 500 ms (`demo/out/shots/headers-click-gate.png`); the press and the checking state at 100 ms (`headers-click-press.png`); the mark and status line arriving at 4x (`headers-mark-in.png`, filmed on `headers`, the same banner). Recorded video checked at seven points (`demo/out/check-headers-click/`); its last 40 frames are byte-identical PNGs showing the final result.

Gate: `rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)`

## Film

- `lopsided: strong.gpc-label`, `layout: div.mc-message__content`, `settle snap` on the label and the actions, `appears with no entrance` / `vanishes with no exit` on `div.mc-view`, the `jump:` lines and the `loop seam` warnings → as in `headers` (the extension's pill, the window running off the foot, the camera's scale, the cut).
- No `covers` line: the arrow's tip presses in the button's right padding (`headers-click-press.png`, 0.8 to 1.2 s), so the arrow never lies on the label, and it leaves as the check starts.

## Review (fresh-eye agent, from frames)

The review covered both videos; its list and my responses are in `demo/scenes/headers/REHEARSAL.md`.

Assumptions: Gmail's original is fetched in about 1.2 s.

Unresolved: as in `headers`, the checking line is small before the push-in. When the check starts, the spinner's slot and the status line open, so Check headers moves left by the spinner's width and the body moves down one line; that is the real banner's layout, eased.

Not checked: 390 px width and a compact design; `--states` and `--reduced`; the dark look; live pacing in a real browser.
