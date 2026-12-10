// The inbox video's rows and what the extension's list rule really says about them.
//
// The list rule (src/detection/list-verdict.js, listVerdict and markerVerdict) marks a row only for a strong sender
// identity finding: an address on a look-alike of a brand in the detector's catalog (sender-lookalike), or a brand's
// name on a free mail address (sender-brand-mismatch). The owner verified the second case on live Gmail on
// 2026-11-26, so the video shows that one: the name says Dropbox, the address is a free gmail.com address. "Dropbox"
// and "gmail.com" appear as plain text only because the real rule needs them and the real sentence prints them; no
// logo appears anywhere.
//
// Every verdict below was produced by listVerdict and markerVerdict on exactly these senders, with the owner's
// address alex@larkfield.example, on commit 18e7a53 (reports/inbox-probe/rows2.mjs, kept out of git):
//   Dropbox <sender.test@gmail.com>                   -> sender-brand-mismatch, the label and tip sentence below
//   Priya Shah <priya.shah@harrowgate.example>        -> no marker
//   Larkfield Bank <statements@larkfield.example>     -> no marker
//   Tom Okafor <tom@okafor.example>                   -> no marker
//   Mira Lindqvist <mira@lindqvist.example>           -> no marker
// The list shows only names; the addresses are what the row carries in its `email` attribute
// (src/providers/gmail-list.js, readRowSenders). Re-run the probe after any rule change before re-recording.

/** What the extension puts on the marked row (src/ui/list-markers.js, paint): the marker's aria-label, and the
 * sentence it carries as aria-description, which its own tip (src/ui/list-tip.js, show) prints as the tip's text. */
export const LIST_MARKER = {
  code: 'sender-brand-mismatch',
  label: 'Suspicious sender: the name says Dropbox, but the address is a free email address',
  tooltip:
    'Sender check only: the name says Dropbox, but the address is a free gmail.com address. Open the message to see the full check.',
} as const

type WordRow = { id: string; unread?: boolean; from: string; address: string; subject: string; date: string; snippet: number }
type BarRow = { id: string; unread?: boolean; bars: [number, number, number, number] }

/** The list, top to bottom. The first row is the new message that arrives during the video. */
export const LIST_ROWS: readonly (WordRow | BarRow)[] = [
  { id: 'new', unread: true, from: 'Dropbox', address: 'sender.test@gmail.com', subject: 'A file was shared', date: '9:41 AM', snippet: 20 },
  { id: 'priya', unread: true, from: 'Priya Shah', address: 'priya.shah@harrowgate.example', subject: 'Notes from Thursday’s call', date: '9:12 AM', snippet: 36 },
  { id: 'bank', from: 'Larkfield Bank', address: 'statements@larkfield.example', subject: 'Your November statement', date: '8:05 AM', snippet: 44 },
  { id: 'f1', unread: true, bars: [96, 120, 84, 44] },
  { id: 'tom', from: 'Tom Okafor', address: 'tom@okafor.example', subject: 'Viewing moved to Saturday', date: 'Nov 25', snippet: 28 },
  { id: 'mira', from: 'Mira Lindqvist', address: 'mira@lindqvist.example', subject: 'Book club: the December pick', date: 'Nov 24', snippet: 28 },
  { id: 'f2', bars: [110, 104, 96, 40] },
  { id: 'f3', bars: [84, 128, 72, 46] },
  { id: 'f4', bars: [120, 112, 90, 40] },
  { id: 'f5', bars: [92, 124, 80, 44] },
  { id: 'f6', bars: [104, 110, 94, 40] },
  { id: 'f7', bars: [88, 130, 76, 46] },
]
