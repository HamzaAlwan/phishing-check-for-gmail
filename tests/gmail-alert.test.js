import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { checkGmailAlert, DANGER_PHRASES, isDangerAlert } from "../src/detection/gmail-alert.js";
import { buildPayload, validatePayload } from "../src/ai/payload.js";
import { presentResult } from "../src/ui/guidance.js";
import { gmailDiagnostics } from "../src/providers/gmail-diagnostics.js";

// The spam notice exactly as a saved Gmail page shows it (2026-11-25).
const SPAM = {
  heading: "Why is this message in spam?",
  sentence: "This message is similar to messages that were identified as spam in the past.",
};
const SCAM = { heading: "This message could be a scam", sentence: "Don’t reply or click any links." };
const NOT_SENT_BY = {
  heading: "This message may not have been sent by: ceo@acme-corp.example",
  sentence: "Gmail could not verify that it actually came from acme-corp.example.",
};
const CAREFUL = {
  heading: "Be careful with this message",
  sentence: "Many people marked similar messages as phishing scams.",
};
const NOT_SCANNED = {
  heading: "Be careful with this message",
  sentence: "Gmail hasn’t scanned this message for spam, unverified senders, or harmful software.",
};

const mail = (gmailAlert, extra = {}) => ({
  sender: { name: "Acme Shop", address: "news@acme-shop.example" },
  links: [],
  text: "Our autumn sale starts on Friday.",
  attachments: [],
  ...(gmailAlert !== undefined && { gmailAlert }),
  ...extra,
});
const codes = (result) => result.findings.map(({ code }) => code);

test("the spam notice is a 0-point note that quotes Gmail's heading and leaves the result unflagged", () => {
  const result = analyzeMessage(mail(SPAM));
  assert.equal(result.label, "Safe");
  assert.equal(result.score, 0);
  const note = result.findings.find(({ code }) => code === "gmail-alert");
  assert.equal(note.points, 0);
  assert.deepEqual(note.details, ["Gmail shows its own notice on this message: “Why is this message in spam?”."]);
  assert.ok(!codes(result).includes("gmail-danger-alert"));
  assert.equal(isDangerAlert(SPAM), false);
});

test("Google's documented danger wording adds 25 points: Suspicious alone at Standard, never Likely phishing alone", () => {
  for (const alert of [SCAM, NOT_SENT_BY, CAREFUL]) {
    assert.equal(isDangerAlert(alert), true, alert.heading);
    const result = analyzeMessage(mail(alert));
    const danger = result.findings.find(({ code }) => code === "gmail-danger-alert");
    assert.equal(danger.points, 25);
    assert.deepEqual(danger.details, [`Gmail itself warns about this message: “${alert.sentence}”.`]);
    assert.ok(codes(result).includes("gmail-alert"));
    assert.equal(result.score, 25);
    assert.equal(result.label, "Suspicious");
    assert.equal(analyzeMessage(mail(alert), { sensitivity: "high" }).label, "Suspicious");
    assert.equal(result.scoreParts.identity, 25);
  }
});

test("the danger wording is matched in the sentence too, case and apostrophes aside", () => {
  assert.equal(isDangerAlert({ heading: "", sentence: "THIS MESSAGE COULD BE A SCAM" }), true);
  assert.equal(isDangerAlert({ heading: "Be  careful with   this message", sentence: "" }), true);
  for (const phrase of DANGER_PHRASES) assert.equal(isDangerAlert({ heading: phrase, sentence: "" }), true, phrase);
});

test("a notice that Gmail could not scan the message is Gmail's outage, not a judgement: note only", () => {
  assert.equal(isDangerAlert(NOT_SCANNED), false);
  assert.equal(isDangerAlert({ ...NOT_SCANNED, sentence: NOT_SCANNED.sentence.replace("’", "'") }), false);
  assert.deepEqual(
    checkGmailAlert(NOT_SCANNED).map(({ code }) => code),
    ["gmail-alert"],
  );
});

test("no box means no finding; a box without text still gives the note", () => {
  assert.deepEqual(checkGmailAlert(null), []);
  assert.deepEqual(checkGmailAlert(undefined), []);
  assert.deepEqual(codes(analyzeMessage(mail(undefined))), []);
  assert.deepEqual(checkGmailAlert({ heading: "", sentence: "" }), [
    { code: "gmail-alert", points: 0, details: ["Gmail shows its own notice on this message."] },
  ]);
  // Only the sentence: it is quoted instead of the missing heading.
  assert.deepEqual(checkGmailAlert({ heading: "", sentence: "Some notice." })[0].details, [
    "Gmail shows its own notice on this message: “Some notice.”.",
  ]);
});

test("a trusted sender keeps no discount once Gmail warns, so the danger result is never shown without a warning", () => {
  const options = { allowlist: ["acme-shop.example"] };
  const result = analyzeMessage(mail(SCAM, { text: "Dear customer, our sale starts Friday." }), options);
  assert.equal(result.trust.discount, 0);
  assert.equal(result.label, "Suspicious");
});

test("the identity cap still holds with the danger finding", () => {
  const result = analyzeMessage(
    mail(SCAM, { sender: { name: "PayPal ceo@acme-shop.example", address: "service@paypa1-secure.example" } }),
    { ownAddress: "ceo@acme-shop.example" },
  );
  assert.ok(result.scoreParts.identity <= 55);
});

test("both codes show under Sender with their own explanation; the danger finding leads the warning", () => {
  const view = presentResult(analyzeMessage(mail(SCAM)));
  const sender = view.groups.find(({ id }) => id === "sender");
  assert.deepEqual(
    sender.items.map(({ code }) => code),
    ["gmail-alert", "gmail-danger-alert"],
  );
  assert.match(sender.items[0].why, /separate from this check/u);
  assert.match(sender.items[0].why, /not always phishing/u);
  assert.match(sender.items[1].why, /Gmail/u);
  assert.deepEqual(
    view.why.map(({ code }) => code),
    ["gmail-danger-alert"],
  );
  assert.deepEqual(
    view.actions.map(({ id }) => id),
    ["avoid", "verify", "report"],
  );
  const spam = presentResult(analyzeMessage(mail(SPAM)));
  assert.equal(spam.displayLabel, "No strong warning signs");
  assert.deepEqual(
    spam.groups.find(({ id }) => id === "sender").items.map(({ code }) => code),
    ["gmail-alert"],
  );
});

test("the AI receives the codes but never Gmail's quoted words", () => {
  const snapshot = mail(SCAM);
  const payload = buildPayload({ result: analyzeMessage(snapshot), snapshot });
  assert.deepEqual(
    payload.findings.map(({ code }) => code),
    ["gmail-alert", "gmail-danger-alert"],
  );
  assert.equal(validatePayload(payload), true);
  const sent = JSON.stringify(payload);
  assert.doesNotMatch(sent, /could be a scam/iu);
  assert.doesNotMatch(sent, /reply or click/iu);
});

test("Copy diagnostics counts Gmail's alert boxes and carries none of their words", () => {
  const counting = { querySelectorAll: (selector) => ({ length: selector === ".bzp" ? 2 : 0 }) };
  const report = gmailDiagnostics(counting, { version: "1.0.0", threadView: true, unreadableThreads: 0 });
  assert.equal(JSON.parse(report).selectors["ALERT .bzp"], 2);
});
