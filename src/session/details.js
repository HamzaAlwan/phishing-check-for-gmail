// The details of one banner, open or closed. `choice` is what the user chose for the current result:
//   "auto"    no choice; the result's view decides (a new label resets to this)
//   "open"    the user opened them, or asked for a check
//   "closed"  the user closed them, or opened the AI panel over them; a view without details stays open
// `view` is presentResult's { expandable, collapsed }.
export function detailsCollapsed(choice, view) {
  if (choice === "open") return false;
  if (choice === "closed") return Boolean(view.expandable || view.collapsed);
  return Boolean(view.collapsed);
}
