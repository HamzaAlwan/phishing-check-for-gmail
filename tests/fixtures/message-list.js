// A Gmail message list built from public sources, not saved from live Gmail. The row markup follows
// InboxSDK's thread-row parser test (src/injected-js/gmail/thread-identifier/thread-row-parser.test.ts): a `tr.zA`
// row with the checkbox, star and importance cells, the sender cell `td.yX` holding `div.yW` with one span per sender
// carrying `email` and `name`, the subject cell `td.a4W` with `.y6` (subject and `.y2` snippet), and the date `td.xW`.
// Unread rows carry `zE` (GMail Hilite), read rows `yO`, selected rows `x7` (InboxSDK row list view). The colours are
// approximations chosen for the contrast test, not Gmail's measured values.

export const OWN_ADDRESS = "owner@company.example";
export const TRUSTED = "order@amazon-orders.example";

const me = { name: "me", address: OWN_ADDRESS };
// Each template: the senders the row shows, and the finding it must be marked for (null: no marker).
export const TEMPLATES = [
  {
    senders: [{ name: "Netflix", address: "info@mailer.netflix.com" }],
    mark: null,
    why: "brand newsletter on its own domain",
  },
  {
    senders: [{ name: "PayPal", address: "service@paypal-account-review.com" }],
    mark: "sender-lookalike",
    why: "look-alike domain",
  },
  {
    senders: [{ name: "Local Bakery", address: "news@mail.localbakery.example" }],
    mark: null,
    why: "newsletter through a mailing service",
  },
  {
    senders: [{ name: "Jane Doe via dev-announce", address: "dev-announce@googlegroups.com" }],
    mark: null,
    why: "mailing list",
  },
  { senders: [{ name: "Acme Support", address: "support@acme.zendesk.com" }], mark: null, why: "help-desk tool" },
  {
    senders: [me, { name: "Petra Novak", address: "petra.novak@company.example" }],
    count: 3,
    mark: null,
    why: "colleague and the user",
  },
  { senders: [{ name: "PayPal", address: "service@paypal.com" }], mark: null, why: "brand's genuine domain" },
  {
    senders: [{ name: "Amazon.de", address: "bestellbestaetigung@amazon.de" }],
    mark: null,
    why: "regional brand domain",
  },
  {
    senders: [{ name: "Apple Valley Farm Market", address: "news@applevalleyfarm.com" }],
    mark: null,
    why: "name merely contains a brand word",
  },
  {
    senders: [{ name: "PayPal Service", address: "paypal.help.desk@gmail.com" }],
    mark: "sender-brand-mismatch",
    why: "brand name on free mail",
  },
  { senders: [], draft: true, mark: null, why: "draft without an address" },
  {
    senders: [{ name: "Amazon", address: TRUSTED }],
    mark: null,
    why: "trusted sender (would be a look-alike otherwise)",
  },
  {
    senders: [me, { name: "PayPal", address: "service@paypal-account-review.com" }],
    count: 2,
    mark: "sender-lookalike",
    why: "conversation with a look-alike sender",
  },
  { senders: [{ name: "Petra Novak", address: "petra.novak@company.example" }], mark: null, why: "colleague" },
  {
    senders: [{ name: "Billing", address: "alerts@we11sfargo.com" }],
    mark: "sender-lookalike",
    why: "look-alike domain, no brand in the name",
  },
  {
    senders: [{ name: "", address: "no-reply@spotify.com", text: "Spotify" }],
    mark: null,
    why: "sender with no name attribute",
  },
  { senders: [me], mark: null, why: "the user's own address" },
];

const escape = (text) =>
  String(text).replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;").replace(/"/gu, "&quot;");

export function rowHtml(index, template, { unread = index % 3 === 0 } = {}) {
  const spanClass = unread ? "zF" : "yP";
  const people = template.draft
    ? '<font color="#DD4B39" class="boq">Draft</font>'
    : template.senders
        .map(
          ({ name, address, text }) =>
            `<span class="${spanClass}" email="${escape(address)}"${name ? ` name="${escape(name)}"` : ""}>${escape(text ?? name)}</span>`,
        )
        .join(", ") + (template.count ? ` <span class="bx0">${template.count}</span>` : "");
  const subject = `Message ${index + 1}`;
  return (
    `<tr class="zA ${unread ? "zE" : "yO"}" id=":r${index}" role="row" tabindex="-1" aria-labelledby=":l${index}">` +
    '<td class="PF xY"></td>' +
    `<td class="oZ-x3 xY aid"><div class="oZ-jc T-Jo J-J5-Ji" role="checkbox" aria-checked="false" tabindex="-1"></div></td>` +
    '<td class="apU xY"><span class="aXw T-KT" title="Not starred" aria-label="Not starred"></span></td>' +
    '<td class="WA xY"><div class="pG" aria-label="Not important" role="img"></div></td>' +
    `<td class="yX xY"><div id=":l${index}" class="afn">${escape(subject)}</div><div class="yW">${people}</div></td>` +
    `<td class="xY a4W"><div class="xS" role="link"><div class="xT"><div class="y6"><span data-thread-id="#thread-f:${1000 + index}">${escape(subject)}</span><span class="y2"> - A short preview of the message text that Gmail shows after the subject.</span></div></div></div></td>` +
    '<td class="yf xY">&nbsp;</td>' +
    `<td class="xW xY"><span title="Mon, Nov 24, 2026, 9:${String(index % 60).padStart(2, "0")} AM">9:${String(index % 60).padStart(2, "0")} AM</span></td>` +
    "</tr>"
  );
}

// The rows a page of `count` rows shows, cycling through the templates.
export function listRows(count) {
  return Array.from({ length: count }, (_, index) => ({ index, ...TEMPLATES[index % TEMPLATES.length] }));
}

const STYLE = `
  html, body { margin: 0; height: 100%; font: 14px Arial, sans-serif; }
  body { background: light-dark(#f6f8fc, #111111); color: light-dark(#202124, #e3e3e3); color-scheme: light dark; }
  body[data-theme="light"] { color-scheme: light; }
  body[data-theme="dark"] { color-scheme: dark; }
  .scroller { height: 100vh; overflow-y: auto; }
  table.F { table-layout: fixed; width: 100%; border-collapse: collapse; }
  tr.zA { height: 40px; cursor: pointer; }
  tr.zA.yO { background: light-dark(#f2f6fc, #1b1b1b); }
  tr.zA.zE { background: light-dark(#ffffff, #262626); font-weight: 700; }
  tr.zA:hover { box-shadow: inset 1px 0 0 #dadce0, inset -1px 0 0 #dadce0, 0 1px 2px 0 rgba(60,64,67,.3); position: relative; z-index: 2; }
  tr.zA.x7 { background: light-dark(#c2dbff, #394457); }
  td { padding: 0 6px; white-space: nowrap; overflow: hidden; vertical-align: middle; }
  td.PF { width: 0; padding: 0; } td.oZ-x3 { width: 28px; } td.apU, td.WA { width: 24px; }
  td.yX { width: 168px; } td.yf { width: 20px; } td.xW { width: 72px; text-align: end; }
  .afn { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .yW { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .y6 { overflow: hidden; text-overflow: ellipsis; } .y2 { color: light-dark(#5f6368, #9aa0a6); font-weight: 400; }
  .boq { color: #d93025; }
`;

// The page: Gmail's main area with a scrolling list table. The account is in the title, as Gmail writes it.
export function messageListPage({ count = 50, theme = "light" } = {}) {
  const rows = listRows(count)
    .map((row) => rowHtml(row.index, row))
    .join("");
  return (
    `<!doctype html><html><head><meta charset="utf-8"><title>Inbox (12) - ${OWN_ADDRESS} - Gmail</title>` +
    `<style>${STYLE}</style></head><body data-theme="${theme}"><div role="main"><div class="scroller">` +
    `<table class="F cf zt"><tbody>${rows}</tbody></table></div></div></body></html>`
  );
}

// A row with the structure of a live Gmail list row today (seen on the owner's page on 2026-11-26; ids, tracking
// attributes and the address replaced): the sender twice in its cell, once in the screen-reader text `div.afn` and
// once in the visible line `div.yW`, each inside `span.bA4`; Gmail's own tooltips in `data-tooltip`, the date's in
// a native `title`; the hover toolbar in `td.bq4`.
export function liveRowHtml({
  name = "Dropbox",
  address = "sender.test@gmail.com",
  subject = "GPC smoke marker",
} = {}) {
  const sender = `<span class="bA4"><span translate="no" class="zF" email="${escape(address)}" name="${escape(name)}" data-hovercard-id="${escape(address)}">${escape(name)}</span></span>`;
  return (
    '<tr class="zA zE" role="row" tabindex="-1" draggable="false">' +
    '<td class="PF xY"></td>' +
    '<td class="oZ-x3 xY aid" data-tooltip="Select"><div class="oZ-jc T-Jo J-J5-Ji" role="checkbox" aria-checked="false" tabindex="-1"><div class="T-Jo-auh"></div></div></td>' +
    '<td class="apU xY"><span class="aXw T-KT" aria-label="Not starred" role="button" data-tooltip="Not starred"><img class="T-KT-JX" src="images/cleardot.gif" alt="Not starred"></span></td>' +
    '<td class="WA xY"><div class="pG" data-tooltip-contained="true" data-tooltip-align="b,l" data-tooltip-delay="1500" aria-label="Not important" role="switch" aria-checked="false"><div class="T-ays-a45"><span class="aol">Click to teach Gmail this conversation is important.</span></div><div class="pH-A7 a9q"></div></div></td>' +
    '<td class="yX xY ulKHrd" role="gridcell" tabindex="-1">' +
    `<div class="afn">unread, ${sender}, <span class="bqe">${escape(subject)}</span>, <span class="bq3">6:06 PM</span>, Hello, how are you?.</div>` +
    `<div class="yW">${sender}</div>` +
    "</td>" +
    `<td tabindex="-1" class="xY a4W" role="gridcell"><div class="xS" role="link"><div class="xT"><div class="y6"><span class="bog"><span class="bqe">${escape(subject)}</span></span></div><span class="y2"><span class="Zt">&nbsp;-&nbsp;</span>Hello, how are you?</span></div></div></td>` +
    '<td class="byZ xY" role="gridcell" tabindex="-1"></td>' +
    '<td class="yf xY">&nbsp;</td>' +
    '<td class="xW xY" role="gridcell" tabindex="-1"><span title="Thu, Nov 26, 2026, 6:06 PM" aria-label="Thu, Nov 26, 2026, 6:06 PM"><span class="bq3">6:06 PM</span></span></td>' +
    '<td class="bq4 xY"><ul class="bqY" role="toolbar"><li class="bqX brq" data-tooltip="Archive"></li><li class="bqX bru" data-tooltip="Delete"></li><li class="bqX brr" data-tooltip="Mark as read"></li><li class="bqX brv" data-tooltip="Snooze"></li></ul></td>' +
    '<td class="xY"></td>' +
    "</tr>"
  );
}

// A list page of live-structure rows, one per entry of `rows` (liveRowHtml's options), styled as messageListPage.
// `style` adds rules after the fixture's own, for example another layout of the sender cell (live Gmail's CSS for it
// is not known).
export function liveListPage(rows, { theme = "light", style = "" } = {}) {
  return (
    `<!doctype html><html><head><meta charset="utf-8"><title>Inbox (12) - ${OWN_ADDRESS} - Gmail</title>` +
    `<style>${STYLE}${style}</style></head><body data-theme="${theme}"><div role="main"><div class="scroller">` +
    `<table class="F cf zt"><tbody>${rows.map((row) => liveRowHtml(row)).join("")}</tbody></table></div></div></body></html>`
  );
}
