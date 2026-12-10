// Targeted header checks fetch Gmail's original only when the result could depend on it.
import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { createCheck, reduceCheck, shouldLatchAutoHeader } from "../src/session/check.js";
import {
  AUTO_HEADER_LIMIT,
  NEAR_THRESHOLD,
  autoHeaderMode,
  autoHeaderWanted,
  createLimiter,
  headerTrigger,
} from "../src/session/header-triggers.js";
import { normalizeSettings } from "../src/settings.js";
import { corpus, corpusOptions } from "./fixtures/corpus.js";

const mail = (name, address, text, links = []) => ({ sender: { name, address }, links, text, attachments: [] });
const targeted = normalizeSettings({ mode: "automatic", autoHeaders: true, autoHeadersTargeted: true });

// The same loop content.js runs on every page change: score, then latch and fetch once per sender per message.
function fetchesFor(thread, preferences, { ownAddress, allowlist = [], passes = 3 } = {}) {
  const checks = thread.map(() => createCheck());
  let fetches = 0;
  for (let pass = 0; pass < passes; pass++) {
    thread.forEach((snapshot, index) => {
      const result = analyzeMessage(snapshot, { sensitivity: preferences.sensitivity, allowlist, ownAddress });
      const address = snapshot.sender.address;
      const enabled = autoHeaderWanted(preferences, result, { address, ownAddress });
      if (!shouldLatchAutoHeader(checks[index], { enabled, address, messageId: "m" + index })) return;
      checks[index] = reduceCheck(checks[index], { type: "latch-auto", address });
      fetches++;
    });
  }
  return fetches;
}

const ordinaryThread = [
  mail("Acme News", "news@acme-shop.example", "Our autumn sale starts Friday. See the new coats and boots.", [
    { text: "Shop the sale", href: "https://acme-shop.example/sale" },
  ]),
  mail("Dana", "dana@partner.example", "Thanks for the notes. Shall we meet on Thursday at ten?"),
  mail("Acme News", "news@acme-shop.example", "Last day of the sale. Free delivery on every order today.", [
    { text: "Unsubscribe", href: "https://acme-shop.example/unsubscribe" },
  ]),
  mail(
    "Book Club",
    "hello@bookclub.example",
    "This month we read a short novel. Meeting notes are attached to the website.",
    [{ text: "Read more", href: "https://bookclub.example/october" }],
  ),
];

test("a thread of ordinary messages causes no header fetch in targeted mode", () => {
  assert.equal(fetchesFor(ordinaryThread, targeted), 0);
});

test("a forged catalog-brand sender gets exactly one fetch, however often the page is checked", () => {
  const forged = mail("PayPal", "service@paypal.com", "Your account is limited. Review your account activity today.", [
    { text: "Review activity", href: "https://www.paypal.com/myaccount" },
  ]);
  assert.equal(fetchesFor([...ordinaryThread, forged], targeted), 1);
});

test("always mode fetches every message once and off fetches none", () => {
  assert.equal(
    fetchesFor(ordinaryThread, normalizeSettings({ mode: "automatic", autoHeaders: true })),
    ordinaryThread.length,
  );
  assert.equal(
    fetchesFor(ordinaryThread, normalizeSettings({ mode: "automatic", autoHeaders: false, autoHeadersTargeted: true })),
    0,
  );
  assert.equal(
    fetchesFor(ordinaryThread, normalizeSettings({ mode: "manual", autoHeaders: true, autoHeadersTargeted: true })),
    0,
  );
});

test("the header mode is always by default, off only after a stored false, and keeps people who had it on", () => {
  assert.equal(autoHeaderMode(normalizeSettings({})), "always");
  assert.equal(autoHeaderMode(normalizeSettings({ autoHeaders: false })), "off");
  assert.equal(autoHeaderMode(normalizeSettings({ mode: "manual" })), "off");
  assert.equal(autoHeaderMode(normalizeSettings({ autoHeaders: true })), "always");
  assert.equal(autoHeaderMode(normalizeSettings({ autoHeaders: true, autoHeadersTargeted: true })), "targeted");
  assert.equal(autoHeaderMode(normalizeSettings({ autoHeaders: true, autoHeadersTargeted: "yes" })), "always");
});

const triggerOf = (snapshot, options = {}) =>
  headerTrigger(analyzeMessage(snapshot, { sensitivity: "standard", ...options }), {
    address: snapshot.sender.address,
    ownAddress: options.ownAddress,
    sensitivity: "standard",
  });

test("each trigger fires for its own reason", () => {
  assert.equal(triggerOf(mail("Amazon", "ship-confirm@amazon.de", "Your parcel is on its way.")), "brand");
  assert.equal(
    triggerOf(mail("Payroll", "payroll@mycompany.example", "Your payslip is ready."), {
      ownAddress: "me@mycompany.example",
    }),
    "own",
  );
  assert.equal(
    triggerOf(mail("Supplier", "billing@supplier.example", "The October statement is ready."), {
      allowlist: ["supplier.example"],
    }),
    "trusted",
  );
  assert.equal(
    triggerOf(mail("Help desk", "it@helpdesk.example", "Please reply with your password so we can finish the move.")),
    "request",
  );
});

test("a score just below a warning level triggers; far below or already above does not", () => {
  const at = (score) =>
    headerTrigger({ status: "checked", score, findings: [] }, { address: "a@shop.example", sensitivity: "standard" });
  assert.equal(at(25 - NEAR_THRESHOLD), "near");
  assert.equal(at(24), "near");
  assert.equal(at(64), "near");
  assert.equal(at(25 - NEAR_THRESHOLD - 1), null);
  assert.equal(at(25), null);
  assert.equal(at(65), null);
  assert.equal(at(0), null);
});

test("free mail never counts as the brand that runs it, nor as the user's own domain", () => {
  const friend = mail("Ann", "ann@gmail.com", "Photos from Sunday are in the shared album.");
  assert.equal(triggerOf(friend), null);
  assert.equal(triggerOf(friend, { ownAddress: "me@gmail.com" }), null);
  assert.equal(triggerOf(mail("Bob", "bob@outlook.com", "See you at lunch.")), null);
});

test("an unreadable or unchecked message triggers nothing", () => {
  assert.equal(headerTrigger(null, { address: "a@paypal.com" }), null);
  assert.equal(headerTrigger({ status: "unavailable", score: null, findings: [] }, { address: "a@paypal.com" }), null);
  assert.equal(headerTrigger({ status: "checked", score: 0, findings: [] }, { address: "not an address" }), null);
});

// The owner can judge from these numbers whether targeted mode could become the default.
test("request counts for the corpus's legitimate entries are reported", (t) => {
  const legit = corpus.filter((entry) => entry.kind === "legit");
  const reasons = {};
  for (const entry of legit) {
    const options = corpusOptions(entry);
    const reason =
      headerTrigger(analyzeMessage(entry.snapshot, options), {
        address: entry.snapshot.sender?.address,
        ownAddress: options.ownAddress,
        sensitivity: "standard",
      }) ?? "none";
    reasons[reason] = (reasons[reason] ?? 0) + 1;
  }
  const fetched = legit.length - (reasons.none ?? 0);
  t.diagnostic(
    `targeted mode fetches for ${fetched} of ${legit.length} legitimate corpus entries: ${JSON.stringify(reasons)}`,
  );
  assert.ok(fetched < legit.length, "targeted mode fetches fewer than always");
});

test("the targeted choice in Settings is available only while automatic header checks are on", async () => {
  const { presentPreferences } = await import("../src/session/settings.js");
  const view = (mode, autoHeaders) =>
    presentPreferences({ name: "ready", message: "", mode, autoHeaders, suspicious: 25, likely: 65 }).targetedDisabled;
  assert.equal(view("automatic", true), false);
  assert.equal(view("automatic", false), true);
  assert.equal(view("manual", true), true);
});

// ROADMAP 3.17 (2026-11-26): link text that names only the sender is no mismatch once Gmail's report shows DMARC
// passed, so that warning is one the headers can clear, and the targeted mode fetches them for it.
test("a mismatch whose link text names only the sender asks for the headers, which can clear it", () => {
  const notice = mail("Blog Notices", "notices@blog-host.example", "A new comment is waiting on your post.", [
    { text: "blog-host.example", href: "https://social.example/share" },
  ]);
  const result = analyzeMessage(notice, { sensitivity: "standard", allowlist: [] });
  assert.ok(result.findings.some(({ code }) => code === "link-domain-mismatch"));
  assert.equal(headerTrigger(result, { address: notice.sender.address, sensitivity: "standard" }), "sender-named");
  assert.equal(autoHeaderWanted(targeted, result, { address: notice.sender.address }), true);

  // Another site's name over the link is a disguise the headers cannot clear: no fetch for it.
  const disguise = mail("Blog Notices", "notices@blog-host.example", "A new comment is waiting on your post.", [
    { text: "other-site.example", href: "https://social.example/share" },
  ]);
  const flagged = analyzeMessage(disguise, { sensitivity: "standard", allowlist: [] });
  assert.ok(flagged.findings.some(({ code }) => code === "link-domain-mismatch"));
  assert.equal(headerTrigger(flagged, { address: disguise.sender.address, sensitivity: "standard" }), null);

  // A destination that carries the sender's name stays a mismatch even with the headers, so it asks for none.
  const lookalike = mail("Blog Notices", "notices@blog-host.example", "A new comment is waiting on your post.", [
    { text: "blog-host.example", href: "https://blog-host-billing.example/pay" },
  ]);
  const kept = analyzeMessage(lookalike, { sensitivity: "standard", allowlist: [] });
  assert.equal(headerTrigger(kept, { address: lookalike.sender.address, sensitivity: "standard" }), null);
});

// Expanding every message of a long thread must not send one Gmail request per message at the same instant.
test("automatic header fetches run a few at a time, in order, and a dropped one never runs", async () => {
  assert.equal(AUTO_HEADER_LIMIT, 3);
  const run = createLimiter(2);
  const started = [];
  const gates = new Map();
  const task = (name) => () => {
    started.push(name);
    return new Promise((resolve) => gates.set(name, resolve));
  };
  const flush = async () => {
    for (let index = 0; index < 10; index++) await Promise.resolve();
  };
  const dropped = new AbortController();
  const results = ["a", "b", "c", "d"].map((name) =>
    run(task(name), name === "c" ? dropped.signal : new AbortController().signal),
  );
  await flush();
  assert.deepEqual(started, ["a", "b"], "two at once");
  dropped.abort("released");
  await assert.rejects(results[2], (reason) => reason === "released");
  gates.get("a")("A");
  assert.equal(await results[0], "A");
  await flush();
  assert.deepEqual(started, ["a", "b", "d"], "the next waiting task starts; the dropped one never does");
  gates.get("b")("B");
  gates.get("d")("D");
  assert.deepEqual(await Promise.all([results[1], results[3]]), ["B", "D"]);
  const aborted = new AbortController();
  aborted.abort("gone");
  await assert.rejects(run(task("e"), aborted.signal), (reason) => reason === "gone");
  assert.equal(started.includes("e"), false);
});

// The banner paints an automatic check quietly (paintHeader in src/content.js reads `status.automatic`).
test("an automatic header check marks its loading status as automatic; a clicked one does not", () => {
  const automatic = reduceCheck(createCheck(), { type: "header-begin", id: "a", automatic: true });
  assert.deepEqual(automatic.headerStatus, { kind: "loading", text: "Checking headers…", automatic: true });
  const clicked = reduceCheck(createCheck(), { type: "header-begin", id: "b" });
  assert.deepEqual(clicked.headerStatus, { kind: "loading", text: "Checking headers…" });
  // A failed automatic check ends with no status: the banner is back to "Authentication was not checked.".
  assert.equal(reduceCheck(automatic, { type: "header-result", id: "a", status: null }).headerStatus, null);
});
