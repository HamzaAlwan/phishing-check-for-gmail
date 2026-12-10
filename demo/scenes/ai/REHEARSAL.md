# Rehearsal: ai

Gold: `ai-chat` (what was sent comes first, then a waiting state, then the answer with what it was based on; no sparkle used as decoration and no purple) for the story. The project's own banner scene for the frame: the same ground, window, mail shell and a 1.24x `Camera` push-in, so the videos look like one set. What changed: the answer is the extension's own verdict card inside its inline panel, not a chat thread. The sparkle is the extension's own icon on its real button and panel title.

Beats (with LOOP_MS 15.2 s):

| Time | What happens |
| --- | --- |
| 0 to 0.5 s | Inbox still |
| about 1.1 s | The row is clicked. The message opens with the banner's local result, details open as the real banner shows a warning (automatic mode, already checked) |
| about 3.0 s | "Review with AI" is clicked. The details close, the panel opens in its preview, and the button becomes "Hide AI review" |
| 3.7 s | The camera eases in 1.24x on the banner |
| 4.8 to 7.3 s | The consent is read |
| about 7.9 s | "Send email context for AI review" is clicked. The preview gives way to "Waiting for the AI review…" |
| about 9.2 s | The verdict card arrives under the local result. The payoff holds about 2 s; poster at 10.1 s |
| 12.2 s | The camera eases out |
| about 13.3 s | The back arrow is clicked. The inbox returns, and the message is reset while hidden |
| 15.2 s | Loop end |

Captured: 1280 wide only, because the video is a fixed 1280 x 800 recording. Light look, standard fidelity. Gate loop at 500 ms. Slowed beats: open and panel (`slow-open2.png`), the button label (`slow-icon.png`), send to verdict (`slow-send.png`, `slow-verdict.png`), and the seam (`slow-seam.png`). Zoomed stills of the preview and the payoff. All files are in `demo/out/shots/ai/`.

Gate: `rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)` (`gate-final.png`).

Film:

- `lopsided` on the Suspicious label stands. It is the same false alarm as in the banner scene: the checker counts the warning icon as padding.
- `layout: mc-message__content leaves … below its last child` stands. The message runs off the stage's foot, which the window bleeds off by design.
- The jumps on `gpc-icon` / `path` at the Review click (+4.4 px, +3.9 px) stand. They come from the Details chevron rotating 180 degrees as the details close, and the real CSS rotates it (`report.css .gpc-chevron`). `slow-icon.png` shows a clean rotation.
- `handoff shift` on `ss-roll__item` stands. It is the kit Button's label crossfade ("Review with AI" to "Hide AI review"), under one pixel.
- `appears, then moves` on `ss-collapse__glide` stands. It is the card's drop entrance. The real card also glides in (`report.css gpc-verdict-in`: from opacity 0.55, 4 px).
- `hard edge` on the preview's disclosures as the preview closes stands. Collapse dims the content while the edge passes, and at speed nothing is seen sliced.
- Fixed: a blank band while the details closed and the panel opened. The panel's outer Collapse is now `solid`, so its title is there from the first frame.
- Fixed: a blank band between the waiting line and the card. The waiting line now stays 220 ms into the card's arrival.
- Fixed: the cursor covered "AI" on the button and "review" on Send. Both are now aimed at the lower right, off the words.
- Fixed: the script ran over the loop. It was trimmed, and the inbox opening hold went from 0.8 s to 0.5 s.

Review (fresh-eye agent, from the frames):

1. The card fills little of the payoff, and the window's right edge shows. This stands so the set stays one: same window, ground and zoom as the banner video. The camera keeps the local verdict and the AI card in one shot, which is the point of the payoff.
2. The window floats on the plate at the wide size. This stands for the same reason: it matches the banner scene, the window bleeds off the bottom, and the push-in carries the reading.
3. The inbox is mostly bars and holds about 3 s. The hold is shortened (start wait 0.5 s). The bars are the shared shell's filler and stand.
4. The reason text stops at 65% of the card. This stands: it is the real CSS (`report.css .gpc-ai-reason max-width: 70ch`).
5. The local details are heavier than the panel before the zoom. This stands: a suspicious result opens its details on arrival in the real extension, and opening the panel closes them (`src/content.js`).
6. The panel shrinks to the waiting line and then grows. This stands as truthful: the real preview disappears at once when sending, the waiting line shows, then the card. The empty frame between them is fixed (see above).
7. A blank box while the details close is fixed (`solid`).
8. The cursor is still about 1.5 s while waiting. This stands: under 3 s, resting off the words.
9. The label is blank mid-crossfade. This stands: it is the kit Button's label fade, one frame at speed.
10. The chevron is mid-rotation. This stands: it is the real rotation.
11. The label padding is the `lopsided` note above.

Assumptions: automatic mode, so the banner has its result when the message opens. An AI connection on the default route (OpenRouter direct, GPT-6 Luna). "Include the email in AI reviews by default" is on, as it is by default, so the box is ticked and Send reads "Send email context for AI review". The story row stays unread, as in the banner scene.

Not checked: 390 px and a compact design (none for a fixed-size video). `--states`, `--reduced` and the dark look were not checked. Live pacing in a real browser was not checked either, because the recording steps a virtual clock.

## Later change (by the coordinator, at the owner's request for the banner video)

- The video ends on the AI's card beside the local result, zoomed in, and no longer goes back to the inbox. The next loop starts with a cut: the script's first step snaps the state back and places the cursor at its rest point, so the kit's two "loop seam" warnings are expected. Loop 13.4 s. The gate ends `rehearsal passed`.

## 2026-11-26: automatic header checks are the default

The owner made "Check Gmail headers automatically" the default, so the message's headers are read on their own right after the local check, before the reader asks the AI.

### What the detector returned

Banner: the same message and the same header block as the banner video (`MESSAGE` and `MESSAGE_HEADERS` in `demo/shared/story.ts`; probe `reports/autoheaders-probe/probe.mjs banner pass`; full record in `demo/scenes/banner/REHEARSAL.md`). Deciding lines: `Received: from mail.larkfield-secure.example (… [203.0.113.88]) by mx.google.com`, `Authentication-Results: mx.google.com; dkim=pass header.i=@larkfield-secure.example …; spf=pass (…) smtp.mailfrom=alerts@larkfield-secure.example; dmarc=pass (p=NONE sp=NONE dis=NONE) header.from=larkfield-secure.example`. `inspectHeaders` → `strong`, `From Gmail`, SPF, DKIM and DMARC `pass`; no findings from the headers.

| Result | Label | Score | Findings (code, points) |
|---|---|---|---|
| Local, no headers | `Suspicious` | 50 | `sender-name-address` 25, `link-domain-mismatch` 25 |
| With the headers | `Suspicious` | 50 | `sender-name-address` 25, `link-domain-mismatch` 25 |

With the headers the details gain the titled `Authentication` section (`From Gmail · SPF Pass · DKIM Pass · DMARC Pass`) after Links; the summary sentence `Authentication passed, but that alone does not make an email safe.` is hidden while the details are open and shows once they close. Opening the AI panel closes the details (`src/content.js`, the Review with AI handler sets `state.details = "closed"` and calls `applyChrome`), so from that moment the sentence stands beside `50 / 100`.

AI panel: `reports/autoheaders-probe/ai-probe.mjs` (the earlier `reports/demo-probe-ai/probe.mjs` with the headers read; outputs `ai-headers.txt` and, without headers, `ai-none.txt`). `buildPayload` with the headers changes exactly these fields: `authentication` from `not-checked` ×3 to `{ spf: "pass", dkim: "pass", dmarc: "pass" }`, `context.authenticationSource` from `not-checked` to `gmail`, `context.replyTo` from `not-checked` to `no-difference-reported`. `validatePayload` → valid. Those fields are printed only inside the closed disclosure "What the AI receives" (`renderAiDisclosure`: `Authentication` `SPF pass · DKIM pass · DMARC pass`, `Header source` `gmail`, `Reply-To relationship` `no difference reported`), which the video never opens. Everything the video shows is unchanged and was checked again: the consent rows (`Sends` … `(87 characters)` …, `To` `OpenRouter → Azure (OpenAI GPT-6 Luna). Billed to your OpenRouter account.`, `Redacted` …), the model drawn strong, `Send email context for AI review` (not disabled: no header check is pending), the hint, `Preview email content (87 characters of body text)`, the waiting line, and the scope line `Reviewed · Check summary and email · <time>` (`renderAiVerdict` names only the email choice). The illustrated answer (`suspicious`, the same reason, evidence `sender-identity`, `link-destination`) passes the real parser (`requestOpinion`) for this payload, and `verdictView` gives `Suspicious`, `Matches the local check`, `Sender identity`, `Link destination`, as before. The answer is still true of this message with passing authentication.

### The video, recorded again

Beats: inbox (0 to 0.5 s) … row click, the message opens in place … "Not checked" for about 0.45 s … the local result lands, details open, Review with AI and Check headers shown (about 1.8 s) … 0.25 s later the automatic header check runs quietly: only Check headers dims, for 1.0 s (no spinning mark and no status line; `paintHeader` draws an automatic check so since 555468d) … Headers retrieved; `Authentication was not checked.` gives up its place and the details gain the Authentication section (about 3.1 s) … the cursor travels from its resting place at the stage's foot to Review with AI and clicks it (about 4.3 s): the details close, the panel opens in its preview, the button becomes Hide AI review, and with the details closed the summary shows `Authentication passed, but that alone does not make an email safe.` (applyChrome) … the view eases in 1.24x; the consent is read for 2.1 s … Send … the waiting line … the verdict card (payoff), held about 2.9 s to the end. Loop 14.4 s (was 13.4 s; the header beat added about 2.3 s, of which 0.8 s came from the hold and 0.2 s from the consent read), 864 frames; poster 10.1 s. The next loop starts with a cut.

Banner props used: `phase`, `result`/`sequence` (STORY_LOCAL_RESULT, STORY_HEADER_RESULT in `story.ts`), `header`, `quiet`, `noteExit="collapse"`. The flagged link's underline now arrives with the result, as in the banner video.

Fixed on the way (`demo/shared/auto-headers.css`): the AI panel's rules for `.gpc-feedback` (a spinner before it, 10 px above and below) reached the banner's status line; they are kept to the panel, as gmail.css scopes them. headers.css hid the details' words at once when details close (a rule meant for a later result's details waiting); details that close over the AI panel now keep their words while Collapse dims and closes them (the gate's `vanishes with no exit` on the details rows).

Gate (`demo/out/shots/v2/ai-gate.png`): `rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)`. Remaining candidate lines stand as in the notes above (`lopsided`, `layout`, the chevron `jump`s at the Review click, `handoff shift` on the button label, `appears, then moves` on the card's drop, `steps in its box`, the cut's `mc-view` lines and the `loop seam` warnings). A `clipped: dd "Pass"` line came from the Authentication section's slot while it opens with its words still faded; the slot's clip is marked `data-crop` as a deliberate crop.

Recording: `docs/videos/ai.mp4` 1493 KB, `ai.webm` 1588 KB, `ai-poster.png` 168 KB; 1280 x 800, 60 fps, 14.4 s, 864 frames; recorder `seam: the scene ends with a cut; the next loop resets before its first frame`; last 40 saved frames identical and showing the card. Checked frames: `demo/out/check-ai-v2/local.png` (1.9 s), `checking.png` (2.6 s, the dimmed button), `final.png`.
