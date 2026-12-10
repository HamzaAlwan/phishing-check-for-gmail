import assert from "node:assert/strict";
import test from "node:test";
import { detailsCollapsed } from "../src/session/details.js";

// The rule the two booleans held: collapsed = !userExpanded && ((userCollapsed && view.expandable) || view.collapsed),
// with "auto" as neither set, "open" as userExpanded and "closed" as userCollapsed.
test("the details are closed by the result's view unless the user opened or closed them", () => {
  const legacy = (expanded, collapsed, view) => !expanded && ((collapsed && view.expandable) || view.collapsed);
  const choices = { auto: [false, false], open: [true, false], closed: [false, true] };
  for (const expandable of [false, true])
    for (const collapsed of [false, true]) {
      const view = { expandable, collapsed };
      for (const [choice, [userExpanded, userCollapsed]] of Object.entries(choices))
        assert.equal(
          detailsCollapsed(choice, view),
          legacy(userExpanded, userCollapsed, view),
          JSON.stringify({ choice, view }),
        );
    }
  assert.equal(detailsCollapsed("open", { expandable: true, collapsed: true }), false);
  assert.equal(detailsCollapsed("closed", { expandable: true, collapsed: false }), true);
  assert.equal(detailsCollapsed("closed", { expandable: false, collapsed: false }), false);
  assert.equal(detailsCollapsed("auto", { expandable: true, collapsed: false }), false);
});
