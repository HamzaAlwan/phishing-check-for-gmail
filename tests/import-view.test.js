import assert from "node:assert/strict";
import test from "node:test";
import {
  GMAIL_ANSWER_LIMIT_MS,
  IMPORT_COPY,
  awaitingCancelAnswer,
  createImportSession,
  importChrome,
  reduceImport,
} from "../src/session/present.js";

const NEXT = "Return to the message in Gmail and choose Import Gmail headers again.";

test("lost and terminal rejected imports offer Close and a next step", () => {
  const lost = importChrome(reduceImport(createImportSession(), { type: "lost" }));
  assert.equal(lost.closeVisible, true);
  assert.equal(lost.nextStep, NEXT);
  const rejected = importChrome(reduceImport(createImportSession(), { type: "error", message: "No.", terminal: true }));
  assert.equal(rejected.closeVisible, true);
  assert.equal(rejected.nextStep, NEXT);
});

test("canceled and done offer Close without a next step; a retryable rejection offers neither", () => {
  const canceled = importChrome(reduceImport(createImportSession(), { type: "cancel" }));
  assert.deepEqual([canceled.closeVisible, canceled.nextStep], [true, ""]);
  const retry = importChrome(reduceImport(createImportSession(), { type: "error", message: "Bad.", terminal: false }));
  assert.deepEqual([retry.closeVisible, retry.nextStep], [false, ""]);
  assert.deepEqual(
    [importChrome(createImportSession()).closeVisible, importChrome(createImportSession()).nextStep],
    [false, ""],
  );
});

test("Return to Gmail with the message gone keeps the import done and says so, through the session", () => {
  let session = reduceImport(createImportSession(), { type: "ready", senderName: "Ada" });
  session = reduceImport(session, { type: "inspect" });
  session = reduceImport(session, { type: "preview", headers: { binding: "strong", methods: [] } });
  session = reduceImport(session, { type: "commit" });
  // Before the import is done there is nothing to return to.
  assert.equal(reduceImport(session, { type: "source-gone" }), session);
  session = reduceImport(session, { type: "done" });
  const gone = reduceImport(session, { type: "source-gone" });
  assert.equal(gone.name, "done");
  assert.equal(gone.senderName, "Ada");
  assert.equal(
    importChrome(gone).status,
    "The selected Gmail message is no longer open. Close this tab and open the message in Gmail.",
  );
  assert.equal(importChrome(gone).closeVisible, true);
  assert.equal(reduceImport(gone, { type: "source-gone" }), gone);
  assert.equal(reduceImport(gone, { type: "lost" }), gone);
});

// Gmail applies a commit as soon as it arrives, so a Cancel clicked while importing is only a request: Gmail's answer
// decides what the page shows, and an applied import never reads as canceled.
function applying() {
  let session = reduceImport(createImportSession(), { type: "ready", senderName: "Ada" });
  session = reduceImport(session, { type: "inspect" });
  session = reduceImport(session, { type: "preview", headers: { binding: "strong", methods: [] } });
  return reduceImport(session, { type: "commit" });
}

test("Cancel while importing waits for Gmail: an import applied after the click reads as imported", () => {
  const requested = reduceImport(applying(), { type: "cancel" });
  assert.equal(requested.name, "applying");
  assert.equal(requested.cancelRequested, true);
  assert.equal(requested.senderName, "Ada");
  assert.equal(importChrome(requested).status, "Importing headers…");
  assert.equal(importChrome(requested).closeVisible, false);
  assert.equal(reduceImport(requested, { type: "cancel" }), requested);
  const done = reduceImport(requested, { type: "done" });
  assert.equal(done.name, "done");
  assert.equal(importChrome(done).status, "Headers imported. Return to Gmail to see the updated check.");
  assert.equal(reduceImport(done, { type: "cancel" }), done);
});

test("Cancel while importing is confirmed when Gmail reports the import was not applied", () => {
  for (const terminal of [false, true]) {
    const requested = reduceImport(applying(), { type: "cancel" });
    const canceled = reduceImport(requested, { type: "error", message: "Tick the box above to import.", terminal });
    assert.equal(canceled.name, "canceled", `terminal ${terminal}`);
    assert.equal(importChrome(canceled).status, "Import canceled. Open a new import from Gmail to start again.");
    assert.equal(reduceImport(canceled, { type: "done" }), canceled);
  }
  // Without a cancel request the error is shown as before.
  assert.equal(reduceImport(applying(), { type: "error", message: "Gone", terminal: true }).name, "rejected");
  // A lost connection leaves the outcome unknown: it never reads as canceled.
  assert.equal(reduceImport(reduceImport(applying(), { type: "cancel" }), { type: "lost" }).name, "lost");
  // Before the commit is sent, Cancel still cancels at once.
  const preview = reduceImport(
    reduceImport(reduceImport(createImportSession(), { type: "ready", senderName: "" }), { type: "inspect" }),
    { type: "preview", headers: { binding: "strong", methods: [] } },
  );
  assert.equal(reduceImport(preview, { type: "cancel" }).name, "canceled");
});

// A Cancel while importing waits for Gmail at most GMAIL_ANSWER_LIMIT_MS (the header fetch's limit); a frozen Gmail
// tab then leaves the page lost, never canceled or imported.
test("Cancel while importing: an answer before the limit decides and stops the wait", () => {
  assert.equal(GMAIL_ANSWER_LIMIT_MS, 8000);
  const requested = reduceImport(applying(), { type: "cancel" });
  assert.equal(awaitingCancelAnswer(requested), true);
  assert.equal(awaitingCancelAnswer(applying()), false);
  const done = reduceImport(requested, { type: "done" });
  assert.equal(done.name, "done");
  assert.equal(awaitingCancelAnswer(done), false);
  assert.equal(reduceImport(done, { type: "cancel-timeout" }), done);
  const canceled = reduceImport(requested, { type: "error", message: "No.", terminal: true });
  assert.equal(canceled.name, "canceled");
  assert.equal(awaitingCancelAnswer(canceled), false);
  assert.equal(reduceImport(canceled, { type: "cancel-timeout" }), canceled);
});

test("Cancel while importing: no answer within the limit shows the lost state, and a later answer is ignored", () => {
  const requested = reduceImport(applying(), { type: "cancel" });
  const lost = reduceImport(requested, { type: "cancel-timeout" });
  assert.equal(lost.name, "lost");
  assert.equal(lost.senderName, "Ada");
  assert.equal(awaitingCancelAnswer(lost), false);
  const view = importChrome(lost);
  assert.equal(view.status, IMPORT_COPY.lost);
  assert.equal(view.closeVisible, true);
  for (const answer of [
    { type: "done" },
    { type: "error", message: "No.", terminal: true },
    { type: "error", message: "No.", terminal: false },
  ]) {
    assert.equal(reduceImport(lost, answer), lost, answer.type);
  }
  // The limit applies only to a cancel request: an import without one is not ended by it.
  const plain = applying();
  assert.equal(reduceImport(plain, { type: "cancel-timeout" }), plain);
});
