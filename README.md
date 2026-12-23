# Phishing Check for Gmail™

Phishing Check for Gmail™ is a Chrome extension that flags signs of phishing in the Gmail message you open and explains each one. Local checks work without an account or API key for an AI provider. An optional [AI second opinion](docs/ai-second-opinion.md) can review the local findings and, if you include it, visible email content.

Gmail is a trademark of Google LLC. Use of this trademark is subject to Google Permissions. This project is not affiliated with Google.

## See it work

Seven short clips show what the extension does. Each is a drawn illustration of the extension in an unbranded mail client, not a screen recording: the messages and senders are fictional, and every result, label and sentence is what the extension really returns for that message. Select a clip to open it as a video.

### A message with nothing to report

The check runs as the message opens. When it finds nothing to act on, it shows nothing in the message, because a line saying “no warning signs” on every email would read as “safe”, also on phishing the rules miss. The toolbar popup shows the result when you ask.

### A first message from a new sender

Nothing in the message breaks a rule, but the sender is new and the link asks you to open a document. The banner reads **Can’t vouch for this sender**, and a click on the link asks first.

[![The inbox, then a first message from a new sender opens and its banner reads Can’t vouch for this sender. A click on the View document link opens a warning with the reason, where only selecting the address continues.](docs/videos/new-sender.gif)](docs/videos/new-sender.mp4)

### A suspicious message

The sender name shows one address and the message comes from another, and a link goes somewhere other than its text says. The banner reads **Suspicious** and gives the reasons, then what to do. Authentication passes here, because the look-alike domain is the sender’s own: a pass alone does not make a message safe.

[![The inbox, then a message opens and its banner reads Suspicious, 50 of 100, with the two reasons. The headers are read without a click and the details list SPF, DKIM and DMARC as passed.](docs/videos/banner.gif)](docs/videos/banner.mp4)

### A message that is very likely phishing

The same tricks, plus a password request under time pressure. The banner reads **Likely phishing**.

[![The inbox, then a message opens and its banner reads Likely phishing, 100 of 100, with its reasons.](docs/videos/likely-phishing.gif)](docs/videos/likely-phishing.mp4)

### Links: where they really go

Rest the pointer on a flagged link to see its real destination. A click asks first and opens nothing on its own.

[![The pointer rests on a flagged link and a tip shows its real destination. A click opens a warning with Cancel, where only selecting the real address continues.](docs/videos/link.gif)](docs/videos/link.mp4)

### The message list

A triangle before a sender’s name marks a sender whose name claims a known brand while the address is a free email address or a look-alike domain. Rest the pointer on it to see why.

[![A new message arrives in the list. A triangle appears before the sender name Dropbox, and a tip explains that the address is a free email address.](docs/videos/inbox.gif)](docs/videos/inbox.mp4)

### Message headers: a forged sender on the real domain

Here the sender’s address is exactly right, so the local check finds nothing and shows nothing. The message’s authentication headers tell another story: SPF and DMARC failed, and a **Suspicious** banner appears. The extension reads the headers by itself after the local check.

[![A message from the bank’s real address opens with no banner. The headers are read without a click, and a Suspicious banner appears because SPF and DMARC failed.](docs/videos/headers.gif)](docs/videos/headers.mp4)

With **Check Gmail headers automatically** turned off in Settings, **Check headers** in the toolbar popup reads them.

### The optional AI second opinion

**Review with AI** first shows exactly what will be sent and to which provider. Nothing leaves the browser before you send it. The answer appears beside the local result.

[![A click on Review with AI opens a preview of what will be sent. After Send, the AI verdict Suspicious appears under the local result.](docs/videos/ai.gif)](docs/videos/ai.mp4)

The clips are made in [`demo/`](demo/README.md).

## Install in Chrome

Use desktop Chrome 123 or later. The extension comes prebuilt, so you can install it without Node.js or npm.

1. On the GitHub repository page, select **Code → Download ZIP** and extract the download. If you already cloned the repository, use that copy. If you received a packaged `phishing-check-for-gmail-*.zip`, extract it and use the folder containing `manifest.json` in step 3.
2. In Chrome, type `chrome://extensions` into the address bar and turn on **Developer mode**.
3. Click **Load unpacked**. For a repository download or clone, select the `extension/` folder inside the project. The folder you select should directly contain `manifest.json`. Chrome will show a **Phishing Check for Gmail™** card when it loads.
4. Open or refresh [Gmail](https://mail.google.com/) and open a message. A check runs automatically and its result appears above the message. To open the toolbar popup, choose **Phishing Check for Gmail™** from Chrome’s Extensions menu. You can pin it there for easy access.

To update an unpacked installation, update the files in the same folder, click **Reload** on the extension’s card in `chrome://extensions`, then refresh Gmail. Keep that folder in place so Chrome can load it. [Chrome’s unpacked extension guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)

A slide deck that walks through how the extension works, how to use it, and how to install it is in [`docs/presentation/`](docs/presentation/Phishing-Check-for-Gmail.pptx) (PowerPoint).

## Try it and change settings

- To try the extension without opening a mailbox message, open the popup, select **Settings → Practice checks**, then click **Run sample checks**. The four samples (a plain note, a mismatched link, urgency with a password request, and a password request with an off-site sign-in link that a combination lifts to Likely phishing) use your current sensitivity setting.
- Under **Settings → Local checks**, choose **Automatic** or **Manual**, set the sensitivity, and turn **Check Gmail headers automatically**, **Warn before opening flagged links** and **Mark suspicious senders in the message list** off or on (all three start on; the header check runs only in Automatic mode, and the list markers follow their switch in both scan modes). These preferences save when you change them, and **Settings saved.** appears beside the heading. Use **Save trusted senders** to apply changes to the trusted-sender list. The same panel names the keyboard shortcut that checks the message in view. **Clear sender history** and **Disconnect and forget** ask for confirmation first.
- When several messages are expanded in a Gmail thread, use **Message in this thread** in the popup to switch between their results. Each entry reads like **2 · Likely phishing · PayPal Support**, and the popup opens on the message with the most serious result.

## Frequently asked questions

Short answers. The same questions are on the Settings page, under **Frequently asked questions**. The sections linked from each answer explain the part in full.

### How it works

#### What happens when I open an email?

1. The extension reads the open message in Chrome: the sender’s name and address, where the links really go, the wording, and the names of attached files.
2. Local rules add points to a score out of 100. When there is something to act on, a banner above the message shows the result: **Can’t vouch for this sender**, **Suspicious** or **Likely phishing**. Otherwise the message gets no banner, and the toolbar popup reads **No strong warning signs**.
3. The extension asks Gmail for the message’s authentication results (SPF, DKIM and DMARC) and adds them to the result.
4. **Details** in the banner explains why, and what to do.
5. If you set it up, **Review with AI** asks an AI model for a second opinion.

Steps 1 to 4 run on their own in Automatic scan mode. In Manual scan mode, a check runs only when you start it. Step 3 follows **Check Gmail headers automatically** in **Settings → Local checks**. More: [How local checks work](docs/how-it-works.md#how-local-checks-work).

#### Does “No strong warning signs” mean the email is safe?

No. The toolbar popup reads **No strong warning signs** when the score stayed below the first warning level on what the extension could read. The extension draws no banner on such a message, because a banner on every email would read as “safe”, also on phishing the rules miss.

**Can’t vouch for this sender** means the same, and that the sender is new to you and the message has a link to another site, a link that asks you to sign in or open something, an attachment, text inside images or a weak warning sign. If it asks you to sign in, pay or share something, confirm it through a site or phone number you already use.

The rules are a second pair of eyes, not a filter. In tests on public collections of real phishing emails, Standard sensitivity flagged 55% and High flagged 61%. Still take care with any request for a password, a payment or personal details.

#### What does the extension not check?

- **Attachment contents:** it reads only the file name.
- **Pages behind links:** it reads the link’s address and never visits it.
- **Text inside images.**
- **Mail it was not shown:** messages you have not opened, and collapsed messages in a conversation.

#### Do I need an account, and does it cost anything?

Local checks need no account and no key, and they cost nothing.

The [AI second opinion](docs/ai-second-opinion.md) is optional. It needs your own key from OpenRouter, OpenAI or Anthropic, and that provider bills your account for each review. Or it can use a model on this computer or your own server, which needs no key unless your server asks for one. The extension has no server and no account of its own.

### Warnings

#### The email is genuine but got a warning. What does “Mark as false alarm” do?

It saves a short note on this device, so you have a record of which rules were wrong.

- **Where to find it:** open **Details** on the warning and select **Not phishing? Mark as false alarm** at the end. In the popup, it is **False alarm** under **More actions**.
- **What the note holds:** the verdict, the result label, the rule codes, the score and the date. It holds no sender, link or email text.
- **What it does not do:** it does not change this email’s result or how later emails are checked. Nothing is sent to anyone.
- **How to undo it:** select **Undo** right after saving, or clear the notes in **Settings → Feedback notes**.

**Export notes** in **Settings → Feedback notes** saves them as a file. You can share that file with the people who maintain the rules.

#### How do I stop warnings for a sender I know?

Trust the sender. In the popup, select **More actions**, then **Trust this sender**. Or add the address or domain to **Trusted senders and domains** in **Settings → Local checks**.

Trust takes up to 10 points off weak signs. Strong signs keep their warning, even for a trusted sender. Examples are a link that shows one site and goes to another, and a request for a password. One exception: when Gmail’s own report confirms the trusted sender (DMARC passed), a link that goes to that sender’s own domain is accepted whatever its text shows, such as a footer that prints another site’s address over the sender’s click tracker.

#### A phishing email got no warning. What should I do?

1. Leave its links, attachments and phone numbers alone.
2. In Gmail, choose **Report phishing** from the message menu.
3. Open the toolbar popup and select **More actions**, then **Missed phishing**. On a **Can’t vouch for this sender** banner, **Details** ends with **Missed something? Report a miss**. Either saves a note on this device, like a false alarm note.

To get more warnings, set **Sensitivity** to High in **Settings → Local checks**. High warns on weaker signs and gives more false alarms.

### Privacy and AI

#### Is my email data safe? Does it leave my browser?

Local checks run in Chrome. The extension has no server, collects no usage statistics, and reads email text in memory without storing it.

The extension makes three kinds of request:

- **Header check:** it asks Gmail for the open message’s headers. The request goes only to `mail.google.com`, in your own signed-in Gmail session. More: [Check authentication headers](docs/how-it-works.md#check-authentication-headers).
- **AI review:** only after you set it up and ask for a review. It goes to the provider or server you chose.
- **Key check:** when you open Settings with a saved AI connection, the extension asks the provider whether the key still works. This request carries only the key, never email data. For a Local model or Own server, it asks the server for its list of models instead, with or without a key.

#### What is shared with the AI?

Nothing, until you connect a provider, select **Review with AI** and confirm. A preview first shows exactly what will be sent and to whom.

- **The check summary, always:** rule codes and counts, the sender’s domain, the authentication results, the domains that links show and lead to, attachment file types, and the kinds of request found, such as a password request.
- **The email, unless you untick it:** the visible subject, the sender’s name and address, and up to 20,000 characters of visible body text. Passwords and codes that follow a label are replaced with `[redacted]`. This is pattern-based and can miss some.
- **Never sent:** attachment contents, raw headers, and other messages in your mailbox. Text quoted inside the email is part of its body.

To send no email text, turn off **Include the email in AI reviews by default** in **Settings → AI second opinion**. With **Send to the AI in one click** on, there is no preview: one click sends the summary and the email, and **What was sent** shows them afterwards. More: [AI second opinion](docs/ai-second-opinion.md).

#### Are the links in my email shared? Does the extension open them?

The extension never opens a link. It reads each link’s address in the page.

- **Local checks:** link addresses stay in Chrome.
- **AI review, check summary:** for up to ten links, only the domain the link text shows and the domain it leads to, such as `example.com`. A full address, path or query is never sent.
- **AI review, with the email included:** the body text is sent as you see it. An address written out in the text is part of it. The hidden address behind a link is not.

#### Does the AI provider keep my email?

That depends on the route you chose. The extension itself stores nothing about a review.

- **OpenRouter:** requests go only to model hosts that keep no data: Azure for GPT models, and Amazon Bedrock or Google Vertex for Claude models.
- **OpenAI direct:** the extension turns off optional response storage. OpenAI’s API retention terms apply.
- **Anthropic direct:** Anthropic’s API retention terms apply.
- **Local model:** the review goes only to an app on this computer. What that app does next is up to it. A model name ending in `:cloud` or `-cloud` runs on ollama.com, so the email leaves this computer.
- **Own server:** the review goes to the address you typed, over https or, on a private network, plain http. Your server’s own retention rules apply.

#### What is stored on my device, and how do I delete it?

- **Your settings:** synced with your Chrome profile.
- **Trusted senders:** encrypted on this device. Edit the list in **Settings → Local checks**.
- **Sender history:** scrambled (hashed) sender domains and free mail addresses, not readable names. Delete it with **Clear sender history**.
- **Feedback notes:** up to 40 notes with no sender, link or text. Delete them with **Clear notes**.
- **Your AI key:** encrypted, and kept only until Chrome closes unless you choose to remember it. For a Local model or Own server, the server address is kept with it. Delete both with **Disconnect and forget**.

Email text and AI answers are never stored. More: [Private data storage](docs/how-it-works.md#private-data-storage).

## Security and permissions

What the extension can reach, what code it runs, how it was built, and what to know before you use it on company mail. For security reviewers.

### What the extension can access

- **One Chrome permission:** `storage`, for its own settings and the data listed under [Private data storage](docs/how-it-works.md#private-data-storage).
- **One site:** it runs on `https://mail.google.com/*` only. There it can read the Gmail page, and it requests the open message’s original from Gmail in your own signed-in session to read its headers. This is the main exposure, as with any extension that runs on Gmail.
- **Nothing else in Chrome:** it has no permission for other sites by default, and none for cookies, history or downloads. It gets access to another site only when you connect Local model or Own server.
- **Three AI hosts, each optional:** `openrouter.ai`, `api.openai.com` and `api.anthropic.com`. Chrome asks you to allow one when you connect that provider, and **Disconnect and forget** releases it.
- **One address of your choice, optional:** for **Local model** or **Own server**, the optional host permissions include `http://*/*` and `https://*/*`. Chrome asks for one site at a time, on your click, and shows the site’s name. The extension asks only for the one host you typed (all ports on it). **Disconnect and forget** removes that access.
- **A wide network policy, and why that is acceptable:** the content security policy says `connect-src https: http:`, because a policy cannot list IP ranges. It no longer limits which addresses the extension’s own code may contact. The real limit is Chrome’s per-site permission, which you grant one site at a time. The extension also checks the address itself: a key is sent only over https or to this computer, and plain http is accepted only for a private-network IP address.

The extension has no server of its own and collects no usage statistics.

### What code it runs

- **No remote code:** all code ships in the extension. Its content security policy allows scripts only from the extension itself.
- **Two bundled libraries, at fixed versions:** `tldts` 7.6.0 and `punycode` 2.3.1.
- **A build you can check:** the built files in `extension/dist/` are committed. GitHub Actions rebuilds them on every push and fails if they differ from the source.
- **No automatic updates:** you load the extension unpacked, so Chrome never updates it by itself. You update it when you replace the files.

### How it was built

The code was written with Claude Code, an AI coding assistant. Unit tests and browser tests run on every push and pull request. The extension has had no independent security review.

### Using it with company mail

Local checks send nothing outside Gmail. The AI second opinion is off until you set it up with your own key or your own server, and these facts apply to it:

- **Zero data retention covers the model hosts only.** Requests through OpenRouter are restricted to model hosts that keep no data. OpenAI direct and Anthropic direct are subject to each provider’s own API retention terms. A Local model sends the email only to an app on this computer, but a model name ending in `:cloud` or `-cloud` runs on ollama.com. An Own server sends it to the address you typed, under that server’s own rules.
- **An AI review can carry the email.** With the email included, it sends the visible subject, the sender’s name and address, and up to 20,000 characters of body text. [What the redaction removes and what it leaves](docs/ai-second-opinion.md) is on the AI page.

If your organisation keeps a list of approved AI vendors, check the route against it before you use the AI second opinion on company mail. Until then, use local checks only.

## More documentation

- **[How Phishing Check for Gmail™ checks a message](docs/how-it-works.md):** what the local checks read, the header check, how to read a result, and what is stored on your device.
- **[AI second opinion](docs/ai-second-opinion.md):** how the optional AI review works, what it sends, and how to test it.
- **[Local rule cases](docs/rules.md):** every local rule with an example and its points.
- **[Build, test and release](docs/development.md):** building, automated tests, sample messages, and the manual and live Gmail checklists.
- **[Privacy policy](docs/privacy-policy.md):** what the extension reads, stores and sends.
- **[Release checklist](docs/release-checklist.md):** the steps to publish a new version.

## License

[MIT](LICENSE). The bundled libraries keep their own licenses, listed in [extension/THIRD_PARTY_NOTICES.txt](extension/THIRD_PARTY_NOTICES.txt). The video kit in `demo/kit/` is MIT licensed by its authors.
