# Rehearsal: likely-phishing

Gold: the `banner` scene in this repository (its structure, window, ground, zoom, beats and cut), and through it `loading`. Kept: the same window, ground, type, inbox, cursor path, "Not checked" for about 0.45 s, the 1.24x push-in, the view resting on the stage's foot, and the end on the result with a cut. Changed: a Larkfield look-alike asking for the password under a deadline; the banner is the real Likely phishing banner, taller than the stage.

## What the detector returned

Input (`demo/shared/likely-phishing-story.ts`), at Standard sensitivity (Likely phishing from 65), automatic mode, no headers checked, no first-contact signal (the first result `src/content.js` shows, before its history lookup returns), on commit 7bc8623 (the detection and report files unchanged in the working tree):

- Sender: name `accounts@larkfield.example`, address `no-reply@larkfield-secure.example`
- Link: text `larkfield.example/sign-in`, destination `https://larkfield-verify.example/sign-in`
- Body text: `Your online banking access will be suspended within 24 hours. Please confirm your password at larkfield.example/sign-in to keep your account.`, no attachments

Result (`analyzeMessage`): label `Likely phishing`, score 100 (parts 118, capped). Findings, with points:

| Code | Points | First line |
|---|---|---|
| `sender-name-address` | 25 | The sender name shows the address accounts@larkfield.example, but the message comes from larkfield-secure.example. |
| `link-domain-mismatch` | 25 | Link says “larkfield.example” but goes to “larkfield-verify.example”. |
| `content-urgency` | 8 | The message uses urgent or threatening language. |
| `content-sensitive-request` | 20 | The message asks for credentials or a verification code. |
| `combo-credential-signin` | 40 | The message asks for a password or code and has a sign-in link to a site the sender doesn’t own, under time pressure. |

Score parts: Sender and reply address 25, Links 25, Wording 28, Combined signals 40. With five findings, `presentResult` folds the one under 10 points into `1 weaker sign: urgent wording +8`. The banner shows four "What to do" items (the sign-in advice first), the reassurance, the Why line (the two strongest findings), the groups Sender, Links (as the link comparison from `linkChips`), Wording and Combined signals, the weak line, the arithmetic line ending `Total capped at 100.`, and `Not phishing? Mark as false alarm`; buttons Check headers and Details (open). `linkWarning` gives a mismatch warning, so the link carries the flagged underline; `markerVerdict` gives no list marker. Every text is in the story file as the probe printed it (`reports/demo-probe/render-bands.mjs`, output `render-bands.json`).

Left out on purpose: an attachment (`Statement.pdf.html` would add `attachment-risky-type` 25, a fifth group and a taller banner for a message whose ask is already the sign-in link), and a different Reply-To (it needs a header check, which this video does not show).

## Beats

Inbox still, cursor rests in the toolbar (0 to 0.9 s) … row click, the panel swaps to the message (about 1.7 s) … "Not checked" for about 0.45 s … the label rolls to Likely phishing with its octagon, the card turns red, score and summary arrive, the details open on their own, the link gets its wavy underline (about 2.3 s) … the view eases in 1.24x (3.2 to 4.3 s) … the verdict holds to the end; the resting cursor fades. Loop 10.0 s, 600 frames; poster at 5.5 s. The next loop starts with a cut (`ENDS_WITH_CUT`).

## Fitting the tall banner

Both framings were filmed. Scroll (`out/shots/likely-scrolled.png`, `likely-scroll-beat.png`): after the verdict, one `scroll` of the reading pane. The pane can scroll only about 200 px, so the message and its link never come up, the label and score leave the frame, and the video ends on the arithmetic line cut by the stage's foot. Bleed (chosen, `docs/videos/likely-phishing-poster.png`): the view eases in on the banner from its top through the Links finding, which rests it where the banner video's view rests (the window's top and search bar above the frame, the toolbar cut by the top edge). The subject, sender, label, score, all four "What to do" items, "Why", Sender, Links, Wording and Combined signals are whole; only the weak line, the arithmetic and the note row run off the foot, as the window does. The calmer one: nothing moves after the push-in.

Captured: 1280 wide, light look, standard fidelity. Gate loop at 500 ms (`demo/out/shots/likely-phishing-gate.png`); payoff stills (`likely-phishing-payoff3.png`, `likely-verdict.png`, `likely-bleed.png`); the details' arrival slowed 4x (`likely-slow-foot.png`); the label roll slowed 4x following the label (`likely-phishing-slow-label.png`). Recorded video checked at six points (`demo/out/check-likely-phishing/`); its last 40 frames are byte-identical PNGs showing the verdict.

Gate: `rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)`

## Film

- `lopsided: strong.gpc-label "Likely phishing"` → stands: the 16px octagon and its gap count as padding; the pill is `.gpc-label.gpc-label-warning` from `report.css` (3px 10px 3px 8px).
- `layout: div.mc-message__content` / `section.gpc-banner leaves -95px below its last child` → stands: the banner runs past the stage's foot by design (the chosen framing above).
- `appears, then moves` on `p.gpc-weak`, `div.gpc-arithmetic`, `div.gpc-note-row` → stands: each fades in at its place in the details' stagger; the travel is the camera's push-in that starts after (`likely-slow-foot.png`), and the last two sit below the stage.
- `appears with no entrance` / `vanishes with no exit` on `div.mc-view`, `steps in its box` on the Inbox nav item, `handoff shift` on an `mc-sym` (an earlier pass), and the `jump:` lines → the cut at the loop start and the camera's scale; outside the recorded loop or as in the banner scene.
- `loop seam` warnings → expected for a scene that ends with a cut.
- First pass used the banner scene's focus (the whole banner): the camera barely zoomed and the verdict stayed small. Fixed with the focus above.

## Review (fresh-eye agent, from frames)

1. The ease-in hides the lower rows and stops on the Wording row half faded → now stops at the weak line under Combined signals; only detail rows bleed (the brief allows it); stands.
2. / 3. The end frames did not share one camera; a sliver of page and a blank address bar at the top → fixed: the view rests where the banner video's does.
4. The result word rolled in with its first letter cut → fixed: the label's `Roll` is pinned to its start for another message's result; the banner video keeps its recorded roll.
5. Loop lengths differ → stands: the brief sets 9 to 12 s here.
6. The dot and the octagon overlap for a moment at 2.2 s → stands: the dot fades as the octagon fades in (200 ms), the same as the banner video.

Assumptions: no first-contact finding (with one, the weak line would read `2 weaker signs: urgent wording, first message from this domain +8`). The story row stays unread at the cut.

Unresolved: the flagged link is visible only for a moment before the opening details push the body below the stage.

Not checked: 390 px width and a compact design; `--states` and `--reduced`; the dark look; the three videos side by side in the rendered README; live pacing in a real browser. The fresh-eye review saw the version before its fixes; the fixed frames were checked by me only.

## 2026-11-26: automatic header checks are the default

The owner made "Check Gmail headers automatically" the default, so the message's headers are read on their own right after the local check.

### What the detector returned

Probe: `reports/autoheaders-probe/probe.mjs likely pass` (kept out of git; output `likely-pass.json`), the repository's `src/` in Chrome through a fresh esbuild bundle of the working tree on top of commit 868e9fd (sequence of calls as in `demo/scenes/banner/REHEARSAL.md`).

Input: the message in `demo/shared/likely-phishing-story.ts`, and the header block `LIKELY_HEADERS` in the same file: the look-alike domain's own server with SPF, DKIM and DMARC set up for that domain. Deciding lines:

```
Received: from mail.larkfield-secure.example (mail.larkfield-secure.example. [203.0.113.88])
        by mx.google.com with ESMTPS id …
Authentication-Results: mx.google.com;
       dkim=pass header.i=@larkfield-secure.example header.s=s1 header.b=Qm9vT3Vu;
       spf=pass (google.com: domain of no-reply@larkfield-secure.example designates 203.0.113.88 as permitted sender) smtp.mailfrom=no-reply@larkfield-secure.example;
       dmarc=pass (p=NONE sp=NONE dis=NONE) header.from=larkfield-secure.example
DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=larkfield-secure.example; s=s1; …
From: "accounts@larkfield.example" <no-reply@larkfield-secure.example>
```

`inspectHeaders` → status `strong`, `From Gmail`, binding `strong`, context `gmail`; SPF, DKIM and DMARC `pass`. `checkImportedHeaders` → no findings.

| Result | Label | Score | Findings (code, points) |
|---|---|---|---|
| Local, no headers | `Likely phishing` | 100 (parts 118, capped) | `sender-name-address` 25, `link-domain-mismatch` 25, `content-urgency` 8, `content-sensitive-request` 20, `combo-credential-signin` 40 |
| With the headers | `Likely phishing` | 100 (parts 118, capped) | the same five |

What changes in the banner: the summary sentence becomes `Authentication passed, but that alone does not make an email safe.`, hidden while the details are open (they open on a warning), so the summary shows only the label and `100 / 100`; the details gain the titled `Authentication` section after the weak line (`1 weaker sign: urgent wording +8`) and before the arithmetic: `From Gmail · SPF Pass · DKIM Pass · DMARC Pass`; the button reads `Headers retrieved`. Why, What to do, the four groups, the weak line and the arithmetic are unchanged. `headerTrigger` gives `request` for the local result (so even the targeted setting would fetch); with the default the check runs regardless.

Reference picture with the extension's own CSS: `reports/autoheaders-probe/ref-likely/`.

### The video, recorded again

Beats: inbox (0 to 0.9 s) … row click, the message opens in place … "Not checked" for about 0.45 s … the local result lands: Likely phishing, 100 / 100, `Authentication was not checked.`, details open, the link's wavy underline (about 2.3 s) … 0.25 s later the automatic header check runs quietly: only Check headers dims, for 1.0 s (no spinning mark, no status line, `paintHeader` since 555468d) … the headers are in (about 3.6 s): `Headers retrieved`, `Authentication was not checked.` fades and gives up its place; the sentence for passed authentication stays hidden (details open); the Authentication section opens after the weak line … the view eases in 1.24x on the banner from its top through Links, as before (4.1 to 5.2 s) … holds to the end. Loop 6.8 s (was 6.0 s; at most 7.0 s as the owner asked), 408 frames; poster 6.3 s. The next loop starts with a cut.

Framing: unchanged, by the rule this video set: the verdict line, Why and What to do stay whole; the lower rows run off the foot. The new Authentication section sits under the weak line, so it is below the frame both before and after the push-in; what the header check visibly changes here is the button (`Headers retrieved`) and the summary losing `Authentication was not checked.`. Changing the framing to show the section would cut What to do or Why, which the rule forbids.

The resting cursor fades after 2.5 s instead of the kit's 4 s (`cursor.idle` on this Stage): with the default it faded during the last 0.35 s and the last 40 frames were not still.

Gate (`demo/out/shots/v2/likely-phishing-gate.png`): `rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)`; the remaining lines (`layout` for the banner and window running off the foot, `lopsided` on the label, the `loop seam` warnings) stand as in the notes above.

Recording: `docs/videos/likely-phishing.mp4` 1315 KB, `likely-phishing.webm` 1401 KB, `likely-phishing-poster.png` 333 KB; 1280 x 800, 60 fps, 6.8 s, 408 frames; recorder `seam: the scene ends with a cut; the next loop resets before its first frame`; the last 40 saved frames are identical and show the verdict. Checked frames: `demo/out/check-likely-phishing-v2/local.png` (2.5 s), `checking.png` (3.3 s, the dimmed button), `final.png`.
