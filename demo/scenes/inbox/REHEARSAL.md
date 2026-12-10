# Rehearsal: inbox

Gold: `close-up` (the whole window scaled up, chrome and all, inset top and sides, off the bottom) and the `gmail` product study (hover actions over the row's end, a row folding away). Kept: the window at 1.6x so the subject row and the title read at README width, the hover actions covering the date, the row leaving with `Collapse`. Changed: the product is the unbranded "Mail" client with the extension's list marker; the folder list is collapsed to its icons so the list gets the width; a new row arriving at the top opens each loop.

Beats (first version, superseded below): list at rest … new mail at the top … the marker at the end of the sender cell … the browser's native title … the cursor deletes the message, the row folds away, back to the opening frame. Loop 10.0 s.

Captured: 1280 wide only (a fixed 1280 x 800 recording), light look, standard fidelity. Gate loop at 400 ms; arrive, marker, delete and the seam at 60 ms with `--slow 4`; poster still at each framing pass. The recorded video checked at seven points (`demo/out/check-inbox/`); first and last frames match (PSNR 49.8 dB, encoding noise only); the recorder printed `seam: the frame after the last saved frame starts the next loop`.

Gate: `rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)`

Film:

- `touching` / `clipped` on row text, dates and filler bars (first framing) → fixed: bar widths fit the narrower subject column, the text column keeps 12px before the date, the hover row no longer clips its own action icons.
- `touching: placeholder span.ss-bar … running into svg.mc-sym` (the snippet under the hover actions) → fixed: the story subject is shorter, so its snippet ends before the actions.
- `uneven padding` on the title → fixed with even padding.
- `framing: satellite span.ss-tooltip sits 56px from the right edge` (title at 360 wide) → fixed: title back to 330, then 312 so it ends before the date column instead of slicing "9:12 AM".
- `framing: div.ss-window is cut on the left` (a pass that bled the window off the left to hide the folder list) → fixed: window inset left again, folder list collapsed to icons instead.
- `[inbox] the script needs 34137ms` in the `--slow 4` seam film → stands: the warning reads the slowed clock; the real script ends at about 8.6 s of a 10.0 s loop (no warning at normal speed).
- `inconclusive` coverage (sampling gaps over 27 ms) → the beats were filmed again slowed at 60 ms.

Review (fresh-eye agent, from the frames of the 1.4x pass):

1. Window floats, list too far out for 830 px → fixed: 1.6x, folder list collapsed; the marker is about 16.6 px and the title text about 12.4 px at 830 px.
2. More filler rows than real rows → fixed: one more ordinary row (Mira Lindqvist); in the poster 5 worded rows against 3 filler rows.
3. The title broke "dropbox-share.example" at its hyphen → fixed: the domain is kept on one line (presentation only; the text is unchanged).
4. Hover actions heavier than the marker → stands: the marker is the extension's real 16 px stroke triangle in its real colour; making it filled or bigger would not be the product.
5. Inbox count never changes → stands: the count is in the shared mail shell, and the folder list is now collapsed, so no count shows.
6. About 4 s of nothing after the delete → fixed: rest cut (loop 11.5 s → 10.0 s, opening wait 0.9 s).
7. The title fades through the row text → stands: a 150 ms fade, as the system tooltip fades; seen only when slowed.
8. Hover actions cross-fade over the date → stands: a 120 ms fade, as in the `gmail` study.
9. Title half-covers Priya Shah's time → fixed (312 wide, ends before the date column).
10. Cursor tip on the triangle's bottom edge → stands: the hotspot is inside the marker so the title is the marker's; the triangle stays readable beside it.

Assumptions: the native title is drawn as the macOS system tooltip (light, 12 px, under the pointer); its wrap width is a choice, the text is the extension's exact string. A deleted message would show a confirmation toast in a real client; it is left out.

Unresolved: review 4 (the marker is quiet next to the action icons; that is how the real marker looks).

Not checked: 390 px and compact (a fixed-size video), `--states`, `--reduced`, the dark look, the live-pacing check in a real browser (the recording steps a virtual clock).

## Revision, 2026-11-26: marker before the name, the extension's own tip, the brand-name case, ends on the tip

What changed and why:

- The marker moved. The owner tested it on live Gmail and had it placed first in the visible sender line (src/ui/list-markers.js `place`, gmail.css `.gpc-list-marker[data-place="line"]`): 16 x 16 px, 6 px before the name, centred on the name's text, lifted 1 px. The scene now renders the marker as the first child of the sender line with `data-place="line"` and those rules. The real marker is there with the row's next paint and the name moves over at once; the scene opens the marker's room over 220 ms and eases the triangle in, so the change can be followed. The 6 px before the name is drawn as padding inside the opening box instead of a margin (same place on screen), so the box that grows is exactly the room the name moves over.
- The native `title` is gone. The extension's own tip (src/ui/list-tip.js) shows the marker's sentence (its aria-description) about 100 ms after the pointer rests on the marker, directly under it (6 px gap) and aligned with its left edge, in the link tip's look (.gpc-link-tip: border, radius 8 px, 13 px Outfit, the card). The scene draws it with `className="gpc-link-tip gpc-list-tip"` and the styles of shared/link-guard.css (imported, not copied), placed from the marker's box as list-tip.js `place` does. The macOS-style tooltip and its CSS are removed.
- The sender is the case the owner verified live: name "Dropbox", address `sender.test@gmail.com` (not shown; the list shows names). Subject "A file was shared" and time "9:41 AM" are fictional and unchanged. The other rows are unchanged.
- The ending. The cursor no longer deletes the message: the video ends on the tip, held about 4 s, and the next loop starts with a cut built as banner/index.tsx does it (`await a.snap({ ...initial })`, `a.place(REST)`, then `clock.now()` and `a.mark('start')`; `ENDS_WITH_CUT = true`). One addition: `a.place` leaves the previous loop's hover on the row, so the reset also makes a zero-distance `a.move(REST, { duration: 0 })`, which hands the hover to nothing; without it the new row arrived already lifted with its hover actions showing.

The rule's real output (reports/inbox-probe/rows2.mjs, kept out of git, listVerdict and markerVerdict with owner alex@larkfield.example, at commit 18e7a53):

- Dropbox <sender.test@gmail.com>: code `sender-brand-mismatch`; label "Suspicious sender: the name says Dropbox, but the address is a free email address"; tooltip "Sender check only: the name says Dropbox, but the address is a free gmail.com address. Open the message to see the full check."
- Priya Shah, Larkfield Bank, Tom Okafor, Mira Lindqvist: no marker.

Beats (frames at 60 fps in the recording): list at rest, cursor in the toolbar (0 to 1.1 s) … new mail opens at the top (1.1 s, frame 66) … the marker appears on its own before "Dropbox" (2.0 s, first visible at frame 122) … cursor to the marker, 0.9 s (3.1 to 4.0 s); the row lifts and shows its actions as it arrives … the tip opens 100 ms later and has faded in by frame 254 (4.23 s) … held to the end, 8.2 s (about 4 s; the 8 to 10 s length asked for and the beats before it leave that much). Poster at 6.4 s. Framing unchanged (window at 1.6x, no camera): at 830 px wide the marker is about 16.6 px and the tip's text about 13.5 px; the tip covers Priya Shah's row under it, never the marker or "Dropbox".

Gate (1280, every 400 ms, 22 frames): `rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)`

Film lines and how each was settled:

- `jump: … y -64.0px in one frame at 8.27s` (rows), `vanishes with no exit` on the arrival row and on the tip, and the kit's two `loop seam` warnings → stand: they are the cut at the loop's start, by design, as in the banner video; the recording starts after the reset.
- `settle snap: span.mc-row__name … shifted 2.8px with no transition running` → false alarm. A per-frame trace of the name (demo/out/probe/name-track.txt, from demo/out/probe/track.mjs) shows the name gliding 292.8 → 295.5 → 305.3 → 312.6 → … → 328.0 px over about 200 ms: the 2.8 px is the first frame of the glide, not a hop after it. The tool cannot credit the marker's growth to the first frame because the marker's box is 0 px wide before it (boxes under 4 px are not tracked).
- `inconclusive` coverage (sampling gaps) → the marker and the hover were filmed again close up (out/shots/inbox-marker-slow.png, out/shots/inbox-hover-close.png, out/shots/inbox-payoff-close.png) and the recording was checked frame by frame.

Recording: 1280 x 800, 60 fps, 8.200 s, 492 frames; inbox.mp4 182,161 bytes, inbox.webm 251,894 bytes. The last 200 saved PNG frames (from 4.87 s), and so the last 40, are byte-identical and show the tip; in the mp4, frames 452 and 491 differ only by encoding noise (PSNR 79 dB). Frame 0 shows the list before the new message. Frames checked: demo/out/check-inbox-v3/ (0, 80, 122, 126, 141, 215, 245, 254, 491, and sheet.png).

Not checked: the fresh-eye review (review.md) for this revision; 390 px and compact (a fixed-size video); `--states`, `--reduced`, the dark look; the cut as it looks when the video loops in a README.
