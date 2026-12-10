# Rehearsal: banner

Gold: `loading` (real chrome throughout, one list, content arriving in place) and the `gmail` product study for the mail layout. Kept from them: a full, populated list in the opening still, real words only on the story's row, the chrome steady while only the content changes. Changed: the product is an unbranded "Mail" client with the extension's banner; a `Camera` push-in carries the payoff.

Beats: inbox still, cursor rests in the toolbar (0 to 0.9 s) … row hover and click, the panel swaps to the message (about 1.7 s) … "Not checked" (to 2.8 s) … the label rolls to Suspicious, score and summary arrive, details open, the link gets its wavy underline (2.8 s) … the view eases in 1.24x on the banner (3.7 to 4.8 s), holds (to 7.1 s; poster at 6.2 s) … eases out (to 8.3 s) … back arrow click, the panel returns to the inbox, cursor slides along the toolbar to its rest (to about 9.9 s), the opening frame. Loop 11.0 s.

Captured: 1280 wide only (the video is a fixed 1280 x 800 recording), light look, standard fidelity. Gate loop at 500 ms; beats slowed 4x at 50 to 60 ms (open, result close-up, back and seam); push-in at 120 ms; label close-ups; opening and payoff stills. The recorded video checked frame by frame at six points (`demo/out/check/`).

Gate: `rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)`

Film:

- `lopsided: strong.gpc-label "Not checked" 21px left, 9px right` and `"Suspicious" 31px / 11px` → `out/shots/label-notchecked.png`, `label-suspicious.png` → stands. The checker counts the status dot and the warning icon as padding. At the close-up the ink sits 8px from the border on both ends for "Not checked", and 8px left, 10px right for Suspicious; both match the extension's own CSS (`extension/styles/report.css`, `.gpc-label` and `.gpc-label-warning`).
- `layout: div.mc-message__content leaves -40.61px below its last child` → payoff frames → stands. With the details open the message runs past the stage's foot, which the window bleeds off by design; only body filler bars are past the crop. Dropping one filler group cut it from -114 px to -41 px; removing the body would leave a void.
- `vanishes with no exit` on "Not checked" (earlier run) → fixed: the status word now rolls with `Roll`; the old word leaves upward at its own 12px while Suspicious rises in at 14px (`out/shots/slow-result.png`).
- `fat row` and `framing: the camera's focus sits 0px from the left edge` (first camera pass at 1.28x on the whole column) → fixed: the focus is now the banner with room so it is clear of the feather; zoom lowered to 1.24x, where the two-line "Why" and score paragraphs no longer read as fat one-line rows (a false reading of wrapped paragraphs at higher zoom).
- `lands on a transform` and `handoff shift` on the page swap (first pass) → fixed: the toolbars no longer rise with the swap (the pager is the same in both views); only the content under them rises 8px, on a lasting layer.
- `settle snap 0.5px` on the label and `steps in its box` on the Inbox nav item (seam film) → stand: they follow the camera's return to scale 1; half a pixel, not visible at speed.

Review (fresh-eye agent, from the frames):

1. Type small at 830 px outside the push-in → stands: 1280 x 800 is the brief's size; the push-in makes the reasons about 10.4 px at 830 px wide.
2. Reading pane half empty before the result → stands: the body is exactly what the detector read; adding text would change the evidence. It lasts about one second.
3. Toolbar icons sliced at the top of the payoff → stands, under the feather. The camera rests on the stage's foot, so the top crop falls through the toolbar at any zoom from 1.21x to 1.29x. Clearing it needs 1.30x or more, and 1.28x already failed the gate (see `fat row` above); below 1.21x the reasons shrink again.
4. Window bleeds left but shows its right edge in the payoff → stands: the window ends 40px from the stage's right edge, so any crop that keeps the banner whole shows it.
5. Label words overlap mid-change → stands: that is `Roll`'s drum, both words in one line, masked; seen only when slowed.
6. Pages overlap in the swap → stands: the 200 ms crossfade the page-swap recipe prescribes.
7. Cursor idle at the bottom right during the hold → stands: it cleared the way for reading and fades after 4 s at rest.

Assumptions: the story row stays unread after the message is opened and closed, so the loop closes on the opening frame. A real client would mark it read.

Unresolved: the toolbar sliver in the payoff (review 3).

Not checked: 390 px width and a compact design (a fixed-size README video has none); `--states` and `--reduced`; the dark look; GitHub's dark page around the video; the live-pacing check in a real browser (the recording steps a virtual clock).

## Later changes (by the coordinator, at the owner's request)

- "Not checked" shows for about 0.45 s instead of 1.2 s. The longer hold looked like Manual mode; in Automatic mode the check runs as the message opens.
- The video ends on the result, zoomed in, and no longer goes back to the inbox. The next loop starts with a cut: the script's first step snaps the state back and places the cursor at its rest point. The kit's two "loop seam" warnings (state and cursor differ at the end of the script) are therefore expected. Loop 8.0 s, poster at 5.45 s. The gate ends `rehearsal passed`.
- Not checked after these changes: the fresh-eye review, and the cut as it looks when the video loops in a README.

## 2026-11-26: automatic header checks are the default

The owner made "Check Gmail headers automatically" the default (`defaultSettings.autoHeaders` true in `src/settings.js`), so a freshly opened message gets its headers read on its own right after the local check. The video now shows that.

### What the detector returned

Probe: `reports/autoheaders-probe/probe.mjs banner pass` (kept out of git; output `banner-pass.json`), which runs the repository's `src/` in Chrome through a fresh esbuild bundle (`bundle.js` from `entry.js`, built from the working tree on top of commit 868e9fd, `defaultSettings.autoHeaders` already `true` there), as `src/content.js` calls the functions: `analyzeMessage` with the default settings, no first-contact signal, no thread; then `inspectHeaders(source, { address, messageId: "", date: NaN }, { fromGmail: true })`, `checkImportedHeaders`, `analyzeMessage` with those headers, `renderReport` (compact), `presentResult`, and `applyChrome`'s details and `authNote` rules.

Input: the message in `demo/shared/story.ts` (name `security@larkfield.example`, address `alerts@larkfield-secure.example`, the one link `larkfield.example/verify` → `https://larkfield-verify.example/session`, body `We noticed a new sign-in to your online banking. Review it at larkfield.example/verify.`), and the header block `MESSAGE_HEADERS` in the same file: what the phisher's own look-alike domain would really carry. It sends from its own server and has set SPF, DKIM and DMARC up for the domain it registered. The deciding lines:

```
Received: from mail.larkfield-secure.example (mail.larkfield-secure.example. [203.0.113.88])
        by mx.google.com with ESMTPS id …
Authentication-Results: mx.google.com;
       dkim=pass header.i=@larkfield-secure.example header.s=s1 header.b=Qm9vT3Vu;
       spf=pass (google.com: domain of alerts@larkfield-secure.example designates 203.0.113.88 as permitted sender) smtp.mailfrom=alerts@larkfield-secure.example;
       dmarc=pass (p=NONE sp=NONE dis=NONE) header.from=larkfield-secure.example
DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=larkfield-secure.example; s=s1; …
From: "security@larkfield.example" <alerts@larkfield-secure.example>
```

`inspectHeaders` → status `strong`, source `From Gmail`, binding `strong`, context `gmail`; SPF `pass`, DKIM `pass`, DMARC `pass`; no Reply-To. `checkImportedHeaders` → no authentication findings, no reply findings.

| Result | Label | Score | Findings (code, points) |
|---|---|---|---|
| Local, no headers | `Suspicious` | 50 | `sender-name-address` 25, `link-domain-mismatch` 25 |
| With the headers | `Suspicious` | 50 | `sender-name-address` 25, `link-domain-mismatch` 25 |

Label, score and findings do not change: passing authentication adds nothing and takes nothing away. What changes in the banner:

- The summary sentence becomes `Authentication passed, but that alone does not make an email safe.` (`authResultSentence` on a warning). It restates the results row, so `renderReport` marks it as `authNote` and `applyChrome` hides it while the details are open (they open on a warning). With the details open, the summary shows only the label and `50 / 100`.
- The details gain a titled `Authentication` section after the Links group and before the arithmetic (no Authentication group exists, since no check failed): `From Gmail` · `SPF Pass` · `DKIM Pass` · `DMARC Pass` (each `Pass` in the good green, `report.css dd[data-status="pass"]`).
- The arithmetic stays `Suspicious from 25 · Likely phishing from 65. Applied points · Sender and reply address 25 · Links 25. Category caps apply, so parts can be lower than the weights above.`; Why, What to do and both findings are unchanged.
- `paintHeader`: while loading, Check headers dims (aria-disabled), the spinning mark after it and `Checking headers…` (`HEADER_CHECKING`) under the buttons; after success the button reads `Headers retrieved` with its check.
- `autoHeaderWanted(defaultSettings, …)` is `true` for the local result: the check starts by itself.

A reference picture of the real banner, rendered from the same report with the extension's own CSS, is in `reports/autoheaders-probe/ref-banner/` (`local.png`, `checking.png`, `headers.png`).

Other realistic header blocks tried (same message):

| Variant | Methods | Label, score | Summary sentence |
|---|---|---|---|
| Signed (chosen) | SPF pass, DKIM pass, DMARC pass | Suspicious, 50 | `Authentication passed, but that alone does not make an email safe.` |
| No DKIM clause, no signature (DMARC passes through SPF) | SPF pass, DKIM unavailable, DMARC pass | Suspicious, 50 | `Some authentication results unavailable.` |
| `dkim=none (no signatures found)` | SPF pass, DKIM none, DMARC pass | Suspicious, 50 | `Authentication did not pass: DKIM None.` |

The signed block is the most common real case for a phisher's own domain and the instructive one: everything passes and the message is still a phish. No `header-other-domain` finding appears, because the passing domain is the From domain.

### The video, recorded again

Beats: inbox (0 to 0.9 s) … row click, the message opens in place … "Not checked" for about 0.45 s … the local result lands, the details open on their own and the link gets its wavy underline (about 2.4 s) … 0.25 s later, by itself, Check headers dims, the mark spins after it and `Checking headers…` opens a line under the buttons (about 2.7 to 3.7 s) … the headers are in: the button crossfades to `Headers retrieved`, `Authentication was not checked.` fades and gives up its place, the Authentication section's slot opens after Links and `From Gmail · SPF Pass · DKIM Pass · DMARC Pass` fades in; label and score stay (about 3.7 s) … the view eases in 1.24x (4.5 to 5.6 s) … holds to the end; the resting cursor fades. Loop 8.5 s (was 8.0 s; the header beat took 1.05 s, 0.55 s of it from the hold), 510 frames; poster at 6.2 s. The next loop starts with a cut.

Framing: the push-in now centres the banner from its top through the Authentication section (`payoffRect`), because the whole, taller banner sat inside the camera's feather (`framing:` line). The arithmetic and the note row still fit in the final frame.

Banner changes (`demo/shared/Banner.tsx`, `auto-headers.css`, all optional, described at the top of Banner.tsx): `authNote`, `summaryAuth`, `details.auth`, `noteExit="collapse"`. This scene uses `noteExit="collapse"`: without it the hidden 63-character sentence for passed authentication kept its place in the summary and left an empty second line under the label.

Gate (`demo/out/shots/v2/banner-gate.png`): `rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)`. Lines settled:

- `framing: the camera's focus sits 20px from the bottom edge` → fixed with `payoffRect`.
- `appears with no entrance: section.gpc-auth` and `settle snap: span.gpc-text-button … 38.4px` → fixed: the section waits mounted in a closed slot that opens and carries the arithmetic and note row down.
- `hard edge` on the section's words and `clipped: dd "Pass"` → fixed: the words fade in only after the slot has opened, and the closed slot is `visibility: hidden`.
- `jump: … y +11px in one frame at 2.74s [checking]` → stands: a sampling gap at speed (gaps up to 121 ms); the same beat slowed 4x at 40 ms shows no jump and the gate does not count it (`demo/out/shots/v2/banner-checking-slow.png`).
- `settle snap 0.8px` on the reveal slots, `lopsided` on the label, `layout: div.mc-message__content`, `appears/vanishes` on `div.mc-view`, the `loop seam` warnings → stand, as in the earlier notes (camera scale, the checker counting the warning icon as padding, the window running off the foot, the cut).

Recording: `docs/videos/banner.mp4` 1228 KB, `banner.webm` 1250 KB, `banner-poster.png` 290 KB; 1280 x 800, 60 fps, 8.5 s, 510 frames; the recorder ended `seam: the scene ends with a cut; the next loop resets before its first frame`; the last 40 saved frames are identical and show the result. Checked frames: `demo/out/check-banner-v2/local.png` (2.5 s), `checking.png` (3.3 s), `final.png`.

### Correction: an automatic check is quiet (recorded again)

Since 555468d the extension draws an automatic header check quietly (`paintHeader` in `src/content.js`: with `status.automatic` no spinning mark, no status line, nothing announced; only Check headers is unavailable while it loads). The first recording above showed the mark and `Checking headers…`, which only a clicked check shows. Banner gained an optional `quiet` prop (no mark, no status line); this scene uses it. The checking beat is now: Check headers dims for 1.0 s, then Headers retrieved and the result with headers. Timing, framing and length are otherwise unchanged (8.5 s, 510 frames, poster 6.2 s).

Gate after the change: `rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)`; the `jump` at the checking beat is gone with the status line. Recording: `banner.mp4` 1220 KB, `banner.webm` 1246 KB, `banner-poster.png` 290 KB; recorder `seam: the scene ends with a cut; the next loop resets before its first frame`; last 40 saved frames identical. Checked frames (replacing the earlier ones): `demo/out/check-banner-v2/local.png` (2.5 s), `checking.png` (3.3 s, the dimmed button), `final.png`.
