// The message-list marker's tip: the verdict's sentence (the marker's aria-description) in the link tip's look
// (.gpc-link-tip in gmail.css), under the marker. It replaces the native `title`, which live Gmail shows only after
// about a second. Whether the pointer rests on a marker is decided from the pointer's coordinates against each marker's
// box, not from the element under the pointer, so it still works if Gmail ever lays something over the marker. One
// tip serves the whole list; the listeners exist only while at least one marker does.
import { element } from "./report.js";

// Long enough that sweeping the pointer down the list opens nothing, short enough to feel immediate.
export const TIP_DELAY_MS = 100;
// A tip closed this recently by leaving its marker lets the next marker's tip open at once.
const HANDOVER_MS = 300;
const GAP = 6;
const EDGE = 8;

// | State     | Held as                            | Enter                                | Leave                       |
// | --------- | ---------------------------------- | ------------------------------------ | --------------------------- |
// | hidden    | `shownFor`, `waitingFor` null      | start; leave, scroll, press, Escape  | the pointer on a marker     |
// | waiting   | `waitingFor` set, `timer` running  | the pointer on a marker              | TIP_DELAY_MS, or it leaves  |
// | shown     | `shownFor` set, `tip.hidden` false | the wait ends on the same marker, or | leave, scroll, press,       |
// |           |                                    | at once within HANDOVER_MS of a tip  | Escape, the marker removed  |
// | dismissed | `dismissed` set, hidden for it     | Escape while shown                   | the pointer leaves it       |
export function createListTip(document, { own = () => {} } = {}) {
  const view = document.defaultView;
  const markers = new Set();
  const tip = element(document, "div", { className: "gpc-link-tip gpc-list-tip" });
  // The marker carries the sentence for assistive technology (aria-description); the tip is for the eye only.
  tip.setAttribute("aria-hidden", "true");
  tip.hidden = true;
  own(tip);
  let shownFor = null;
  let waitingFor = null;
  let dismissed = null;
  let timer;
  let closedAt = -Infinity;
  let listening = false;
  let pointer = null;

  function markerAt(x, y) {
    for (const marker of markers) {
      if (!marker.isConnected) {
        markers.delete(marker);
        continue;
      }
      const box = marker.getBoundingClientRect();
      if (x >= box.left && x < box.right && y >= box.top && y < box.bottom) return marker;
    }
    if (!markers.size) listen(false);
    return null;
  }

  // Directly under the marker and aligned with its start, above it when there is no room below; either way clear of
  // the marker, so never under the pointer resting on it.
  function place(marker) {
    const box = marker.getBoundingClientRect();
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    const below = box.bottom + GAP;
    const top = below + height > view.innerHeight - EDGE ? box.top - GAP - height : below;
    tip.style.top = top + "px";
    tip.style.left = Math.max(EDGE, Math.min(box.left, view.innerWidth - width - EDGE)) + "px";
  }

  function show(marker) {
    clearTimeout(timer);
    waitingFor = null;
    shownFor = marker;
    tip.textContent = marker.getAttribute("aria-description") ?? "";
    if (marker.dataset.gpcTheme) tip.dataset.gpcTheme = marker.dataset.gpcTheme;
    else delete tip.dataset.gpcTheme;
    if (!tip.isConnected) document.body.append(tip);
    tip.hidden = false;
    place(marker);
  }

  function hide() {
    clearTimeout(timer);
    waitingFor = null;
    if (!shownFor) return;
    shownFor = null;
    closedAt = view.performance.now();
    tip.hidden = true;
  }

  function follow(x, y) {
    const over = markerAt(x, y);
    if (dismissed && over !== dismissed) dismissed = null;
    if (!over || over === dismissed) return hide();
    if (over === shownFor || over === waitingFor) return;
    if (shownFor || view.performance.now() - closedAt < HANDOVER_MS) return show(over);
    clearTimeout(timer);
    waitingFor = over;
    timer = view.setTimeout(() => {
      waitingFor = null;
      if (pointer && markerAt(pointer.x, pointer.y) === over) show(over);
    }, TIP_DELAY_MS);
  }

  function onMove(event) {
    pointer = { x: event.clientX, y: event.clientY };
    // A button held down means a drag or a press elsewhere: no tip.
    if (event.buttons) return hide();
    follow(event.clientX, event.clientY);
  }

  function onLeaveWindow(event) {
    if (event.relatedTarget) return;
    pointer = null;
    hide();
  }

  function onKey(event) {
    if (event.key !== "Escape" || !shownFor) return;
    event.stopPropagation();
    event.preventDefault();
    dismissed = shownFor;
    hide();
  }

  const LISTENERS = [
    ["mousemove", onMove],
    ["mouseover", onMove],
    ["mouseout", onLeaveWindow],
    ["keydown", onKey],
    ["scroll", hide],
    ["pointerdown", hide],
  ];

  function listen(on) {
    if (on === listening) return;
    listening = on;
    for (const [type, listener] of LISTENERS) {
      if (on) view.addEventListener(type, listener, { capture: true, passive: type !== "keydown" });
      else view.removeEventListener(type, listener, { capture: true });
    }
  }

  return {
    add(marker) {
      markers.add(marker);
      listen(true);
    },
    remove(marker) {
      markers.delete(marker);
      if (marker === shownFor || marker === waitingFor) hide();
      if (dismissed === marker) dismissed = null;
      if (!markers.size) listen(false);
    },
    // The marker's sentence changed: the open tip follows.
    refresh(marker) {
      if (marker === shownFor) show(marker);
    },
    clear() {
      hide();
      markers.clear();
      dismissed = null;
      listen(false);
    },
  };
}
