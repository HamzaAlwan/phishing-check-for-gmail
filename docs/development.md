# Build, test and release

How to build the extension, run its tests, and check it by hand in Gmail before a release. For contributors and whoever releases the extension. The release steps themselves are in [the release checklist](release-checklist.md).

## Build and verify

For development, use Node.js 24 or later. Run these commands from the project directory to install dependencies, rebuild the extension, and run the unit tests.

```sh
npm ci
npm run build
npm test
```

`npm run format` rewrites the sources with Prettier (settings in `.prettierrc.json`, exclusions in `.prettierignore`), and `npm run format:check`, which CI runs, fails when a file is not formatted.

`npm test` runs the unit tests and the corpus gate. The corpus in `tests/fixtures/corpus.js` has 343 cases: 282 hand-written legitimate and phishing cases in seven languages, and 61 anonymised from real mail in `tests/fixtures/corpus-real.js` (37 phishing from the Nazario phishing corpus, 2024 and 2025, and 24 legitimate from the Enron corpus, 2001 and 2002). `tests/corpus.test.js` fails when a case no longer gets its expected label at Standard sensitivity. Cases marked out of scope or arguable carry a written reason. A real email keeps its true label even when the rules get it wrong: 19 real phishing emails the rules miss and 3 real legitimate ones they flag say why in `acceptedMiss` or `acceptedFalseAlarm`, and the test fails once a change fixes one, so the note is removed. When detection changes, run `npm test` and review any corpus failure before editing a case.

`npm run measure` prints, for each rule code, how many corpus phish it helped catch and how many it fired on, how many legitimate cases it fired on, the misses and false alarms at each sensitivity, and every out-of-scope or arguable case with its current label. For the missed phishing it also counts what each message would read if its sender were new to the reader: a warning, **Can’t vouch for this sender**, or still no warning. It also prints the evasion survival rate: `tests/fixtures/evasions.js` disguises every scored corpus case one way at a time (look-alike letters, zero-width characters, spaced-out or dotted words, a line break mid-sentence, the request after a comma, 20,000 characters of padding, mixed languages, a swapped domain ending), and the report shows, per disguise and sensitivity, how many phishing variants keep their label and how many legitimate variants get flagged. `tests/evasion.test.js` fails when a phishing variant drops below its original label at Standard or a harmless variant of legitimate mail gets flagged, unless it is listed as an accepted miss with a written reason. To measure real mail, save messages as `.eml` files, or `.mbox` files as public collections ship them, into `mail-samples/phish/` and `mail-samples/legit/` (the folder is ignored by git) and run `npm run measure -- --eml mail-samples`; add `--headers` to also use their authentication headers, as when header checks are on. Each message of an mbox is listed as `<file>.mbox#<n>`. The reader is local and approximate: it reads From, the HTML or plain-text part (8-bit text in its declared charset), links with their text, attachment names, image sizes from the HTML, and styles that hide text, and it takes the recipient's address from Delivered-To (or a single To) as the user's own address, which the extension always knows in Gmail.

`npm run measure` ends with the inbox shapes table. `tests/fixtures/corpus-inbox.js` holds 24 hand-written messages in eight shapes that reach an inbox after a mail service’s own filter: a supplier’s bank change, a sign-in link on the sender’s own domain, a request inside an image, a genuine platform that carries a scammer’s text, a charge notice with a phone number, a share on a hijacked tenant, a brand outside the catalog, and a language the rules do not read. Each shape has two phishing cases and one legitimate control. The table counts what the reader sees for each shape, with the sender known and with the sender new: a warning, **Can’t vouch for this sender**, or nothing. The cases are written, not collected, so the counts show which shapes the rules read; they are not a catch rate. On 23 December 2026, of the 16 phishing cases, 1 is warned and 15 show nothing when the sender is known; when the sender is new, 1 is warned, 4 read **Can’t vouch for this sender** and 11 show nothing. Of the 8 controls, none is warned and 2 read **Can’t vouch for this sender** when the sender is new. `tests/corpus-inbox.test.js` fails when a case reads differently, so a rule change records its effect in the fixture.

To measure the rules on your own recent Gmail, export it with Google Takeout: open [takeout.google.com](https://takeout.google.com), click "Deselect all", tick "Mail", choose the labels to include under "All Mail data included" (for example Inbox, Promotions, Updates and Spam), export once, download the archive, and unzip it into `mail-samples/takeout/` (`mail-samples/` is ignored by git). Then run `npm run measure:mailbox -- mail-samples/takeout/<path>/<file>.mbox`. It reads the file as a stream, so an export of several gigabytes works; it skips Sent, Drafts and Chat, mail older than two years (`--since YYYY-MM-DD` changes that) and mail from your own domains (`--own example.org`, repeatable), and `--limit N` stops after N messages. Each message is scored at Standard and High with Gmail's own authentication report read, and grouped by Gmail category (Spam, Trash, Promotions, Updates, Social, Forums, Primary, Other). It also plays the messages in date order to count how often an unflagged one would read **Can’t vouch for this sender**, after the two weeks the sender history needs. The report goes to `reports/mailbox-<date>.md` (or `--out`, which must be inside `reports/` or the system temporary folder) and holds only counts, rule codes, Gmail categories and sender and signing domains: flags and rules per group, the flagged messages by sender domain, and numbers for three open questions (the link-text rule, authentication passed for another domain, and the weights against Gmail's Spam label, which is not ground truth). It holds no subject, text, name, address or link path. Nothing is uploaded; the command never uses the network.

Public collections used so far (November 2026), and their terms: the [Nazario phishing corpus](https://monkey.org/~jose/phishing/) (yearly mbox files to 2025, CC BY 4.0, so anonymised entries may be committed with attribution); [phishing_pot](https://github.com/rf-peixoto/phishing_pot) (honeypot phishing and spam as .eml, up to October 2026, CC BY-NC 4.0, measured only); the [SpamAssassin public corpus](https://spamassassin.apache.org/old/publiccorpus/) ham (2002; copyright stays with the senders and no licence is given, so measured only); and the [Enron corpus](https://www.cs.cmu.edu/~enron/) (mostly 2001 and 2002, made public by the US energy regulator, distributed for research with no stated restriction beyond care for the people in it). On 1,184 real phishing and 999 real legitimate emails from them, Standard missed 822 phishing emails and flagged 95 legitimate ones; after the November 2026 changes of ROADMAP 3.17 (fake mailbox notices, newsletter boilerplate in callbacks, brands named only in the opening, look-alike brand names, three more catalog brands) it misses 649 and flags 90, and High misses 540 (was 649) and flags 101 (was 106). ROADMAP 3.17 lists the groups of phishing still missed, and its “Decided against” section the candidates rejected with their numbers. No public collection of recent legitimate mail allows redistribution, so the legitimate side is old; as a measure-only check of recent mail, 786 messages from public mailing-list archives of September to November 2026 (Apache's announce, Tomcat and httpd user lists, and python.org's announce list) are flagged by neither level, though they hold no commercial newsletters.

To turn a real message into a committed test case, save it as an `.eml` file inside `mail-samples/` and run `npm run anonymise -- mail-samples/phish/<file>.eml --kind phish --id real-<short-name>` (or `--kind legit`; add `--message <n>` for message n of an `.mbox` file). The script replaces the recipient's address and company domain with `recipient.example` (also in link hosts, `mailto:` links and base64 tokens in links, where phishing pages carry the address), personal names from the To and Cc lines (and any you add with `--name`) with placeholders, other people's addresses, and account numbers and codes with same-length dummies. It keeps the sender's domain, link hosts and paths, the wording and attachment names, because the rules depend on them. To hide a small company's domain, add `--replace-domain old.example=new.example` or `--invent-domain old.example` for an invented look-alike under `.example` (prefer a readable replacement: the invented letters can look random to `link-random-domain`); `--replace old=new` changes any other word, a sender's personal mailbox name included. `--accepted "<reason>"` records a real email the rules get wrong today, and `--origin` names the collection and message it came from. It prints the original and the anonymised lines side by side and writes to `tests/fixtures/corpus-real.js` only after you type `save` in a terminal. For a batch, `--preview` prints the same view and writes nothing, and `--yes` writes without asking once you have reviewed the preview; read every line, because automatic anonymising can miss a name in a greeting or a signature. It reads only files inside `mail-samples/`, which git ignores, and never uses the network.

Run the browser suite with Playwright’s Chromium. It loads the same unpacked build in an isolated profile and supplies synthetic Gmail pages at the Gmail origin.

```sh
npx playwright-core install chromium
npm run test:browser
```

`npm run test:browser` builds first and runs `tests/browser/*`. The checks cover mode changes, dynamic threads, tab isolation, popup selection, preferences, trust matching, one-click headers, paste import, and missing evidence. AI tests use mock responses to verify provider and model selection, session-only and remembered credentials, permission denial, exact previewed transmission, and stale responses. The tests intercept Gmail requests with synthetic messages.

Two more commands support releases:

```sh
npm run check:dist
npm run package
```

`npm run check:dist` rebuilds and fails if `extension/dist/` differs from what is committed. `npm run package` rebuilds, checks that `manifest.json` and `package.json` agree on the version, and writes `release/phishing-check-for-gmail-<version>.zip` from `extension/`. It needs the `zip` command.

GitHub Actions runs on every push and pull request. The `unit` job runs `npm test` and `npm run check:dist`, and the `browser` job runs `npm run test:browser`. On `v*` tags, a `package` job runs `npm run package` and uploads the ZIP as a workflow artifact.

The interface font, Outfit (SIL Open Font License), is inlined as a data URL in `extension/styles/design.css`, so Gmail never loads a file from the extension. Its notice is in `extension/THIRD_PARTY_NOTICES.txt`.

The Gmail DOM integration lives in `src/providers/gmail.js`, the provider-independent rules in `src/detection/`, and the AI integrations in `src/ai/`. Gmail’s page markup can vary by layout and can change independently of this extension.

## Sample checks in Gmail

Use your own test mailbox. Compose and send these messages to yourself. For link cases, use Gmail’s insert-link control to set the visible label and destination separately. Inspect the banner and popup without opening the links. Use **Standard** sensitivity for the expected labels (Suspicious starts at 25, Likely phishing at 65), and send each case as a separate email with an ordinary personal sender name. The tables use **Unflagged** as shorthand for a message without a warning: Gmail shows no banner, and the popup reads **No strong warning signs**. A first message from a new sender can read **Can’t vouch for this sender** instead, in a banner. A warning’s score sits beside its label in the banner and in the popup. A score below the warning level is in the popup’s details when it is above 0.

| Sample message                                                                        | Expected result                                                                                                                                              |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A plain note without links                                                            | **Unflagged**, with “No matching rules.”                                                                                                             |
| Visible link text `shop.example`, destination `https://help.shop.example/guide`       | **Unflagged**. The visible and actual hosts belong to the same registrable domain.                                                                   |
| Visible link text `shop.example`, destination `https://different.example/guide`       | **Suspicious, 25 / 100**. The reason shows both hostnames.                                                                                                   |
| Visible link text “Read the notes”, destination `http://192.0.2.10/guide`             | **Unflagged, 15 / 100** at Standard, with an IP-address finding. At High sensitivity the same score is **Suspicious**.                                        |
| “Dear customer, act within 24 hours or your account will be suspended.”               | **Unflagged, 11 / 100** at Standard, with separate greeting and urgency findings.                                                                             |
| “Act within 24 hours. Please confirm your password.”                                  | **Suspicious, 28 / 100**.                                                                                                                                    |
| “Please pay invoice 1042 as soon as possible.”                                        | **Unflagged, 20 / 100**. A payment request alone adds 12; it needs another signal, such as a bank-detail change or a different Reply-To, to reach Suspicious. |
| “Never share your password. Your payment was received.”                               | **Unflagged**.                                                                                                                                       |
| “Your mailbox is full.” with link text “Upgrade” to `https://different.example/up`    | **Unflagged**, with mailbox-notice wording that adds nothing: it comes from your own address. From outside, naming your address, it adds 25.         |
| A routine message with a harmless macro-format filename fixture such as `report.docm` | **Suspicious, 25 / 100**. Use the local suite for file types Gmail blocks.                                                                                   |

Open a conversation with two expanded messages. Check one, then select the other in the toolbar popup and confirm it says **Not checked**. Return to the inbox and open the popup again. You should see a prompt to open a Gmail message.

For **Automatic** (the default), open either test message and check that its score appears as its contents load. Select **Manual** in **Settings** (it saves at once), then open another message and check that it starts at **Not checked**.

A trusted domain also covers its subdomains (`acme.com` covers `mail.acme.com`); a trusted address matches only that address. For trusted senders, add your exact test mailbox. Check a message whose only finding is “Dear customer.” The greeting stays visible and the score drops from 3 to 0. Add the mismatched link case to a second message and confirm the trusted match preserves the warning. **Stop trusting** and **Undo** in the popup reverse a trust.

## Manual Gmail verification checklist

1. Reload the extension in `chrome://extensions`, then refresh Gmail. Open the popup from the inbox. Look for the compact **Open a Gmail message** prompt and **Settings** at the top.
2. Switch to Manual mode in Settings, open a message, and click **Check headers**. Look for **Checking headers…**, then **From Gmail** and the authentication results. Compare the statuses with that message’s Gmail **Show original** view. Some messages may have unavailable reports.
3. Enable Automatic mode and open a message. Confirm its local score appears first and then, without a click, the header button turns to **Headers retrieved** and the authentication line shows Gmail’s result (**Check Gmail headers automatically** is on by default), with no **Checking headers…** line and no error line on the way. Clear **Check Gmail headers automatically** in Settings, open another message, and confirm its local score appears with **Check headers** available and no header check starts.
4. In a thread with two expanded messages, check the second message. Switch between messages in the popup and confirm the first message retains its own result. Navigate away or switch Gmail accounts during another check and confirm the new view shows its own state.
5. Exercise the fallback with **Import Gmail headers**, which appears after a header check you started fails. Try both the selected message’s source and a different message’s source. The selected source should import, and a clear mismatch should be rejected.
6. Compare the popup and banner in light and dark mode, including a narrow window and a message with long findings. Use Tab to confirm that focus is visible and the controls can be activated with the keyboard.

## Live Gmail smoke checklist

Run this against a real Gmail account before each release. The saved-page browser tests cannot notice when Google changes Gmail's markup.

### The script: `npm run smoke:live`

The script opens Gmail for a throwaway test account in a browser with the extension loaded, opens the test messages and checks what the saved-page tests check. Every check is also proven on the saved Gmail page by `tests/browser/smoke-live.test.js`. It never runs in CI.

**Set-up, once**

1. Create a new Gmail account to use only for this test. Never use your own account.
2. Run `npm run smoke:live -- --login`. A Chromium window opens with the test profile and the extension. Sign in to the test account by hand, wait for its inbox, then close the window.
3. From any account, send the test account this email. One email is enough:
   - Subject `GPC smoke mismatch`, in rich text: the words `example.com` linked to `https://example.net` (use Gmail's insert-link control).
4. Optional extras, each checked when present and reported as skipped when not:
   - Subject `GPC smoke plain`: plain text with no links.
   - Subject `GPC smoke attachment`: any short text with one small attachment, for example a text file.

**Each release**

Run `npm run smoke:live -- --account <test address>`. It builds the extension, opens the test profile and prints a table of checks; it exits with 0 when every check passes and 1 when any fails. A failed check prints what was expected, what was found and what was on screen, followed by the diagnostics (the same counts as **Copy diagnostics**, with no mail text). Attach that output to the release issue and do not release.

Before any check it reads the signed-in address from Gmail and stops unless it is the `--account` address (compared without regard to case). If the profile is not signed in, it stops and asks you to run `--login` again.

**What it checks**

| Where                             | Checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inbox                             | The message-list reader finds rows; no **Checks are not running** notice; Gmail's styles move no part of a banner                                                                                                                                                                                                                                                                                                                                                                                     |
| `GPC smoke mismatch` (required)   | The message is checked; the label is **Suspicious**; **Details** names `example.com` and `example.net`; the link is marked; a click on it opens the extension's question and **Cancel** stays in Gmail with no new tab; after the automatic header check (with a click on **Check headers** if it did not succeed) the banner says **Headers retrieved** and SPF, DKIM and DMARC each have a result (none **Unavailable**); no **Checks are not running** notice; Gmail's styles move no part of the banner |
| `GPC smoke plain` (optional)      | The message is checked; the result is **No strong warning signs**, and in Automatic mode no banner is on screen                                                                                                                                                                                                                                                                                                                                                                                  |
| `GPC smoke attachment` (optional) | **Details** names the attachment when a rule uses it; otherwise it passes with a note                                                                                                                                                                                                                                                                                                                                                                                                                 |

"Gmail's styles move no part of a banner" means every visible element of the banner lies within the banner's left and right edges, and every list and list item in it keeps the indent the extension's own stylesheets give it, measured on a copy of the banner in an empty frame. This is the check that would have caught the AI tags that Gmail's list styles indented.

**What it never does.** It never sends, deletes, archives, stars, labels or reports mail. It only navigates and reads. It clicks only a message row to open it, the extension's own buttons, and the marked link followed by **Cancel**; never the address in that question. Opening a message marks it as read.

**If Google refuses the bundled Chromium** (sign-in blocked, or the session is gone when the run starts), use your installed Chrome with a separate profile folder instead:

1. Start Chrome with a new profile folder, sign in to the test account by hand, and load the extension: `chrome://extensions` → **Developer mode** → **Load unpacked** → this repository's `extension` folder. Then quit Chrome.
   `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --user-data-dir="$HOME/gpc-smoke-chrome" https://mail.google.com/`
2. Each release: run `npm run build`, start Chrome again with a debugging port, and select the reload button of Phishing Check for Gmail™ in `chrome://extensions`.
   `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --remote-debugging-port=9222 --user-data-dir="$HOME/gpc-smoke-chrome"`
3. Run `npm run smoke:live -- --account <test address> --connect http://127.0.0.1:9222`. It opens one tab, closes it at the end and leaves Chrome running.

**The profile folder is a credential.** `.smoke-profile/` in the repository (and `~/gpc-smoke-chrome` if you used the fallback) holds a signed-in Google session. Git ignores it; never copy or share it. To remove it, quit the browser and delete the folder (`rm -rf .smoke-profile`), then sign the test account out of all devices in its Google Account security settings.

### By eye

The script does not cover these. It covers what earlier versions of this list checked by eye: a banner with a label and no **Checks are not running** notice, the link warning with **Cancel**, the attachment in **Details**, and the inbox list.

1. Open a conversation with several expanded messages: the banner names the right sender and the popup lists each expanded message.
2. On the test message, hovering the marked link shows **Goes to example.net**, and selecting the address in the click warning opens one new tab. An ordinary link in the same message opens without a question.
3. Open a message in **Spam**. Gmail's notice (“Why is this message in spam?”) is quoted under **Sender** in **Details** with 0 points. If Gmail shows a red or yellow warning on any message, check that the banner quotes it, and save the page (**Save page as → Web page, complete**) for roadmap 3.4.
4. Open a draft and a chat. Neither shows **Checks are not running**.
5. Look at the banner and the popup in dark mode and in a narrow window.
6. If **Checks are not running** appears anywhere above, select **Copy diagnostics**, attach the copied text to the release issue, and do not release.
