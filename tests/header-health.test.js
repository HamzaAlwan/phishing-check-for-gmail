import assert from "node:assert/strict";
import test from "node:test";
import {
  FAILED_HEADER_THREADS,
  createHealth,
  dismissHeaderNotice,
  noticeKind,
  recordHeaderCheck,
} from "../src/session/health.js";
import { loadGmailHeaders } from "../src/providers/gmail-original.js";
import { MAX_ISSUE_URL, issueUrl } from "../src/ui/issue-report.js";

const route = (letter) => "#inbox/FMfcgz" + letter.repeat(26);
const fails = (health, letter, outcome = "unreadable") => recordHeaderCheck(health, { route: route(letter), outcome });
const afterFailures = (letters, outcome) =>
  [...letters].reduce((health, letter) => fails(health, letter, outcome), createHealth(0));
const inThread = { threadView: true, contextLost: false };

test("header checks that fail in three conversations in a row raise the notice, in a conversation only", () => {
  assert.equal(FAILED_HEADER_THREADS, 3);
  assert.equal(noticeKind(afterFailures("AB"), inThread), null);
  assert.equal(noticeKind(afterFailures("ABC"), inThread), "headers");
  assert.equal(noticeKind(afterFailures("ABC"), { threadView: false, contextLost: false }), null);
  for (const outcome of ["missing-message", "unverified"])
    assert.equal(noticeKind(afterFailures("ABC", outcome), inThread), "headers", outcome);
});

test("one conversation counts once, and a list view does not count", () => {
  assert.equal(noticeKind(afterFailures("AAAAB"), inThread), null);
  const list = recordHeaderCheck(afterFailures("AB"), { route: "#inbox", outcome: "unreadable" });
  assert.equal(noticeKind(list, inThread), null);
});

test("a connection problem, a slow answer or a refusal is no sign that Gmail changed", () => {
  for (const outcome of ["unreachable", "timeout", "refused"])
    assert.equal(noticeKind(afterFailures("ABCD", outcome), inThread), null, outcome);
});

test("one header check that works clears the count and the notice", () => {
  const cleared = recordHeaderCheck(afterFailures("ABC"), { route: route("D"), outcome: "loaded" });
  assert.equal(noticeKind(cleared, inThread), null);
  assert.equal(noticeKind(fails(cleared, "E"), inThread), null);
});

test("a dismissed notice stays away until header checks have worked again", () => {
  const dismissed = dismissHeaderNotice(afterFailures("ABC"));
  assert.equal(noticeKind(fails(dismissed, "D"), inThread), null);
  const worked = recordHeaderCheck(dismissed, { route: route("E"), outcome: "loaded" });
  assert.equal(
    noticeKind(
      [..."FGH"].reduce((health, letter) => fails(health, letter), worked),
      inThread,
    ),
    "headers",
  );
});

test("an unreadable page and a lost tab come before the header notice", () => {
  const failing = afterFailures("ABC");
  assert.equal(noticeKind({ ...failing, broken: true }, inThread), "unreadable");
  assert.equal(noticeKind(failing, { threadView: true, contextLost: true }), "reload");
});

test("a request that never reaches Gmail is told apart from an answer without headers", async (t) => {
  const page = {
    href: "https://mail.google.com/mail/u/0/#inbox/x",
    origin: "https://mail.google.com",
    pathname: "/mail/u/0/",
  };
  const message = { id: "#msg-f:1234", legacyId: "18f0000000000001" };
  globalThis.document = { querySelectorAll: () => [] };
  t.after(() => delete globalThis.document);
  const load = () => loadGmailHeaders(message, page, new AbortController().signal);
  t.mock.method(globalThis, "fetch", () => Promise.reject(new TypeError("Failed to fetch")));
  assert.equal((await load()).status, "unreachable");
  const answer = (status) => t.mock.method(globalThis, "fetch", async () => new Response("<p>No</p>", { status }));
  answer(503);
  assert.equal((await load()).status, "unreachable");
  answer(200);
  assert.equal((await load()).status, "unreadable");
  // The second way to ask fails on its way: the first answer still says that Gmail gave no headers.
  let asked = 0;
  t.mock.method(globalThis, "fetch", async () => {
    if (asked++ > 0) throw new TypeError("Failed to fetch");
    return new Response("<p>No</p>");
  });
  assert.equal((await load()).status, "unreadable");
  assert.ok(asked > 1);
});

test("the issue address holds the kind and the diagnostics, and stays short enough to open", () => {
  const diagnostics = JSON.stringify({ version: "1.0.0", selectors: { "SENDER .gD[email]": 0 } }, null, 2);
  const url = new URL(issueUrl({ kind: "headers", diagnostics }));
  assert.equal(url.origin + url.pathname, "https://github.com/HamzaAlwan/phishing-check-for-gmail/issues/new");
  assert.match(url.searchParams.get("title"), /header checks/iu);
  assert.match(url.searchParams.get("body"), /"SENDER \.gD\[email\]":0/u);
  assert.match(new URL(issueUrl({ kind: "unreadable", diagnostics })).searchParams.get("title"), /can’t be read/u);
  const long = issueUrl({ kind: "headers", diagnostics: JSON.stringify({ filler: "[".repeat(9000) }) });
  assert.ok(long.length <= MAX_ISSUE_URL);
  assert.match(new URL(long).searchParams.get("body"), /Copy diagnostics/u);
});
