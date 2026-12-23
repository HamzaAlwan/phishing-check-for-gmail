import assert from "node:assert/strict";
import test from "node:test";
import { classReport, formatClassReport, readerSees } from "../scripts/measure.mjs";
import { INBOX_CLASSES, inboxCorpus } from "./fixtures/corpus-inbox.js";

const OUTCOMES = ["warned", "unvouched", "quiet"];

for (const item of inboxCorpus) {
  test(`inbox corpus: ${item.id}`, () => {
    assert.deepEqual(
      { known: readerSees(item, { isNewSender: false }), whenNew: readerSees(item, { isNewSender: true }) },
      item.reads,
      `${item.id} reads differently now; if the change is meant, record it in the fixture`,
    );
  });
}

test("inbox corpus: every class has phishing and a legitimate control, and every case is well formed", () => {
  const ids = new Set();
  for (const item of inboxCorpus) {
    assert.ok(Object.hasOwn(INBOX_CLASSES, item.attackClass), `${item.id} names a listed class`);
    assert.ok(item.id.startsWith("inbox-") && !ids.has(item.id), `${item.id} has an id of its own`);
    ids.add(item.id);
    assert.ok(item.note.length >= 20, `${item.id} says what it stands for`);
    assert.ok(OUTCOMES.includes(item.reads.known) && OUTCOMES.includes(item.reads.whenNew), item.id);
  }
  for (const attackClass of Object.keys(INBOX_CLASSES)) {
    const kinds = inboxCorpus.filter((item) => item.attackClass === attackClass).map(({ kind }) => kind);
    assert.ok(kinds.includes("phish") && kinds.includes("legit"), `${attackClass} has both kinds`);
  }
});

test("classReport counts, per class and kind, what the reader sees with a known and with a new sender", () => {
  const rows = classReport(inboxCorpus);
  assert.deepEqual([...rows.keys()], Object.keys(INBOX_CLASSES));
  for (const [attackClass, row] of rows) {
    for (const kind of ["phish", "legit"]) {
      const cases = inboxCorpus.filter((item) => item.attackClass === attackClass && item.kind === kind);
      for (const [column, field] of [
        ["known", "known"],
        ["whenNew", "whenNew"],
      ]) {
        for (const outcome of OUTCOMES) {
          assert.equal(
            row[kind][column][outcome],
            cases.filter((item) => item.reads[field] === outcome).length,
            `${attackClass} ${kind} ${column} ${outcome}`,
          );
        }
      }
    }
  }
});

test("formatClassReport prints one line per class and kind, and the totals", () => {
  const text = formatClassReport(classReport(inboxCorpus));
  for (const attackClass of Object.keys(INBOX_CLASSES)) assert.match(text, new RegExp(`^${attackClass} `, "mu"));
  assert.match(text, /^all classes +phish +\d+/mu);
  assert.match(text, /^all classes +legit +\d+/mu);
});
