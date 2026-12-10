// Markers in Gmail's message list. Built for the list structure that gmail.js, InboxSDK and GMail Hilite describe (see
// src/providers/gmail-list.js); the owner saw a marker drawn on live Gmail on 2026-11-26, for a sender-brand-mismatch
// row, and the row's live structure (tests/fixtures/message-list.js liveRowHtml) placed it beside the subject, so it
// now sits first in the visible sender line, before the sender's name (`place`). Only rows in or near the viewport are
// read, the work runs in idle-time batches off the scroll path, verdicts are cached per sender name and address, and a
// row whose senders change loses its marker before the next paint. Nothing is stored or sent.
import { listVerdict, markerVerdict } from "../detection/list-verdict.js";
import { LIST_ROW, readRowSenders, senderCell, senderLine, sendersKey } from "../providers/gmail-list.js";
import { parseOwnAddress } from "../providers/gmail.js";
import { detectTheme } from "../providers/gmail-theme.js";
import { icon } from "./icons.js";
import { createListTip } from "./list-tip.js";

const MARKER = "gpc-list-marker";
const NEAR = "400px 0px";
const CACHE_LIMIT = 5000;
const SLICE_MS = 8;

export function createListMarkers(document, { own = () => {} } = {}) {
  const view = document.defaultView;
  const idle =
    view.requestIdleCallback?.bind(view) ??
    ((callback) => view.setTimeout(() => callback({ timeRemaining: () => SLICE_MS }), 16));
  const cancelIdle = view.cancelIdleCallback?.bind(view) ?? view.clearTimeout.bind(view);
  // Two small state machines.
  //
  // The module: off (`enabled` false, no observers), on and idle (`task` undefined), or on with a batch scheduled
  // (`task` set). `start` and `stop` move between off and on; `schedule` and `run` move between idle and scheduled.
  // `enabled` is true exactly while the two observers exist.
  //
  // A row (`rows.get(row)`, `{ key, marker }`):
  // | State                 | Held as                  | Comes from                                 |
  // | --------------------- | ------------------------ | ------------------------------------------ |
  // | unseen                | no entry                 | start, `stop` (which replaces `rows`)      |
  // | watched, not yet read | `key` null, no marker    | `watch`                                    |
  // | read, unmarked        | `key` set, no marker     | `check` with no verdict                    |
  // | marked                | `key` set, `marker` set  | `check` with a verdict                     |
  // | stale, still marked   | `key` null, `marker` set | `recheckAll`; the next `check` repaints it |
  // `key === null` means "read this row again"; `check` returns early only when the key and the marker's cell match.
  // The marker's own tip (list-tip.js), in place of a native title.
  const tips = createListTip(document, { own });
  const verdicts = new Map();
  // The sender sets (sendersKey) that were given a marker. A row Gmail draws again for one of them is marked in the
  // same turn, before the next paint; other rows wait for the idle batch as usual.
  const markedKeys = new Set();
  const pending = new Set();
  let rows = new WeakMap();
  let enabled = false;
  let allowlistKey = "[]";
  let options = { allowlist: [], ownAddress: undefined };
  let theme = null;
  let task;
  let mutations;
  let intersections;

  const verdictOf = (sender) => {
    const key = sender.name + "\u0000" + sender.address;
    if (verdicts.has(key)) return verdicts.get(key);
    if (verdicts.size >= CACHE_LIMIT) {
      verdicts.clear();
      markedKeys.clear();
    }
    // A sender whose check throws gets no marker; an exception here would end the batch in `run` and leave the rows
    // after it unread until the next scroll or change.
    const verdict = markerVerdict(sender, options);
    verdicts.set(key, verdict);
    return verdict;
  };

  function unmark(state) {
    if (state.marker) tips.remove(state.marker);
    state.marker?.remove();
    state.marker = null;
    state.key = null;
  }

  function setTheme(marker) {
    if (theme) {
      if (marker.dataset.gpcTheme !== theme) marker.dataset.gpcTheme = theme;
    } else if (marker.dataset.gpcTheme) delete marker.dataset.gpcTheme;
  }

  function paint(marker, verdict) {
    if (marker.getAttribute("aria-label") !== verdict.label) marker.setAttribute("aria-label", verdict.label);
    // The long sentence: for assistive technology here, and for the eye in the tip. No native title, so two tooltips
    // never show at once.
    if (marker.getAttribute("aria-description") !== verdict.tooltip) {
      marker.setAttribute("aria-description", verdict.tooltip);
      tips.refresh(marker);
    }
    if (marker.dataset.code !== verdict.code) marker.dataset.code = verdict.code;
    setTheme(marker);
  }

  // Puts the marker first in the cell's visible sender line, before the first name (gmail.css: inline, 6px before
  // it, centred on the text, whether the line is a block or a flex container), or at the end of the cell when the
  // senders have no line of their own. At the start, Gmail's ellipsis cuts a long name at its end, never the marker.
  // Moving only the marker is a mutation the observers skip, so this never loops; Gmail replacing the line's children
  // takes the marker with them, and the next check draws it again.
  function place(marker, cell, line) {
    if (line) {
      if (marker.dataset.place !== "line") marker.dataset.place = "line";
      if (line.firstChild !== marker) line.prepend(marker);
    } else {
      if (marker.dataset.place) delete marker.dataset.place;
      if (marker.parentElement !== cell) cell.append(marker);
    }
  }

  const placed = (marker, cell, line) =>
    line
      ? line.firstChild === marker && marker.dataset.place === "line"
      : marker.parentElement === cell && !marker.dataset.place;

  // Reads one row and brings its marker in line with the senders it shows now.
  function check(row) {
    if (!row.isConnected) return;
    const state = rows.get(row) ?? { key: null, marker: null };
    rows.set(row, state);
    const senders = readRowSenders(row);
    const key = sendersKey(senders);
    const cell = senders.length ? senderCell(row) : null;
    const line = cell && senderLine(cell);
    if (state.key === key && (!state.marker || placed(state.marker, cell, line))) return;
    const verdict = cell ? listVerdict(senders, options, verdictOf) : null;
    if (!verdict) {
      unmark(state);
      state.key = key;
      return;
    }
    state.key = key;
    markedKeys.add(key);
    if (state.marker?.isConnected && cell.contains(state.marker)) {
      paint(state.marker, verdict);
      place(state.marker, cell, line);
      return;
    }
    if (state.marker) tips.remove(state.marker);
    state.marker?.remove();
    const marker = document.createElement("span");
    marker.className = MARKER;
    marker.setAttribute("role", "img");
    marker.append(icon(document, "suspicious", "gpc-icon gpc-list-icon"));
    paint(marker, verdict);
    own(marker);
    state.marker = marker;
    place(marker, cell, line);
    tips.add(marker);
  }

  // Every row is read again the next time it is near the viewport (re-observing delivers a fresh entry).
  function recheckAll() {
    verdicts.clear();
    markedKeys.clear();
    for (const row of document.querySelectorAll(LIST_ROW)) {
      const state = rows.get(row);
      if (state) state.key = null;
      intersections.unobserve(row);
      intersections.observe(row);
    }
  }

  function refreshContext(sample) {
    const ownAddress = parseOwnAddress(document.title) ?? undefined;
    if (ownAddress !== options.ownAddress) {
      options = { ...options, ownAddress };
      recheckAll();
    }
    const next = sample?.isConnected ? detectTheme(sample) : theme;
    if (next !== theme) {
      theme = next;
      for (const marker of document.querySelectorAll("." + MARKER)) setTheme(marker);
    }
  }

  function run(deadline) {
    task = undefined;
    if (!enabled) return;
    refreshContext(pending.values().next().value);
    const start = view.performance.now();
    for (const row of pending) {
      pending.delete(row);
      check(row);
      if (deadline.timeRemaining() < 1 || view.performance.now() - start > SLICE_MS) break;
    }
    if (pending.size) schedule();
  }

  function schedule() {
    if (task === undefined && enabled) task = idle(run, { timeout: 200 });
  }

  function watch(row) {
    if (!rows.has(row)) rows.set(row, { key: null, marker: null });
    intersections.observe(row);
  }

  function rowsIn(node) {
    if (node.nodeType !== 1 || node.classList.contains(MARKER)) return [];
    if (node.matches(LIST_ROW)) return [node];
    return node.firstElementChild ? node.querySelectorAll(LIST_ROW) : [];
  }

  function onMutations(records) {
    const touched = new Set();
    for (const record of records) {
      // Gmail keeps the list and the open conversation as two panes and moves role="main" to the one in view. A tab
      // loaded on a conversation builds the list while its pane is not the main area, so those rows match no list
      // selector when they are added; they are watched when their pane takes the role.
      if (record.type === "attributes" && record.attributeName === "role") {
        if (record.target.getAttribute("role") === "main")
          for (const row of record.target.querySelectorAll(LIST_ROW)) watch(row);
        continue;
      }
      if (record.type === "childList") {
        const nodes = [...record.addedNodes, ...record.removedNodes];
        if (nodes.length && nodes.every((node) => node.nodeType === 1 && node.classList.contains(MARKER))) continue;
        for (const node of record.addedNodes) {
          for (const row of rowsIn(node)) {
            watch(row);
            // Gmail replaced a marked row with a new one for the same senders: mark it now, so it does not blink.
            if (markedKeys.size && markedKeys.has(sendersKey(readRowSenders(row)))) check(row);
          }
        }
        for (const node of record.removedNodes) {
          for (const row of rowsIn(node)) {
            intersections.unobserve(row);
            pending.delete(row);
          }
        }
      }
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      const row = target?.closest?.("tr");
      if (row && rows.has(row)) touched.add(row);
    }
    // Gmail can re-render a row's contents in place. A marked row whose senders changed loses its marker here, before
    // the next paint; the senders it shows now are read in the next idle batch.
    for (const row of touched) {
      const state = rows.get(row);
      const sameSenders = state.key === sendersKey(readRowSenders(row));
      // Gmail redrew the line and took the marker with it, for the same senders: draw it again in this turn, before
      // the next paint. The verdict is cached, so this costs one read of the row.
      if (state.marker && !state.marker.isConnected && sameSenders) {
        check(row);
        continue;
      }
      if (state.marker && (state.marker.parentElement === null || !sameSenders)) unmark(state);
      if (state.key !== null || state.marker) pending.add(row);
      else if (row.isConnected) {
        intersections.unobserve(row);
        intersections.observe(row);
      }
    }
    if (pending.size) schedule();
  }

  function onIntersections(entries) {
    for (const entry of entries) {
      if (entry.isIntersecting) pending.add(entry.target);
      else if (rows.get(entry.target)?.key === null) pending.delete(entry.target);
    }
    if (pending.size) schedule();
  }

  function start() {
    enabled = true;
    intersections = new view.IntersectionObserver(onIntersections, { rootMargin: NEAR });
    mutations = new view.MutationObserver(onMutations);
    mutations.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["email", "name", "role"],
    });
    for (const row of document.querySelectorAll(LIST_ROW)) watch(row);
  }

  // Off: every marker goes at once and no more work is done.
  function stop() {
    enabled = false;
    mutations?.disconnect();
    intersections?.disconnect();
    mutations = intersections = undefined;
    if (task !== undefined) cancelIdle(task);
    task = undefined;
    pending.clear();
    rows = new WeakMap();
    tips.clear();
    for (const marker of document.querySelectorAll("." + MARKER)) marker.remove();
  }

  return {
    update(settings) {
      const allowlist = Array.isArray(settings?.allowlist) ? settings.allowlist : [];
      const key = JSON.stringify(allowlist);
      if (key !== allowlistKey) {
        allowlistKey = key;
        options = { ...options, allowlist };
        verdicts.clear();
        markedKeys.clear();
        if (enabled) recheckAll();
      }
      const wanted = settings?.listMarkers !== false;
      if (wanted && !enabled) start();
      else if (!wanted && enabled) stop();
    },
  };
}
