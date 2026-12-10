# Rehearsal: low-risk

Gold: the `banner` scene in this repository (its structure, window, ground, zoom, beats and cut), and through it `loading`. Kept: the same window, ground, type, inbox, cursor path, "Not checked" for about 0.45 s, the 1.24x push-in and the end on the result with a cut. Changed: an ordinary note; the banner is the real concise low-risk banner (no details, no Details button); the view eases in on the banner and the whole message down to its Reply and Forward buttons.

## What the detector returned

Input (`demo/shared/low-risk-story.ts`), at Standard sensitivity, automatic mode, no headers checked, no first-contact signal (a sender the device has seen before), on commit 7bc8623 (the detection and report files unchanged in the working tree):

- Sender: name `Elin Marsh`, address `elin@northmere.example`
- Link: text `northmere.example/agenda`, destination `https://northmere.example/agenda`
- Body text: `Hi Sam,` / `The agenda for Thursday’s meeting is at northmere.example/agenda. We start at 10 in the small room upstairs.` / `If you have the figures for the spring programme, bring them along and we can settle the dates.` / `See you then,` / `Elin` (joined with line breaks), no attachments

Result (`analyzeMessage`): label `Safe`, score 0, no findings, no coverage notes. `renderReport` (compact, as `src/content.js` calls it) returns mode `concise`: the summary only, `Low risk in available checks` (`displayRiskLabel`), `0 / 100`, `Authentication was not checked.`, `No matching rules.`; `applyChrome` hides Details (concise); no note row on a concise banner; `linkWarning` gives no warning, so the link keeps its plain look; `markerVerdict` gives no list marker. Probe: `reports/demo-probe/render-bands.mjs` (renders the real `renderReport` in Chrome from an esbuild bundle of `src/`), output in `render-bands.json`.

## Beats

Inbox still, cursor rests in the toolbar (0 to 0.9 s) … row click, the panel swaps to the message (about 1.7 s) … "Not checked" for about 0.45 s … the label rolls to "Low risk in available checks" and turns green, score and the two sentences arrive; nothing opens (about 2.3 s) … the view eases in 1.24x on the banner and the message (3.2 to 4.3 s) … holds to the end; the resting cursor fades. Loop 7.9 s, 474 frames; poster at 5.25 s. The next loop starts with a cut (`ENDS_WITH_CUT`).

Captured: 1280 wide (the video is a fixed 1280 x 800 recording), light look, standard fidelity. Gate loop at 500 ms (`demo/out/shots/low-risk-gate.png`); payoff stills (`low-risk-payoff3.png`); the label roll slowed 4x at 50 ms following the label (`low-risk-slow-label.png`). Recorded video checked at seven points (`demo/out/check-low-risk/`), and its last 40 frames are byte-identical PNGs showing the result.

Gate: `rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)`

## Film

- `lopsided: strong.gpc-label` (Not checked, Low risk) → stands: the checker counts the 6px status dot and its 6px gap as padding; the ink sits 8px from the pill's edge at both ends, as `.gpc-label` in `extension/styles/report.css` draws it. The banner scene has the same line.
- `appears with no entrance` / `vanishes with no exit` on `div.mc-view`, and the `jump:` lines at the end → stand: the cut that starts the next loop (the brief's `ENDS_WITH_CUT`); outside the recorded loop.
- `loop seam` warnings (state and cursor differ at the end) → expected for a scene that ends with a cut.
- `steps in its box: span.mc-item "Inbox12"` (an earlier pass) → follows the camera's scale; the banner scene has the same.
- First pass held 2.4 s; the resting cursor's fade (the Stage fades it 4 s after it stops) ended 27 frames before the end, so the last 40 frames were not still. Fixed: the hold is 2.7 s, the loop 7.9 s.

## Review (fresh-eye agent, from frames)

1. Low-risk ended on a 65 px banner in a mostly empty frame, its top on the window's address bar → fixed: the message has Reply and Forward under it (new optional `replies` on `MessageView`), and the view eases in on the banner and the whole message down to them, so the window's top and the search bar leave the frame as in the banner video.
2. The three end frames did not share one camera → fixed with 1 here and the likely-phishing scene's new view; low-risk's subject sits about 20 px lower than in the banner video because its message ends higher.
3. The result word rolled in with its first letter cut → fixed: the label's `Roll` is pinned to its start for another message's result (`Banner`'s `result` prop); the banner video keeps its recorded roll.
4. A wide gap between the dot and "Not checked" mid-change → was the same cut roll; gone with 3 (`low-risk-slow-label.png`).
5. Loop lengths differ (8.0, 7.9, 10.0 s) → stands: the brief sets 7 to 9 s for this video and 9 to 12 s for likely-phishing; README videos do not play in step anyway.

Assumptions: the sender's domain is known to this device (no first-contact finding); with a first contact the banner would show the same label but not be concise (a Details button, details closed). The story row stays unread at the cut.

Unresolved: about 100 px of white under the Reply and Forward buttons in the payoff; it is the real end of a short message.

Not checked: 390 px width and a compact design (a fixed-size README video has none); `--states` and `--reduced`; the dark look; the three videos side by side in the rendered README; live pacing in a real browser (the recording steps a virtual clock). The fresh-eye review saw the version before its fixes; the fixed frames were checked by me only.

## 2026-11-26: automatic header checks are the default

The owner made "Check Gmail headers automatically" the default (`defaultSettings.autoHeaders` true in `src/settings.js`), so the note's headers are read on its own right after the local check.

### What the detector returned

Probe: `reports/autoheaders-probe/probe.mjs low-risk pass` (kept out of git; output `low-risk-pass.json`), the repository's `src/` in Chrome through a fresh esbuild bundle of the working tree on top of commit 868e9fd, as `src/content.js` calls it (see `demo/scenes/banner/REHEARSAL.md` for the sequence of calls).

Input: the note in `demo/shared/low-risk-story.ts`, and the header block `LOW_RISK_HEADERS` in the same file: an ordinary message from the organisation's own mail server, normally authenticated. Deciding lines:

```
Received: from mail.northmere.example (mail.northmere.example. [203.0.113.21])
        by mx.google.com with ESMTPS id …
Authentication-Results: mx.google.com;
       dkim=pass header.i=@northmere.example header.s=nm2026 header.b=Qm9vT3Vu;
       spf=pass (google.com: domain of elin@northmere.example designates 203.0.113.21 as permitted sender) smtp.mailfrom=elin@northmere.example;
       dmarc=pass (p=QUARANTINE sp=QUARANTINE dis=NONE) header.from=northmere.example
DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=northmere.example; s=nm2026; …
From: Elin Marsh <elin@northmere.example>
```

`inspectHeaders` → status `strong`, `From Gmail`, binding `strong`, context `gmail`; SPF, DKIM and DMARC `pass`. `checkImportedHeaders` → no findings.

| Result | Label | Score | Findings |
|---|---|---|---|
| Local, no headers | `Safe` (`Low risk in available checks`) | 0 | none |
| With the headers | `Safe` (`Low risk in available checks`) | 0 | none |

Both banners are concise (no Details button, no details, no note row). What changes in the summary:

- Local: `Low risk in available checks` · `0 / 100` · `Authentication was not checked.` · `No matching rules.`
- With the headers: `Low risk in available checks` · `0 / 100` · `No matching rules.` · then the results row, titled: `Authentication` `From Gmail` `SPF Pass` `DKIM Pass` `DMARC Pass` (renderReport's concise branch calls `renderAuthentication(summary, …, { inline: true })`; on this banner it wraps to a second line).
- No sentence about the authentication: `Authentication passed.` is the `authPrompt` here, but it repeats the results row, and on a concise banner that row is already in view (`rowFolded` false), so `renderReport` does not draw the sentence. (The sentence the owner saw on live Gmail, `Authentication passed, but that alone does not make an email safe.`, is the warning form; on a low result it would read `Authentication passed.` and is drawn only where the row starts folded.)
- The button reads `Headers retrieved` with its check; while loading, Check headers dims, the mark spins and `Checking headers…` shows under it.

Reference picture with the extension's own CSS: `reports/autoheaders-probe/ref-low-risk/` (`local.png`, `checking.png`, `headers.png`).

Other variant tried: without a DKIM clause and signature, DKIM reads `Unavailable` and the summary adds `Some authentication results unavailable.` before `No matching rules.`; the signed block is the normal case for an organisation's own mail.

### The video, recorded again

Beats: inbox (0 to 0.9 s) … row click, the message opens in place … "Not checked" for about 0.45 s … the local result lands: `Low risk in available checks` · `0 / 100` · `Authentication was not checked.` · `No matching rules.` (about 2.4 s) … 0.25 s later the automatic header check runs quietly: only Check headers dims, for 1.0 s (an automatic check draws no spinning mark and no status line, `paintHeader` since 555468d) … the headers are in (about 3.7 s): the button crossfades to `Headers retrieved`, `Authentication was not checked.` fades and gives up its place so `No matching rules.` closes up beside the score, and the results row opens a line under the label: `Authentication` `From Gmail` `SPF Pass` `DKIM Pass` `DMARC Pass` … the view eases in 1.24x on the banner and the whole note (4.5 to 5.6 s) … holds to the end; the resting cursor fades. Loop 8.6 s (was 7.9 s), 516 frames; poster 6.4 s. The next loop starts with a cut.

Banner props used: `result`/`sequence` (LOW_RISK_RESULT, LOW_RISK_HEADER_RESULT), `header`, `quiet`, `noteExit="collapse"`; the results row is the new `summaryAuth` (its slot takes the line under the label, where the real summary wraps it at this width; `reports/autoheaders-probe/ref-low-risk-872/headers.png` is the real CSS at this banner's width).

Gate (`demo/out/shots/v2/low-risk-gate.png`): `rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)`. `clipped: dd "Pass" … by span.gpc-summary-auth-slot__clip` (the closed slot) → fixed: the closed slot is `visibility: hidden`, and its clip is a deliberate crop (`data-crop`) while it opens with the row still faded. The `jump:` lines at 8.7 s are the cut into the next loop; `lopsided`, the cut's `mc-view` lines and the `loop seam` warnings stand as before.

Recording: `docs/videos/low-risk.mp4` 577 KB, `low-risk.webm` 652 KB, `low-risk-poster.png` 109 KB; 1280 x 800, 60 fps, 8.6 s, 516 frames; recorder `seam: the scene ends with a cut; the next loop resets before its first frame`; the last 40 saved frames are identical and show the result. Checked frames: `demo/out/check-low-risk-v2/local.png` (2.5 s), `checking.png` (3.2 s, Check headers dimmed to 0.62), `final.png`.
