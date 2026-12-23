# Release checklist

Work through this list for every version that is published or handed to users. Tick each box (`- [x]`) as it is done, then write the version on the last line. `npm run check:release` and `npm run package` refuse to continue until every box is ticked and that line names the version in `extension/manifest.json`. Before the next release, untick the boxes again.

Whether and where the extension is published is the owner's decision; nothing here publishes anything.

## 1. Version

- [x] The next version number is decided and set in both `extension/manifest.json` and `package.json`. They must agree; `npm test` (`tests/release.test.js`) and `npm run package` both check it.

## 2. Build and tests

- [x] `npm ci`, then `npm test`, `npm run check:dist` and `npm run test:browser` pass on the commit to be released.
- [x] `npm run measure` shows no false alarms at Standard sensitivity beyond the three known ones, all 2001 Enron emails: `real-enron-amazon-partner-offers`, `real-enron-expedia-itinerary` and `real-enron-auction-links`. Rule changes that cleared them also missed real phishing, so they stay (`tests/server-endpoint.test.js`). Any other false alarm blocks the release.

## 3. Live Gmail

The saved-page browser tests cannot see Google's changes to Gmail, so these run by hand on a real account with the build to be released.

- [x] `npm run smoke:live -- --account <test address>` passes on the test account ([set-up and fallback](development.md#the-script-npm-run-smokelive)).
- [x] The by-eye steps of the [Live Gmail smoke checklist](development.md#live-gmail-smoke-checklist) pass.
- [x] The [Manual Gmail verification checklist](development.md#manual-gmail-verification-checklist) passes.
- [x] On a newsletter Gmail marks with “via” beside the sender, **Check headers** in the popup names the domain the checks passed for (**Authentication passed for …, not for …**) and the result stays **No strong warning signs** (`header-other-domain`, 0 points; the domain is never sent to the AI).
- [x] If AI review changed in this release: the [Live AI test checklist](ai-second-opinion.md#live-ai-test-checklist) passes. **1.0.0: skipped for the cloud routes by the owner's decision.** The Local model route had live runs against Ollama and LM Studio (`tests/live/`); OpenRouter, OpenAI and Anthropic had no live run since the offered models changed.
- [x] If the AI prompt, the offered models or the corpus changed in this release: the recordings in `tests/fixtures/ai-recordings/` were re-recorded with `npm run eval:ai -- ... --record` (billed) and `npm test` replays them with no changed answers. **1.0.0: re-recording skipped by the owner's decision;** `npm test` replays the existing recordings with no changed answers.

## 4. Privacy policy

- [x] The [policy page](privacy-policy.md) is published at its public address (the repository is public). Enter that address in the store listing at upload.
- [x] It still matches the code: compare it with the [Private data storage](how-it-works.md#private-data-storage) section and with `src/privacy/`, `src/ai/payload.js` and `src/background.js` for anything this release changed.
- [x] The one-click sentences still match the code: **Send to the AI in one click** is off by default, needs the confirmation in Settings, is kept per device for one provider, and for Local model and Own server also for one server address (`aiOneClick` in `chrome.storage.local`, `{ provider, origin }`; cleared on a provider or server change, on a switch to a model ending in `:cloud` or `-cloud`, or on disconnect; `src/session/one-click.js` `keepOneClick`), and sends the same payload as the preview flow with the email included (`tests/browser/one-click-gmail.test.js`, `tests/browser/one-click-popup.test.js`).

Policy text: [privacy-policy.md](privacy-policy.md). Its public address, for the store listing: https://github.com/HamzaAlwan/phishing-check-for-gmail/blob/main/docs/privacy-policy.md. When the policy changes, update its date line.

## 5. Store data-use declarations

Answers for the Chrome Web Store "Privacy practices" tab, from what the code does.

- [x] **Listing name:** "Phishing Check for Gmail™", the same as `name` in `extension/manifest.json`. The Chrome Web Store branding guidelines allow a Google trademark in a title only after "for", with the ™ symbol.
- [x] **Short description:** the manifest's `description` (132 characters at most): "Flags signs of phishing in the Gmail™ message you open and explains each one. Runs on your device. Optional AI second opinion."
- [x] **Detailed description ends with the attribution:** "Gmail is a trademark of Google LLC. Use of this trademark is subject to Google Permissions."
- [x] **Icon and screenshots** show no Google logo.
- [x] **Single purpose:** "Checks the Gmail message you open for signs of phishing, locally, with an optional AI second opinion you confirm."
- [x] **Data the extension handles:** Personal communications (email content, read locally; sent to the AI provider or server you chose only when you confirm a review with email context, or with each click on Send for AI review once you have confirmed one-click sending in Settings). Personally identifiable information (sender names and addresses; your own address is read locally and not sent). Website content (the Gmail page). Authentication information (your AI provider key, or the optional key for Own server, stored encrypted and sent only to that provider or server, and for Own server only over https or to this computer: with each review, and in a free check each time Settings is opened or reloaded and after a key is saved). Local model and Own server also store the server address you typed (a website address, which is not a user data category by itself). Not handled: health, financial and payment information as a category (amounts in an email are part of its text), location, web history, user activity.
- [x] **Certifications:** data is not sold or transferred to third parties outside the approved use; not used for purposes unrelated to the single purpose; not used to determine creditworthiness or for lending.
- [x] **Remote code:** none. All code ships in the package; the content security policy allows scripts only from the extension itself.

## 6. Permission justifications

- [x] `storage`: keeps your settings, encrypted trusted senders, feedback notes, sender history and the AI connection on your device.
- [x] `https://openrouter.ai/*` (optional): sends an AI review you confirmed to OpenRouter, only if you connect that provider, and the free check of its key (`GET /api/v1/key`) when Settings is opened or reloaded and after a key is saved.
- [x] `https://api.openai.com/*` (optional): sends an AI review you confirmed to OpenAI, only if you connect that provider, and the free check of its key (`GET /v1/models`) when Settings is opened or reloaded and after a key is saved.
- [x] `https://api.anthropic.com/*` (optional): sends an AI review you confirmed to Anthropic, only if you connect that provider, and the free check of its key (`GET /v1/models`) when Settings is opened or reloaded and after a key is saved.
- [x] `http://*/*` (optional): the AI second opinion can go to a model the user runs: an app on their own computer (such as Ollama at `http://127.0.0.1:11434`) or their own server. The user types that address, so it cannot be listed in the manifest. Nothing is granted at install. When the user selects Find models or Connect for Local model or Own server, the extension asks for that one site only (for example `http://127.0.0.1/*`), and Chrome shows the site before the user allows it. Plain http is accepted only for this computer or an IP address on a private network, and a key is never sent over plain http. Disconnect removes the access.
- [x] `https://*/*` (optional): the same request for an Own server reached over https (for example `https://models.example.com/*`): one site, asked for when the user selects Find models or Connect, shown by Chrome before it is granted, and removed by Disconnect.
- [x] `connect-src https: http:`: Needed because a policy cannot list IP ranges; the per-site permission above is the real limit.
- [x] The content script on `https://mail.google.com/*` is explained in the listing: it reads the open message to check it, and by default asks Gmail (on mail.google.com only, in the user's own session) for that message's original to read its authentication headers.

## 7. Screenshots

The store takes up to five screenshots at 1280 × 800. `node scripts/store-screenshots.mjs` makes eight of them in `docs/store/screenshots/`: the real extension, loaded in Chromium, on a plain unbranded mail page with fictional senders. Run it again after a change to anything the screenshots show. To make one, pass its name, for example `node scripts/store-screenshots.mjs 4-popup`.

- [x] `1-new-sender`: a first message from a new sender, with the **Can’t vouch for this sender** banner open: the reason and what to do.
- [x] `2-suspicious`: a **Suspicious** message with the banner open: reasons, What to do, and the score.
- [x] `3-likely-link`: a **Likely phishing** message with a flagged link and the click warning (**Goes to …** with the address to select, and Cancel).
- [x] `4-popup`: the toolbar popup over a thread of three checked messages.
- [x] `5-settings`: Settings → Local checks, showing scan mode, header checks, link warning and sensitivity.
- [x] `6-ai-preview` and `7-ai-opinion`: an AI review preview with **Data to send (JSON)** open, then the opinion beside the local result.
- [x] `8-local-model`: Settings with **Local model** connected after **Find models**, so the listing shows that a review can stay on the user's computer.
- [x] Five to upload with the listing: `2-suspicious`, `3-likely-link`, `4-popup`, `7-ai-opinion`, `8-local-model`.

## 8. Package

- [x] `npm run package` writes `release/phishing-check-for-gmail-<version>.zip`; that file is what is uploaded.
- [x] The release commit is tagged `v<version>` after this list is complete.

Checked for version: 1.0.0
