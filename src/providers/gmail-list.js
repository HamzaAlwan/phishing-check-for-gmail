// Reading Gmail's message list. Not checked on live Gmail; built from what three open-source projects
// that read Gmail's page show (gmail.js `api.dom.visible_messages`, InboxSDK `GmailThreadRowView.getContacts` and its
// thread-row parser, GMail Hilite): each conversation is a `tr.zA` row in the main area, and each sender in it is an
// element carrying the address in `email` and the display name in `name`. A list it cannot read gives no rows and no
// senders, which shows no markers; it never counts as a broken page.
export const LIST_ROW = '[role="main"] tr.zA';
const SENDER = "[email]";
const OWN = ".gpc-list-marker";
const MAX_SENDERS = 12;

// For "Copy diagnostics": counts only.
export const LIST_SELECTORS = { LIST_ROW, LIST_SENDER: LIST_ROW + " " + SENDER };

export function listRows(document) {
  return document.querySelectorAll(LIST_ROW);
}

// The row's senders, unique by address, in the order shown. A conversation can show several.
export function readRowSenders(row) {
  const senders = [];
  const seen = new Set();
  for (const node of row.querySelectorAll(SENDER)) {
    if (node.closest(OWN)) continue;
    const address = (node.getAttribute("email") ?? "").trim().slice(0, 320);
    const key = address.toLowerCase();
    if (!address || seen.has(key)) continue;
    seen.add(key);
    senders.push({ name: (node.getAttribute("name") || node.textContent || "").trim().slice(0, 200), address });
    if (senders.length >= MAX_SENDERS) break;
  }
  return senders;
}

// One string that changes whenever the shown senders change; a recycled row is detected by comparing it.
export function sendersKey(senders) {
  return senders.map(({ name, address }) => name + "\u0000" + address).join("\u0001");
}

// The table cell that holds the senders, where the marker goes; null when the row shows no sender.
export function senderCell(row) {
  for (const node of row.querySelectorAll(SENDER)) {
    if (node.closest(OWN)) continue;
    const cell = node.closest("td");
    if (cell && row.contains(cell)) return cell;
  }
  return null;
}

// The cell's visible sender line, where the marker goes first, before the names: the cell's child that holds the last sender
// outside the screen-reader copy (`.afn`, which repeats the sender for assistive technology). On live Gmail
// (2026-11-26) that is `div.yW`. Null when the senders are not wrapped in such a child; the marker then goes at the
// end of the cell.
const SCREEN_READER_COPY = ".afn";
export function senderLine(cell) {
  const visible = [...cell.querySelectorAll(SENDER)].filter(
    (node) => !node.closest(OWN) && !node.closest(SCREEN_READER_COPY),
  );
  let line = visible.at(-1);
  while (line && line.parentElement !== cell) line = line.parentElement;
  return line && line !== visible.at(-1) ? line : null;
}
