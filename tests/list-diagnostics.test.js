import assert from "node:assert/strict";
import test from "node:test";
import { gmailDiagnostics } from "../src/providers/gmail-diagnostics.js";
import { LIST_SELECTORS } from "../src/providers/gmail-list.js";

// A stand-in document that only counts: the diagnostics never read text, so nothing else is needed.
const counting = (counts) => ({ querySelectorAll: (selector) => ({ length: counts[selector] ?? 0 }) });

test("Copy diagnostics shows how many list rows and row senders the list reader found, and nothing else about them", () => {
  const report = JSON.parse(
    gmailDiagnostics(counting({ [LIST_SELECTORS.LIST_ROW]: 50, [LIST_SELECTORS.LIST_SENDER]: 61 }), {
      version: "1.0.0",
      threadView: false,
      unreadableThreads: 0,
    }),
  );
  assert.equal(report.selectors['LIST_ROW [role="main"] tr.zA'], 50);
  assert.equal(report.selectors['LIST_SENDER [role="main"] tr.zA [email]'], 61);
  assert.deepEqual(Object.keys(report).sort(), [
    "extension",
    "selectors",
    "threadView",
    "unreadableThreads",
    "version",
  ]);
  for (const value of Object.values(report.selectors)) assert.equal(typeof value, "number");
});

test("a list the reader cannot find reports zero rows and zero senders", () => {
  const report = JSON.parse(
    gmailDiagnostics(counting({}), { version: "1.0.0", threadView: false, unreadableThreads: 0 }),
  );
  assert.equal(report.selectors['LIST_ROW [role="main"] tr.zA'], 0);
  assert.equal(report.selectors['LIST_SENDER [role="main"] tr.zA [email]'], 0);
});
