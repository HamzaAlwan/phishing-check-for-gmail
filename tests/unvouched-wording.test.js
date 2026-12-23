import assert from "node:assert/strict";
import test from "node:test";
import { LABELS, STATUS, UNVOUCHED_LABEL, shownLabel } from "../src/settings.js";
import { SENDER_UNAVAILABLE } from "../src/detection/analyze.js";
import { badgeFor, itSummary, presentResult, presentedLabel, threadRollup } from "../src/ui/guidance.js";
import { verdictView } from "../src/ui/ai-verdict.js";
import { emptyDraft, presentAi, presentPopup } from "../src/session/present.js";

const quiet = { status: STATUS.checked, score: 0, label: LABELS.safe, coverage: [], findings: [] };
const unvouched = (fields) => ({ ...quiet, unvouched: { sender: "acme.example", ...fields } });
const linked = unvouched({ reason: "link", site: "pay.example", moreSites: 0 });

test("the middle result has its own label, colour key and advice, and keeps the internal label", () => {
  const view = presentResult(linked);
  assert.equal(UNVOUCHED_LABEL, "Can’t vouch for this sender");
  assert.equal(view.displayLabel, UNVOUCHED_LABEL);
  assert.equal(view.label, LABELS.safe);
  assert.equal(view.risk, "unvouched");
  assert.equal(view.collapsed, true);
  assert.equal(view.expandable, true);
  assert.equal(
    view.unvouched.advice,
    "If it asks you to sign in, pay or share something, confirm it through a site or phone number you already use.",
  );
  assert.equal(presentResult(quiet).unvouched, null);
  assert.equal(presentResult(quiet).displayLabel, "No strong warning signs");
});

test("the note names the sender and the reason", () => {
  const note = (fields) => presentResult(unvouched(fields)).unvouched.note;
  const link = { reason: "link", site: "pay.example" };
  assert.equal(note({ ...link, moreSites: 0 }), "First message from acme.example, with a link to pay.example.");
  assert.equal(
    note({ ...link, moreSites: 2 }),
    "First message from acme.example, with links to pay.example and 2 more.",
  );
  assert.equal(note({ reason: "attachment" }), "First message from acme.example, with an attachment.");
  assert.equal(note({ reason: "weak" }), "First message from acme.example, with a weak warning sign.");
  assert.equal(
    note({ reason: "action" }),
    "First message from acme.example, with a link that asks you to sign in or open something.",
  );
  assert.equal(note({ reason: "images" }), "First message from acme.example, with its text inside images.");
});

test("a result that was not fully checked stays so for a new sender", () => {
  assert.equal(presentResult(linked, { healthBroken: true }).displayLabel, "Not fully checked");
  assert.equal(presentResult(linked, { healthBroken: true }).unvouched, null);
  assert.equal(presentedLabel(linked, { healthBroken: true }), LABELS.unable);
  assert.equal(presentedLabel({ ...linked, coverage: [SENDER_UNAVAILABLE] }), LABELS.unable);
});

test("the thread summary counts new senders after unable to check, and leaves the quiet results out", () => {
  const labels = [quiet, linked, quiet].map((result) => presentedLabel(result));
  assert.equal(threadRollup(labels), "1 new sender");
  assert.equal(threadRollup([UNVOUCHED_LABEL, UNVOUCHED_LABEL]), "2 new senders");
  assert.equal(
    threadRollup([...labels, LABELS.unable, LABELS.likely]),
    "1 likely phishing, 1 unable to check, 1 new sender",
  );
  assert.deepEqual(badgeFor([UNVOUCHED_LABEL]), { level: "" });
});

test("the popup list shortens both quiet labels", () => {
  const messages = [linked, quiet].map((result, index) => ({ id: "m" + index, senderName: "Ada", result }));
  const ai = presentAi({ message: undefined, setup: "ready", connectionId: null, draft: emptyDraft() });
  const { options } = presentPopup({ connection: "live", messages, mode: "automatic", selectedId: "m0", ai });
  assert.deepEqual(
    options.map(({ label }) => label),
    ["1 · New sender · Ada", "2 · No strong signs · Ada"],
  );
});

test("the AI's low risk neither matches nor contradicts the middle result", () => {
  const compare = (verdict, result) => verdictView({ verdict, reason: "", localLabel: shownLabel(result) }).agreement;
  assert.equal(compare("low-risk", linked), null);
  assert.deepEqual(compare("suspicious", linked), {
    agrees: false,
    text: "Local check: Can’t vouch for this sender",
  });
  assert.equal(compare("low-risk", quiet).agrees, true);
});

test("the copied summary names the shown result", () => {
  assert.match(itSummary(linked), /^Band: Can’t vouch for this sender$/mu);
  assert.match(itSummary(linked, { healthBroken: true }), /^Band: Not fully checked$/mu);
});
