# Release checklist

Work through this list for every version that is published or handed to users. Tick each box (`- [x]`) as it is done, then write the version on the last line. `npm run check:release` and `npm run package` refuse to continue until every box is ticked and that line names the version in `extension/manifest.json`. Before the next release, untick the boxes again.

Whether and where the extension is published is the owner's decision; nothing here publishes anything.

## 1. Version

- [x] The next version number is decided and set in both `extension/manifest.json` and `package.json`. They must agree; `npm test` (`tests/release.test.js`) and `npm run package` both check it.

## 2. Build and tests

- [ ] `npm ci`, then `npm test`, `npm run check:dist` and `npm run test:browser` pass on the commit to be released.
- [ ] `npm run measure` shows no false alarms at Standard sensitivity.

## 3. Live Gmail

The saved-page browser tests cannot see Google's changes to Gmail, so these run by hand on a real account with the build to be released.

- [ ] `npm run smoke:live -- --account <test address>` passes on the test account ([set-up and fallback](development.md#the-script-npm-run-smokelive)).
- [ ] The by-eye steps of the [Live Gmail smoke checklist](development.md#live-gmail-smoke-checklist) pass.
- [ ] The [Manual Gmail verification checklist](development.md#manual-gmail-verification-checklist) passes.
- [ ] On a newsletter Gmail marks with “via” beside the sender, **Check headers** names the domain the checks passed for (**Authentication passed for …, not for …**) and the label stays **Low risk in available checks** (`header-other-domain`, 0 points; the domain is never sent to the AI).
- [ ] If AI review changed in this release: the [Live AI test checklist](ai-second-opinion.md#live-ai-test-checklist) passes.
- [ ] If the AI prompt, the offered models or the corpus changed in this release: the recordings in `tests/fixtures/ai-recordings/` were re-recorded with `npm run eval:ai -- ... --record` (billed) and `npm test` replays them with no changed answers.

## 4. Privacy policy

- [ ] The policy below is published at a public address and that address is entered in the store listing.
- [ ] It still matches the code: compare it with the [Private data storage](how-it-works.md#private-data-storage) section and with `src/privacy/`, `src/ai/payload.js` and `src/background.js` for anything this release changed.
- [ ] The one-click sentences still match the code: **Send to the AI in one click** is off by default, needs the confirmation in Settings, is kept per device for one provider, and for Local model and Own server also for one server address (`aiOneClick` in `chrome.storage.local`, `{ provider, origin }`; cleared on a provider or server change, on a switch to a model ending in `:cloud` or `-cloud`, or on disconnect; `src/session/one-click.js` `keepOneClick`), and sends the same payload as the preview flow with the email included (`tests/browser/one-click-gmail.test.js`, `tests/browser/one-click-popup.test.js`).

Policy text:

> **Phishing Check for Gmail™ privacy policy**
>
> Phishing Check for Gmail™ checks the Gmail message you open, inside your browser. It has no server, no account and no analytics, and its developer receives no data from it.
>
> **What it reads.** On mail.google.com it reads the open message: sender name and address, subject, visible text, links and their destinations, attachment names and image sizes, and your own address from the page title. By default, in Automatic scan mode, it also asks Gmail for the original source of each message you open, and it does the same in either mode when you choose Check headers. That request goes only to mail.google.com, in your own signed-in Gmail session, and the extension reads only the header block of the reply (sender, reply address, Gmail's SPF, DKIM and DMARC results, and the routing, message ID and date lines). This happens in memory; nothing from it is stored or sent anywhere else. You can turn automatic header checks off in Settings → Local checks.
>
> **What it stores on your device.** Your settings (scan mode, sensitivity, the header and link-warning choices) are kept in Chrome Sync, which Google syncs between your own browsers. Your trusted senders are encrypted and kept on this device only. Feedback notes you choose to save hold the rule codes, risk band, score and date, never a sender, link or text, at most 40 of them. A sender history holds salted hashes of sender domains and message IDs (at most 2,000) so the extension can tell a first message from a new domain; it is never synced or sent. If you connect an AI provider, your key is encrypted and kept for the browser session, or on this device if you choose Remember on this device, together with the provider and model names. For the Local model and Own server routes, the server address you typed is kept with them, and the key is optional. If you turn on Send to the AI in one click, the provider you confirmed it for is kept on this device, and for Local model and Own server also the server's address; changing either turns it off. Removing the extension deletes what it stored.
>
> **What leaves your device.** Only an AI review you confirm, and a check of your AI key. You choose the provider (OpenRouter, OpenAI or Anthropic) and give your own key, or you choose Local model or Own server and give an address. Local model sends the review only to an app on this computer, such as Ollama. Own server sends it to any address you type: over https anywhere, or over plain http only to an IP address on a private network, with a warning. A key for these routes is sent only over https or to this computer. The extension asks for access to that one address when you connect, and Disconnect removes it. Before anything is sent you see exactly what will be sent, unless you turn on Send to the AI in one click in Settings: after a confirmation that states what is sent and to whom, each click on Send for AI review then sends the summary and the email at once, and the panel shows what was sent afterwards. A summary review sends rule results and domain names, never full links or email text. If Include full visible email context is ticked, the subject, sender name and address and up to 20,000 characters of visible text are added, with labelled passwords and codes replaced by [redacted]. Each time you open or reload Settings with a saved cloud key, and after you save one, the extension sends that key, and nothing else, to the provider in a free request that only asks whether the provider still accepts it; no message data is sent, and the reply is not read beyond its status. For Local model and Own server, the extension instead asks your server for its list of models, with no message data. A model name ending in :cloud or -cloud runs on ollama.com, so the email leaves your computer. The provider's own terms and retention rules apply to what you send it, and your own server's rules apply to what you send there. OpenRouter requests are limited to model hosts that keep no data.
>
> **Limited Use.** The use of information received from Gmail by this extension adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements. Data is used only to show you the phishing check you asked for, is never sold, and never used for advertising or credit decisions.
>
> **Contact.** Open an issue at https://github.com/HamzaAlwan/phishing-check-for-gmail/issues.

## 5. Store data-use declarations

Answers for the Chrome Web Store "Privacy practices" tab, from what the code does.

- [ ] **Listing name:** "Phishing Check for Gmail™", the same as `name` in `extension/manifest.json`. The Chrome Web Store branding guidelines allow a Google trademark in a title only after "for", with the ™ symbol.
- [ ] **Short description:** the manifest's `description` (132 characters at most): "Flags signs of phishing in the Gmail™ message you open and explains each one. Runs on your device. Optional AI second opinion."
- [ ] **Detailed description ends with the attribution:** "Gmail is a trademark of Google LLC. Use of this trademark is subject to Google Permissions."
- [x] **Icon and screenshots** show no Google logo.
- [ ] **Single purpose:** "Checks the Gmail message you open for signs of phishing, locally, with an optional AI second opinion you confirm."
- [ ] **Data the extension handles:** Personal communications (email content, read locally; sent to the AI provider or server you chose only when you confirm a review with email context, or with each click on Send for AI review once you have confirmed one-click sending in Settings). Personally identifiable information (sender names and addresses; your own address is read locally and not sent). Website content (the Gmail page). Authentication information (your AI provider key, or the optional key for Own server, stored encrypted and sent only to that provider or server, and for Own server only over https or to this computer: with each review, and in a free check each time Settings is opened or reloaded and after a key is saved). Local model and Own server also store the server address you typed (a website address, which is not a user data category by itself). Not handled: health, financial and payment information as a category (amounts in an email are part of its text), location, web history, user activity.
- [ ] **Certifications:** data is not sold or transferred to third parties outside the approved use; not used for purposes unrelated to the single purpose; not used to determine creditworthiness or for lending.
- [ ] **Remote code:** none. All code ships in the package; the content security policy allows scripts only from the extension itself.

## 6. Permission justifications

- [ ] `storage`: keeps your settings, encrypted trusted senders, feedback notes, sender history and the AI connection on your device.
- [ ] `https://openrouter.ai/*` (optional): sends an AI review you confirmed to OpenRouter, only if you connect that provider, and the free check of its key (`GET /api/v1/key`) when Settings is opened or reloaded and after a key is saved.
- [ ] `https://api.openai.com/*` (optional): sends an AI review you confirmed to OpenAI, only if you connect that provider, and the free check of its key (`GET /v1/models`) when Settings is opened or reloaded and after a key is saved.
- [ ] `https://api.anthropic.com/*` (optional): sends an AI review you confirmed to Anthropic, only if you connect that provider, and the free check of its key (`GET /v1/models`) when Settings is opened or reloaded and after a key is saved.
- [ ] `http://*/*` (optional): the AI second opinion can go to a model the user runs: an app on their own computer (such as Ollama at `http://127.0.0.1:11434`) or their own server. The user types that address, so it cannot be listed in the manifest. Nothing is granted at install. When the user selects Find models or Connect for Local model or Own server, the extension asks for that one site only (for example `http://127.0.0.1/*`), and Chrome shows the site before the user allows it. Plain http is accepted only for this computer or an IP address on a private network, and a key is never sent over plain http. Disconnect removes the access.
- [ ] `https://*/*` (optional): the same request for an Own server reached over https (for example `https://models.example.com/*`): one site, asked for when the user selects Find models or Connect, shown by Chrome before it is granted, and removed by Disconnect.
- [ ] `connect-src https: http:`: Needed because a policy cannot list IP ranges; the per-site permission above is the real limit.
- [ ] The content script on `https://mail.google.com/*` is explained in the listing: it reads the open message to check it, and by default asks Gmail (on mail.google.com only, in the user's own session) for that message's original to read its authentication headers.

## 7. Screenshots

The store takes up to five screenshots at 1280 × 800. `node scripts/store-screenshots.mjs` makes eight of them in `docs/store/screenshots/`: the real extension, loaded in Chromium, on a plain unbranded mail page with fictional senders. Run it again after a change to anything the screenshots show. To make one, pass its name, for example `node scripts/store-screenshots.mjs 4-popup`.

- [x] `1-low-risk`: an ordinary message with the collapsed banner reading **Low risk in available checks**.
- [x] `2-suspicious`: a **Suspicious** message with the banner open: reasons, What to do, and the score.
- [x] `3-likely-link`: a **Likely phishing** message with a flagged link and the click warning (**Goes to …**, Cancel / Open anyway).
- [x] `4-popup`: the toolbar popup over a thread of three checked messages.
- [x] `5-settings`: Settings → Local checks, showing scan mode, header checks, link warning and sensitivity.
- [x] `6-ai-preview` and `7-ai-opinion`: an AI review preview with **Data to send (JSON)** open, then the opinion beside the local result.
- [x] `8-local-model`: Settings with **Local model** connected after **Find models**, so the listing shows that a review can stay on the user's computer.
- [ ] Five chosen for the listing. Suggested: `2-suspicious`, `3-likely-link`, `4-popup`, `7-ai-opinion`, `8-local-model`.

## 8. Package

- [ ] `npm run package` writes `release/phishing-check-for-gmail-<version>.zip`; that file is what is uploaded.
- [ ] The release commit is tagged `v<version>` after this list is complete.

Checked for version: none yet
