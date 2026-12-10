import type { BannerResult } from './Banner'
import { AUTH_PASSED, AUTH_PASSED_WARNING } from './story'

// The likely-phishing video's message, and what the extension really says about it.
//
// Everything is fictional and on reserved .example domains, in the same world as story.ts: the bank "Larkfield"
// (larkfield.example) and its look-alikes. No real company is needed: the rules that fire are the ones that work
// without a brand. The sender name is an address on the bank's domain while the mail comes from a look-alike; the one
// link shows the bank's sign-in address as its text and goes to another site; the body asks for the password under a
// threat and a deadline.
//
// The banner texts are not written for the video: they are what the extension produced for exactly this input
// (sender, link and body text below), at the default Standard sensitivity, automatic mode, no headers checked, and
// no first-contact signal (as the first result shows it: src/content.js scores before the history lookup returns),
// on commit 7bc8623:
//   analyzeMessage (src/detection/analyze.js)  -> label "Likely phishing", score 100 (from 118, capped), findings
//                                                 sender-name-address 25, link-domain-mismatch 25, content-urgency 8,
//                                                 content-sensitive-request 20, combo-credential-signin 40
//   presentResult (src/ui/guidance.js)          -> the actions, the reassurance, the Why line, the groups, and the
//                                                 weaker-sign line (five findings, so the one under 10 points folds)
//   linkChips (src/ui/link-evidence.js)         -> the link comparison the Links group shows
//   renderReport (src/ui/report.js), compact    -> the order, the weak line and the arithmetic line
//   note row (src/session/note-row.js)          -> "Not phishing? Mark as false alarm" on a warning
//   linkWarning (src/detection/click-risk.js)   -> a mismatch warning, so the link gets the flagged underline
//   markerVerdict (src/detection/list-verdict.js) -> null: no list marker on the row
// Re-run reports/demo-probe/render-bands.mjs (kept out of git) after any rule change before re-recording.

export const LIKELY_MESSAGE = {
  subject: 'Your online banking access will be suspended',
  sender: { name: 'accounts@larkfield.example', address: 'no-reply@larkfield-secure.example' },
  /** Gmail shows the time and how long ago. */
  date: '9:41 AM (3 minutes ago)',
  /** The body exactly as the detector read it; the link is the only link in the message. */
  bodyBefore: 'Your online banking access will be suspended within 24 hours. Please confirm your password at ',
  link: { text: 'larkfield.example/sign-in', href: 'https://larkfield-verify.example/sign-in' },
  bodyAfter: ' to keep your account.',
} as const

export const LIKELY_RESULT: BannerResult = {
  /** displayRiskLabel(LABELS.likely) */
  label: 'Likely phishing',
  risk: 'likely-phishing',
  score: '100 / 100',
  /** The summary sentence while no headers were read. */
  notes: ['Authentication was not checked.'],
  details: {
    actions: [
      'To sign in, type the site’s address yourself or use a bookmark. Don’t use the link in this message.',
      'Do not open links or attachments in this message.',
      'Confirm the sender through a phone number or site you already use.',
      'In Gmail, open the message menu and choose Report phishing.',
    ],
    reassurance: 'Reading this message is not the risk. Its links, attachments and replies are.',
    /** The two strongest findings' own first lines, joined. */
    why: [
      'The message asks for a password or code and has a sign-in link to a site the sender doesn’t own, under time pressure.',
      'The sender name shows the address accounts@larkfield.example, but the message comes from larkfield-secure.example.',
    ],
    groups: [
      {
        id: 'sender',
        title: 'Sender',
        items: [
          {
            detail:
              'The sender name shows the address accounts@larkfield.example, but the message comes from larkfield-secure.example.',
            points: '+25',
            why: 'Many mail apps show only the name, so an address typed into the name can pass for the real sender. The address after it is who sent the message.',
          },
        ],
      },
      {
        id: 'links',
        title: 'Links',
        items: [
          {
            link: { visible: 'larkfield.example/sign-in', host: 'larkfield-verify.example' },
            points: '+25',
            why: 'The page that opens is not the one the text promises, so a login there may reach someone else.',
          },
        ],
      },
      {
        id: 'wording',
        title: 'Wording',
        items: [
          {
            detail: 'The message asks for credentials or a verification code.',
            points: '+20',
            why: 'Organizations you deal with rarely ask for passwords, codes or payment details by email.',
          },
        ],
      },
      {
        id: 'combination',
        title: 'Combined signals',
        items: [
          {
            detail:
              'The message asks for a password or code and has a sign-in link to a site the sender doesn’t own, under time pressure.',
            points: '+40',
            why: 'Asking for a password next to a sign-in link to someone else’s site is the classic credential-theft pattern.',
          },
        ],
      },
    ],
    /** "<count> weaker sign: <names> " and the points, as renderReport writes the folded findings */
    weak: { text: '1 weaker sign: urgent wording', points: '+8' },
    arithmetic:
      'Suspicious from 25 · Likely phishing from 65. Applied points · Sender and reply address 25 · Links 25 · Wording 28 · Combined signals 40 · Total capped at 100. Category caps apply, so parts can be lower than the weights above.',
    /** src/session/note-row.js on a warning */
    note: 'Not phishing? Mark as false alarm',
  },
}

// With the headers read ("Check Gmail headers automatically" is on by default). LIKELY_HEADERS is the header block
// Gmail's original would show for this message: the look-alike domain's own server, with SPF, DKIM and DMARC set up for
// larkfield-secure.example, so all three pass. Only reserved names and 203.0.113.0/24. What the extension returns for
// it (reports/autoheaders-probe/probe.mjs likely pass, kept out of git; the full record in
// demo/scenes/likely-phishing/REHEARSAL.md): still "Likely phishing", 100, the same five findings; the summary sentence
// AUTH_PASSED_WARNING, hidden while the details are open; the titled Authentication section after the weak line.

/** The header block Gmail's original shows for LIKELY_MESSAGE (the part inspectHeaders reads), as the probe fed it. */
export const LIKELY_HEADERS = `Delivered-To: sam.reed@mail.example
Received: by 2002:a05:6a10:8c4e:b0:5d1:3f2a:7e40 with SMTP id k14csp2219341pxb;
        Thu, 26 Nov 2026 01:41:07 -0800 (PST)
X-Received: by 2002:a17:906:4fd3:b0:a8d:2c11:93b5 with SMTP id s19mr4410318ejt.3.1795686067210;
        Thu, 26 Nov 2026 01:41:07 -0800 (PST)
ARC-Seal: i=1; a=rsa-sha256; t=1795686067; cv=none; d=google.com; s=arc-20240605;
        b=Qm9vT3VuZEJ5RGVzaWduVGhpc0lzQUZpY3Rpb25hbEFSQ1NlYWw=
ARC-Authentication-Results: i=1; mx.google.com;
       dkim=pass header.i=@larkfield-secure.example header.s=s1 header.b=Qm9vT3Vu;
       spf=pass (google.com: domain of no-reply@larkfield-secure.example designates 203.0.113.88 as permitted sender) smtp.mailfrom=no-reply@larkfield-secure.example;
       dmarc=pass (p=NONE sp=NONE dis=NONE) header.from=larkfield-secure.example
Return-Path: <no-reply@larkfield-secure.example>
Received: from mail.larkfield-secure.example (mail.larkfield-secure.example. [203.0.113.88])
        by mx.google.com with ESMTPS id 4fb4d7f45d1cf-5c8a1e2f9b1si2214567a12.411.2026.11.26.01.41.06
        for <sam.reed@mail.example>
        (version=TLS1_3 cipher=TLS_AES_256_GCM_SHA384 bits=256/256);
        Thu, 26 Nov 2026 01:41:07 -0800 (PST)
Received-SPF: pass (google.com: domain of no-reply@larkfield-secure.example designates 203.0.113.88 as permitted sender) client-ip=203.0.113.88;
Authentication-Results: mx.google.com;
       dkim=pass header.i=@larkfield-secure.example header.s=s1 header.b=Qm9vT3Vu;
       spf=pass (google.com: domain of no-reply@larkfield-secure.example designates 203.0.113.88 as permitted sender) smtp.mailfrom=no-reply@larkfield-secure.example;
       dmarc=pass (p=NONE sp=NONE dis=NONE) header.from=larkfield-secure.example
DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=larkfield-secure.example; s=s1;
        h=from:to:subject:date:message-id:mime-version:content-type;
        bh=RmljdGlvbmFsQm9keUhhc2hGb3JUaGVEZW1vVmlkZW8=;
        b=Qm9vT3VuZEJ5RGVzaWduVGhpc0lzQUZpY3Rpb25hbERLSU1TaWduYXR1cmU=
From: "accounts@larkfield.example" <no-reply@larkfield-secure.example>
To: sam.reed@mail.example
Subject: Your online banking access will be suspended
Date: Thu, 26 Nov 2026 09:41:05 +0000
Message-ID: <20261126094105.3e9b21@mail.larkfield-secure.example>
MIME-Version: 1.0
Content-Type: text/html; charset=UTF-8`

/** The result after the headers: the same verdict and details, plus the Authentication section */
export const LIKELY_HEADER_RESULT: BannerResult = {
  ...LIKELY_RESULT,
  notes: [],
  authNote: AUTH_PASSED_WARNING,
  details: { ...LIKELY_RESULT.details!, auth: AUTH_PASSED },
}
