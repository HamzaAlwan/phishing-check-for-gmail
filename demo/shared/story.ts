import type { AuthResults, BannerResult } from './Banner'

// The one fictional message every video shows, and what the extension really says about it.
//
// Everything is fictional and on reserved .example domains. The sender name is an address ("security@…") on the
// bank's domain, while the message comes from a look-alike domain; the one link shows the bank's domain as its text
// and goes to another site.
//
// The texts under RESULT are not written for the video: they are what the extension produced for exactly this input
// (sender, link and visible text below), at the default Standard sensitivity, automatic mode, no headers checked,
// on commit 6d5bd0b:
//   analyzeMessage (src/detection/analyze.js)  -> label "Suspicious", score 50, findings sender-name-address (25)
//                                                 and link-domain-mismatch (25), nothing else
//   presentResult (src/ui/guidance.js)          -> the label, the actions, the reassurance, the Why line, the groups
//   linkChips (src/ui/link-evidence.js)         -> the link comparison the Links group shows
//   renderReport (src/ui/report.js)             -> the order and the arithmetic line
// Re-run that check (reports/demo-probe/probe3.mjs, kept out of git) after any rule change before re-recording.

export const MESSAGE = {
  subject: 'New sign-in to your online banking',
  sender: { name: 'security@larkfield.example', address: 'alerts@larkfield-secure.example' },
  /** Gmail shows the time and how long ago. */
  date: '9:41 AM (3 minutes ago)',
  /** The body exactly as the detector read it; the link is the only link in the message. */
  bodyBefore: 'We noticed a new sign-in to your online banking. Review it at ',
  link: { text: 'larkfield.example/verify', href: 'https://larkfield-verify.example/session' },
  bodyAfter: '.',
} as const

/** The banner before the check has a result: src/ui/report.js with no result shows the label "Not checked". */
export const NOT_CHECKED = 'Not checked'

/** The banner's buttons (src/content.js). Automatic mode hides "Check this message". */
export const BUTTONS = { headers: 'Check headers', details: 'Details', ai: 'Review with AI' } as const

export const RESULT = {
  /** displayRiskLabel(LABELS.suspicious) */
  label: 'Suspicious',
  risk: 'suspicious',
  score: '50 / 100',
  /** The summary sentence while no headers were read. */
  authNote: 'Authentication was not checked.',
  actions: [
    'Do not open links or attachments in this message.',
    'Confirm the sender through a phone number or site you already use.',
    'In Gmail, open the message menu and choose Report phishing.',
  ],
  reassurance: 'Reading this message is not the risk. Its links, attachments and replies are.',
  /** The two strongest findings' own first lines, joined. */
  why: [
    'The sender name shows the address security@larkfield.example, but the message comes from larkfield-secure.example.',
    'Link says “larkfield.example” but goes to “larkfield-verify.example”.',
  ],
  sender: {
    title: 'Sender',
    detail: 'The sender name shows the address security@larkfield.example, but the message comes from larkfield-secure.example.',
    points: '+25',
    why: 'Many mail apps show only the name, so an address typed into the name can pass for the real sender. The address after it is who sent the message.',
  },
  links: {
    title: 'Links',
    /** The link comparison: "Link text <visible> · Destination <host>" */
    visible: 'larkfield.example/verify',
    host: 'larkfield-verify.example',
    points: '+25',
    why: 'The page that opens is not the one the text promises, so a login there may reach someone else.',
  },
  arithmetic:
    'Suspicious from 25 · Likely phishing from 65. Applied points · Sender and reply address 25 · Links 25. Category caps apply, so parts can be lower than the weights above.',
  /** src/session/note-row.js on a warning */
  note: 'Not phishing? Mark as false alarm',
} as const

// With the headers read. "Check Gmail headers automatically" is on by default, so right after the local result the
// extension reads the message's original from Gmail on its own. MESSAGE_HEADERS is the header block that original would
// show for this message: the phisher sends from the look-alike domain's own server and has set up SPF, DKIM and DMARC
// for the domain they registered, so all three pass, for larkfield-secure.example. Only reserved names and
// 203.0.113.0/24. What the extension returns for it (reports/autoheaders-probe/probe.mjs banner pass, kept out of git;
// the full record in demo/scenes/banner/REHEARSAL.md):
//   inspectHeaders (src/detection/headers.js), fromGmail  -> status "strong", "From Gmail", SPF, DKIM and DMARC pass
//   checkImportedHeaders                                   -> no findings
//   analyzeMessage with those headers                      -> still "Suspicious", 50, the same two findings
//   presentResult, renderReport (compact), applyChrome    -> the summary sentence AUTH_PASSED_WARNING, hidden while the
//                                                            details are open; a titled Authentication section in the
//                                                            details after the findings; Why, What to do, the findings
//                                                            and the arithmetic unchanged
// Passing authentication does not make the message safe: the look-alike domain authenticates for itself.

/** The header block Gmail's original shows for MESSAGE (the part inspectHeaders reads), as the probe fed it. */
export const MESSAGE_HEADERS = `Delivered-To: sam.reed@mail.example
Received: by 2002:a05:6a10:8c4e:b0:5d1:3f2a:7e40 with SMTP id k14csp2219341pxb;
        Thu, 26 Nov 2026 01:41:07 -0800 (PST)
X-Received: by 2002:a17:906:4fd3:b0:a8d:2c11:93b5 with SMTP id s19mr4410318ejt.3.1795686067210;
        Thu, 26 Nov 2026 01:41:07 -0800 (PST)
ARC-Seal: i=1; a=rsa-sha256; t=1795686067; cv=none; d=google.com; s=arc-20240605;
        b=Qm9vT3VuZEJ5RGVzaWduVGhpc0lzQUZpY3Rpb25hbEFSQ1NlYWw=
ARC-Authentication-Results: i=1; mx.google.com;
       dkim=pass header.i=@larkfield-secure.example header.s=s1 header.b=Qm9vT3Vu;
       spf=pass (google.com: domain of alerts@larkfield-secure.example designates 203.0.113.88 as permitted sender) smtp.mailfrom=alerts@larkfield-secure.example;
       dmarc=pass (p=NONE sp=NONE dis=NONE) header.from=larkfield-secure.example
Return-Path: <alerts@larkfield-secure.example>
Received: from mail.larkfield-secure.example (mail.larkfield-secure.example. [203.0.113.88])
        by mx.google.com with ESMTPS id 4fb4d7f45d1cf-5c8a1e2f9b1si2214567a12.411.2026.11.26.01.41.06
        for <sam.reed@mail.example>
        (version=TLS1_3 cipher=TLS_AES_256_GCM_SHA384 bits=256/256);
        Thu, 26 Nov 2026 01:41:07 -0800 (PST)
Received-SPF: pass (google.com: domain of alerts@larkfield-secure.example designates 203.0.113.88 as permitted sender) client-ip=203.0.113.88;
Authentication-Results: mx.google.com;
       dkim=pass header.i=@larkfield-secure.example header.s=s1 header.b=Qm9vT3Vu;
       spf=pass (google.com: domain of alerts@larkfield-secure.example designates 203.0.113.88 as permitted sender) smtp.mailfrom=alerts@larkfield-secure.example;
       dmarc=pass (p=NONE sp=NONE dis=NONE) header.from=larkfield-secure.example
DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=larkfield-secure.example; s=s1;
        h=from:to:subject:date:message-id:mime-version:content-type;
        bh=RmljdGlvbmFsQm9keUhhc2hGb3JUaGVEZW1vVmlkZW8=;
        b=Qm9vT3VuZEJ5RGVzaWduVGhpc0lzQUZpY3Rpb25hbERLSU1TaWduYXR1cmU=
From: "security@larkfield.example" <alerts@larkfield-secure.example>
To: sam.reed@mail.example
Subject: New sign-in to your online banking
Date: Thu, 26 Nov 2026 09:41:02 +0000
Message-ID: <20261126094102.7a1c4e@mail.larkfield-secure.example>
MIME-Version: 1.0
Content-Type: text/html; charset=UTF-8`

/** renderAuthentication for SPF, DKIM and DMARC all passing as Gmail reported them: the source and the three results */
export const AUTH_PASSED: AuthResults = {
  source: 'From Gmail',
  methods: [
    { method: 'SPF', status: 'pass', text: 'Pass' },
    { method: 'DKIM', status: 'pass', text: 'Pass' },
    { method: 'DMARC', status: 'pass', text: 'Pass' },
  ],
}

/** authResultSentence (src/ui/guidance.js) when every check passed, on a warning */
export const AUTH_PASSED_WARNING = 'Authentication passed, but that alone does not make an email safe.'

/** RESULT as the banner draws it: the local result, before the headers are read (Banner's default) */
export const STORY_LOCAL_RESULT: BannerResult = {
  label: RESULT.label,
  risk: RESULT.risk,
  score: RESULT.score,
  notes: [RESULT.authNote],
  details: {
    actions: RESULT.actions,
    reassurance: RESULT.reassurance,
    why: RESULT.why,
    groups: [
      { id: 'sender', title: RESULT.sender.title, items: [{ detail: RESULT.sender.detail, points: RESULT.sender.points, why: RESULT.sender.why }] },
      {
        id: 'links',
        title: RESULT.links.title,
        items: [{ link: { visible: RESULT.links.visible, host: RESULT.links.host }, points: RESULT.links.points, why: RESULT.links.why }],
      },
    ],
    arithmetic: RESULT.arithmetic,
    note: RESULT.note,
  },
}

/** The result after the headers: the same verdict, score, reasons and findings; the summary sentence that only shows
 * while the details are closed; the Authentication section in the details after the findings. */
export const STORY_HEADER_RESULT: BannerResult = {
  ...STORY_LOCAL_RESULT,
  notes: [],
  authNote: AUTH_PASSED_WARNING,
  details: { ...STORY_LOCAL_RESULT.details!, auth: AUTH_PASSED },
}
