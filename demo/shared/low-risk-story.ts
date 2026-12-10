import type { BannerResult } from './Banner'
import { AUTH_PASSED } from './story'

// The low-risk video's message, and what the extension really says about it.
//
// Everything is fictional and on reserved .example domains: a short note from a named person at a small organisation,
// on its own domain, with one link whose text and destination are the same address.
//
// The banner texts are not written for the video: they are what the extension produced for exactly this input
// (sender, link and body text below), at the default Standard sensitivity, automatic mode, no headers checked, and
// no first-contact signal (a sender the device has seen before), on commit 7bc8623:
//   analyzeMessage (src/detection/analyze.js)  -> label "Safe", score 0, no findings, no coverage notes
//   displayRiskLabel (src/settings.js)          -> "Low risk in available checks"
//   renderReport (src/ui/report.js), compact    -> mode "concise": the summary line only (label, score,
//                                                  "Authentication was not checked.", "No matching rules."), no details
//   applyChrome (src/content.js)                -> the Details button hidden (concise); Check headers shown
//   note row (src/ui/note-row.js)               -> none on a concise banner
//   linkWarning (src/detection/click-risk.js)   -> no warning, so the link keeps its plain look
//   markerVerdict (src/detection/list-verdict.js) -> null: no list marker on the row
// Re-run reports/demo-probe/render-bands.mjs (kept out of git) after any rule change before re-recording.

export const LOW_RISK_MESSAGE = {
  subject: 'Agenda for Thursday',
  sender: { name: 'Elin Marsh', address: 'elin@northmere.example' },
  /** Gmail shows the time and how long ago. */
  date: '9:41 AM (3 minutes ago)',
  /** The body exactly as the detector read it, one paragraph per entry (joined with line breaks); the link, in the
   * second paragraph, is the only link in the message. */
  greeting: 'Hi Sam,',
  bodyBefore: 'The agenda for Thursday’s meeting is at ',
  link: { text: 'northmere.example/agenda', href: 'https://northmere.example/agenda' },
  bodyAfter: '. We start at 10 in the small room upstairs.',
  more: 'If you have the figures for the spring programme, bring them along and we can settle the dates.',
  signoff: ['See you then,', 'Elin'],
} as const

export const LOW_RISK_RESULT: BannerResult = {
  /** displayRiskLabel(LABELS.safe) */
  label: 'Low risk in available checks',
  risk: 'safe',
  score: '0 / 100',
  /** The summary sentence while no headers were read, then the concise banner's own note. */
  notes: ['Authentication was not checked.', 'No matching rules.'],
}

// With the headers read ("Check Gmail headers automatically" is on by default). LOW_RISK_HEADERS is the header block
// Gmail's original would show for this note: an ordinary message from the organisation's own mail server, signed for
// its domain, so SPF, DKIM and DMARC pass for northmere.example. Only reserved names and 203.0.113.0/24. What the
// extension returns for it (reports/autoheaders-probe/probe.mjs low-risk pass, kept out of git; the full record in
// demo/scenes/low-risk/REHEARSAL.md):
//   inspectHeaders, fromGmail      -> status "strong", "From Gmail", SPF, DKIM and DMARC pass
//   analyzeMessage with headers    -> still "Safe", 0, no findings: the concise banner
//   renderReport (compact)         -> the summary: label, score, "No matching rules.", then the results row, titled
//                                     Authentication (renderAuthentication inline in the summary). No sentence about
//                                     the authentication: "Authentication passed." repeats that row, which a concise
//                                     banner shows in full, so it is not drawn.

/** The header block Gmail's original shows for LOW_RISK_MESSAGE (the part inspectHeaders reads), as the probe fed it. */
export const LOW_RISK_HEADERS = `Delivered-To: sam.reed@mail.example
Received: by 2002:a05:6a10:8c4e:b0:5d1:3f2a:7e40 with SMTP id k14csp2219341pxb;
        Thu, 26 Nov 2026 01:41:07 -0800 (PST)
X-Received: by 2002:a17:906:4fd3:b0:a8d:2c11:93b5 with SMTP id s19mr4410318ejt.3.1795686067210;
        Thu, 26 Nov 2026 01:41:07 -0800 (PST)
ARC-Seal: i=1; a=rsa-sha256; t=1795686067; cv=none; d=google.com; s=arc-20240605;
        b=Qm9vT3VuZEJ5RGVzaWduVGhpc0lzQUZpY3Rpb25hbEFSQ1NlYWw=
ARC-Authentication-Results: i=1; mx.google.com;
       dkim=pass header.i=@northmere.example header.s=nm2026 header.b=Qm9vT3Vu;
       spf=pass (google.com: domain of elin@northmere.example designates 203.0.113.21 as permitted sender) smtp.mailfrom=elin@northmere.example;
       dmarc=pass (p=QUARANTINE sp=QUARANTINE dis=NONE) header.from=northmere.example
Return-Path: <elin@northmere.example>
Received: from mail.northmere.example (mail.northmere.example. [203.0.113.21])
        by mx.google.com with ESMTPS id 4fb4d7f45d1cf-5c8a1e2f9b1si2214567a12.411.2026.11.26.01.41.06
        for <sam.reed@mail.example>
        (version=TLS1_3 cipher=TLS_AES_256_GCM_SHA384 bits=256/256);
        Thu, 26 Nov 2026 01:41:07 -0800 (PST)
Received-SPF: pass (google.com: domain of elin@northmere.example designates 203.0.113.21 as permitted sender) client-ip=203.0.113.21;
Authentication-Results: mx.google.com;
       dkim=pass header.i=@northmere.example header.s=nm2026 header.b=Qm9vT3Vu;
       spf=pass (google.com: domain of elin@northmere.example designates 203.0.113.21 as permitted sender) smtp.mailfrom=elin@northmere.example;
       dmarc=pass (p=QUARANTINE sp=QUARANTINE dis=NONE) header.from=northmere.example
DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=northmere.example; s=nm2026;
        h=from:to:subject:date:message-id:mime-version:content-type;
        bh=RmljdGlvbmFsQm9keUhhc2hGb3JUaGVEZW1vVmlkZW8=;
        b=Qm9vT3VuZEJ5RGVzaWduVGhpc0lzQUZpY3Rpb25hbERLSU1TaWduYXR1cmU=
From: Elin Marsh <elin@northmere.example>
To: sam.reed@mail.example
Subject: Agenda for Thursday
Date: Thu, 26 Nov 2026 09:40:58 +0000
Message-ID: <CAH7nR2x9e4QwLk1p8Zt@mail.northmere.example>
MIME-Version: 1.0
Content-Type: text/html; charset=UTF-8`

/** The result after the headers: the same label and score, the results row in the summary */
export const LOW_RISK_HEADER_RESULT: BannerResult = {
  ...LOW_RISK_RESULT,
  notes: ['No matching rules.'],
  summaryAuth: AUTH_PASSED,
}
