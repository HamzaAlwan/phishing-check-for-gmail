import type { BannerResult } from './Banner'

// The two headers videos' message, its headers as Gmail's "Show original" gives them, and what the extension really
// says about it before and after it reads those headers.
//
// Everything is fictional and on reserved .example domains, in the same world as story.ts: the bank "Larkfield"
// (larkfield.example). The sender's address is exactly the bank's own, on its real domain, so no local rule fires: no
// look-alike, no link, no request for a password. Only the headers show the message is forged: Gmail reports that SPF
// failed (the sending server, 203.0.113.47 from a documentation range, is not one larkfield.example allows), the mail
// carries no DKIM signature, and DMARC failed for larkfield.example. The phone number is in the UK's drama range.
//
// The banner texts are not written for the video: they are what the extension produced for exactly this input, at the
// default Standard sensitivity, automatic mode, no first-contact signal, with the extension's own functions run on the
// repository's src/ (reports/headers-probe/probe.mjs, kept out of git; its output final.json):
//   analyzeMessage (src/detection/analyze.js), no headers  -> "Safe", 0, no findings: nothing to act on, so
//                                                             no banner (src/session/silence.js)
//   inspectHeaders (src/detection/headers.js), fromGmail   -> binding "strong", context "gmail" (one Received line from
//                                                             mx.google.com and one Authentication-Results by it, before
//                                                             the From line), SPF fail, DKIM none, DMARC fail
//   checkImportedHeaders                                    -> header-spf 8, header-dmarc 25
//   analyzeMessage with those headers                       -> "Suspicious", 25 (Authentication 25: only the strongest
//                                                             failure counts)
//   presentResult, renderReport (compact), applyChrome     -> the details open on a warning; the summary sentence
//                                                             "Authentication did not pass: SPF Fail, DKIM None, DMARC
//                                                             Fail." is drawn but hidden while the details are open,
//                                                             because the Authentication group says the same
//   paintHeader (src/content.js), HEADER_CHECKING (src/session/check.js) -> the button and its status while the check
//                                                             runs and after it succeeds
//   markerVerdict (src/detection/list-verdict.js)           -> null: no list marker on the row
// With "Only when the result could depend on them" also on (targeted), headerTrigger returns null for the local result
// and no header check would run: the videos show the default ("Check Gmail headers automatically" on, targeted off,
// since 555468d) and the setting turned off. An automatic check is quiet (paintHeader: only Check headers is
// unavailable while it loads); a clicked check shows the spinning mark and HEADER_CHECKING.

export const HEADERS_MESSAGE = {
  subject: 'We paused a card payment',
  sender: { name: 'Larkfield Bank', address: 'security@larkfield.example' },
  /** Gmail shows the time and how long ago. */
  date: '9:41 AM (3 minutes ago)',
  /** The body exactly as the detector read it; there is no link. */
  body: 'We paused a card payment of £1,240.00 on your debit card. If this was not you, call our fraud team on 0161 496 0718.',
} as const

/** The header block Gmail's original shows for the message (the part inspectHeaders reads), as the probe fed it. */
export const HEADERS_SOURCE = `Delivered-To: sam.reed@mail.example
Received: by 2002:a05:6a10:8c4e:b0:5d1:3f2a:7e40 with SMTP id k14csp2219341pxb;
        Thu, 26 Nov 2026 01:41:07 -0800 (PST)
X-Received: by 2002:a17:906:4fd3:b0:a8d:2c11:93b5 with SMTP id s19mr4410318ejt.3.1795686067210;
        Thu, 26 Nov 2026 01:41:07 -0800 (PST)
ARC-Seal: i=1; a=rsa-sha256; t=1795686067; cv=none; d=google.com; s=arc-20240605;
        b=Qm9vT3VuZEJ5RGVzaWduVGhpc0lzQUZpY3Rpb25hbEFSQ1NlYWw=
ARC-Authentication-Results: i=1; mx.google.com;
       spf=fail (google.com: domain of security@larkfield.example does not designate 203.0.113.47 as permitted sender) smtp.mailfrom=security@larkfield.example;
       dkim=none (no signatures found);
       dmarc=fail (p=NONE sp=NONE dis=NONE) header.from=larkfield.example
Return-Path: <security@larkfield.example>
Received: from mail.relay-7.example (mail.relay-7.example. [203.0.113.47])
        by mx.google.com with ESMTP id 4fb4d7f45d1cf-5c8a1e2f9b1si2214567a12.411.2026.11.26.01.41.06
        for <sam.reed@mail.example>;
        Thu, 26 Nov 2026 01:41:07 -0800 (PST)
Received-SPF: fail (google.com: domain of security@larkfield.example does not designate 203.0.113.47 as permitted sender) client-ip=203.0.113.47;
Authentication-Results: mx.google.com;
       spf=fail (google.com: domain of security@larkfield.example does not designate 203.0.113.47 as permitted sender) smtp.mailfrom=security@larkfield.example;
       dkim=none (no signatures found);
       dmarc=fail (p=NONE sp=NONE dis=NONE) header.from=larkfield.example
From: Larkfield Bank <security@larkfield.example>
To: sam.reed@mail.example
Subject: We paused a card payment
Date: Thu, 26 Nov 2026 09:41:02 +0000
Message-ID: <20261126094102.5f3c9a1e@mail.relay-7.example>
MIME-Version: 1.0
Content-Type: text/html; charset=UTF-8`

/** The header button and its status (paintHeader in src/content.js; HEADER_CHECKING in src/session/check.js). */
export const HEADER_BUTTON = {
  /** The label before and during the check */
  check: 'Check headers',
  /** The label after a successful check (the status "Headers retrieved." is announced, never drawn twice) */
  done: 'Headers retrieved',
  /** HEADER_CHECKING, the status line under the buttons while the fetch runs */
  checking: 'Checking headers…',
} as const

/** The banner of a message with nothing to report. No message draws it since src/session/silence.js; only
 * shared/HeadersScene.tsx (the retired headers-click video) still reads it. */
export const LOCAL_RESULT: BannerResult = {
  /** displayRiskLabel(LABELS.safe) */
  label: 'No strong warning signs',
  risk: 'safe',
  score: '0 / 100',
  notes: ['Authentication was not checked.', 'No matching rules.'],
}

/** The result after the headers: a warning, its details open (applyChrome). The authentication sentence is hidden. */
export const HEADER_RESULT: BannerResult = {
  /** displayRiskLabel(LABELS.suspicious) */
  label: 'Suspicious',
  risk: 'suspicious',
  score: '25 / 100',
  notes: [],
  details: {
    /** The two strongest findings' own first lines, joined: DMARC (25) before SPF (8). */
    why: ['Gmail reported that DMARC failed.', 'Gmail reported that SPF failed.'],
    actions: [
      'Do not open links or attachments in this message.',
      'Confirm the sender through a phone number or site you already use.',
      'In Gmail, open the message menu and choose Report phishing.',
    ],
    reassurance: 'Reading this message is not the risk. Its links, attachments and replies are.',
    groups: [
      {
        id: 'authentication',
        title: 'Authentication',
        items: [
          {
            detail: 'Gmail reported that SPF failed.',
            points: '+8',
            why: 'SPF checks whether the sending server may send mail for the sender’s domain. A failure can mean a forged sender, though forwarded mail and mailing lists can also fail.',
          },
          {
            detail: 'Gmail reported that DMARC failed.',
            points: '+25',
            why: 'DMARC checks that the From address matches a domain that passed SPF or DKIM. A failure can mean a forged sender, though forwarded mail and mailing lists can also fail.',
          },
        ],
        /** renderAuthentication, inline and untitled inside the group: the source and the three results */
        auth: {
          source: 'From Gmail',
          methods: [
            { method: 'SPF', status: 'fail', text: 'Fail' },
            { method: 'DKIM', status: 'none', text: 'None' },
            { method: 'DMARC', status: 'fail', text: 'Fail' },
          ],
        },
      },
    ],
    arithmetic:
      'Suspicious from 25 · Likely phishing from 65. Applied points · Authentication 25. Category caps apply, so parts can be lower than the weights above.',
    /** renderReport adds this line when more than one of SPF, DKIM and DMARC failed */
    arithmeticNotes: ['Only the strongest authentication failure contributes to the score.'],
    /** src/session/note-row.js on a warning */
    note: 'Not phishing? Mark as false alarm',
  },
}

/** For the README, one plain sentence per video: what the reader is looking at. */
export const CAPTION_AUTO =
  'A message opened with the default settings: right after the local check, the extension reads the message’s authentication headers by itself.'
export const CAPTION_CLICK =
  'A message opened with “Check Gmail headers automatically” turned off in Settings: one click on “Check headers” reads the headers.'
