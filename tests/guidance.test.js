import assert from "node:assert/strict";
import test from "node:test";
import { LINKS_UNAVAILABLE, SENDER_UNAVAILABLE, analyzeMessage } from "../src/detection/analyze.js";
import { linkChips } from "../src/ui/link-evidence.js";
import {
  badgeFor,
  itSummary,
  presentResult,
  presentedLabel,
  sensitivityExample,
  shortName,
  threadRollup,
  whyFor,
} from "../src/ui/guidance.js";
import { PRACTICE_CASES, runPractice } from "../src/ui/practice.js";

const safe = {
  status: "checked",
  score: 0,
  label: "Safe",
  coverage: [],
  findings: [],
};
const suspicious = {
  status: "checked",
  score: 28,
  label: "Suspicious",
  coverage: [],
  findings: [
    {
      code: "link-domain-mismatch",
      points: 25,
      details: ["Link says “shop.example” but goes to “different.example”."],
    },
    { code: "content-urgency", points: 8, details: ["The message uses urgent or threatening language."] },
  ],
};

test("a low-risk result qualifies the verdict and starts collapsed", () => {
  const view = presentResult(safe, { sensitivity: "standard" });
  assert.equal(view.label, "Safe");
  assert.equal(view.displayLabel, "No strong warning signs");
  assert.equal(view.collapsed, true);
  assert.equal(view.expandable, true);
  assert.equal(view.authPrompt, "Authentication was not checked.");
  assert.equal(view.actions.length, 0);
  assert.equal(view.scaleCaption, "Higher means more risk");
  assert.deepEqual(view.cuts, { suspicious: 25, likely: 65 });
});

test("a Safe result with a small finding and authentication still starts collapsed", () => {
  const view = presentResult(
    {
      status: "checked",
      label: "Safe",
      score: 5,
      findings: [{ code: "header-reply-to", points: 5, details: ["Reply-To differs."] }],
      authentication: { source: "From Gmail", methods: [{ method: "spf", status: "pass" }] },
    },
    { sensitivity: "standard" },
  );
  assert.equal(view.collapsed, true);
  assert.equal(view.expandable, true);
  assert.equal(presentResult(suspicious, { sensitivity: "standard" }).collapsed, false);
});

test("a warning lists what to do, groups findings, and stays open", () => {
  const view = presentResult(suspicious, { sensitivity: "standard" });
  assert.equal(view.collapsed, false);
  assert.equal(view.expandable, true);
  assert.deepEqual(
    view.actions.map((item) => item.id),
    ["avoid", "verify", "report"],
  );
  assert.deepEqual(
    view.groups.map((group) => group.title),
    ["Links", "Wording"],
  );
  assert.equal(view.groups[0].items[0].why, whyFor("link-domain-mismatch"));
  assert.match(view.authPrompt, /Authentication was not checked/u);
});

test("authentication replaces the prompt and link chips stay plain text", () => {
  const view = presentResult(
    {
      ...suspicious,
      authentication: { source: "From Gmail", methods: [{ method: "spf", status: "pass" }] },
    },
    {
      chips: linkChips([
        { text: "shop.example", href: "https://different.example/guide" },
        { text: "notes", href: "mailto:ada@example.com" },
      ]),
    },
  );
  assert.equal(view.authPrompt, "Authentication passed, but that alone does not make an email safe.");
  assert.equal(view.authPromptRepeatsRow, true);
  assert.equal(view.authentication.source, "From Gmail");
  assert.equal(view.chips.length, 1);
  assert.equal(view.chips[0].host, "different.example");
  assert.equal(view.chips[0].mismatch, true);
  assert.equal(linkChips([{ text: "x", href: "not a url" }]).length, 0);
  assert.equal(
    linkChips([
      { text: "@vac-kam", href: "https://github.com/vac-kam" },
      { text: "581ccd4", href: "https://github.com/org/repo/commit/581ccd4" },
      { text: "unsubscribe", href: "https://github.com/notifications/unsubscribe" },
    ]).length,
    0,
  );
});

const methods = (spf, dkim, dmarc) => [
  { method: "spf", status: spf },
  { method: "dkim", status: dkim },
  { method: "dmarc", status: dmarc },
];

test("results that could not be read are said once, naming Gmail's report when that is the cause", () => {
  const prompt = (authentication) => presentResult({ ...safe, authentication }).authPrompt;
  const none = methods("unavailable", "unavailable", "unavailable");
  assert.equal(
    prompt({ source: "From Gmail", context: "unavailable", methods: none }),
    "Authentication unavailable: no single Gmail report was found for this message.",
  );
  assert.equal(
    prompt({ source: "From Gmail", context: "gmail", methods: none }),
    "Authentication results unavailable.",
  );
  assert.equal(
    prompt({ source: "From Gmail", context: "unavailable", methods: methods("pass", "unavailable", "unavailable") }),
    "Some authentication results unavailable.",
  );
  assert.equal(
    prompt({ source: "From Gmail", binding: "weak", context: "unavailable", methods: none }),
    "Imported headers are informational.",
  );
});

test("known results are stated in the summary, naming only the checks that did not pass", () => {
  const view = (result, statuses) =>
    presentResult({ ...result, authentication: { source: "From Gmail", context: "gmail", methods: statuses } });
  const passed = view(safe, methods("pass", "pass", "pass"));
  assert.equal(passed.authPrompt, "Authentication passed, but that alone does not make an email safe.");
  assert.equal(passed.authPromptRepeatsRow, true);
  assert.equal(view(safe, methods("pass", "pass", "fail")).authPrompt, "Authentication did not pass: DMARC Fail.");
  assert.equal(
    view(suspicious, methods("softfail", "pass", "permerror")).authPrompt,
    "Authentication did not pass: SPF Soft fail, DMARC Permanent error.",
  );
  assert.equal(
    view(suspicious, methods("none", "neutral", "fail")).authPrompt,
    "Authentication did not pass: SPF None, DKIM Neutral, DMARC Fail.",
  );
  // Passing checks must not read as reassurance, with or without a warning.
  for (const label of ["Safe", "Suspicious", "Likely phishing"]) {
    assert.equal(
      view({ ...suspicious, label }, methods("pass", "pass", "pass")).authPrompt,
      "Authentication passed, but that alone does not make an email safe.",
    );
  }
  // The other sentences stand on their own: the row never repeats them.
  for (const authentication of [
    null,
    { source: "From Gmail", binding: "weak", context: "gmail", methods: methods("pass", "pass", "pass") },
    { source: "From Gmail", context: "gmail", methods: methods("pass", "unavailable", "pass") },
  ]) {
    assert.equal(presentResult({ ...safe, authentication }).authPromptRepeatsRow, false);
  }
  assert.equal(presentResult(null).authPrompt, "");
});

test("the thread rollup and toolbar badge use labels only", () => {
  assert.equal(threadRollup(["Safe"]), "");
  assert.equal(threadRollup(["Safe", "Safe", "Suspicious"]), "1 suspicious");
  assert.equal(threadRollup(["Not checked", "Likely phishing"]), "1 likely phishing, 1 not checked");
  assert.deepEqual(badgeFor(["Safe", "Suspicious"]), { level: "suspicious" });
  assert.deepEqual(badgeFor(["Likely phishing"]), { level: "likely" });
  assert.deepEqual(badgeFor(["Safe"]), { level: "" });
  assert.deepEqual(badgeFor([]), { level: "" });
});

test("the IT summary keeps rule codes and drops finding text", () => {
  const summary = itSummary(suspicious);
  assert.match(summary, /Band: Suspicious/u);
  assert.match(summary, /link-domain-mismatch/u);
  assert.doesNotMatch(summary, /different\.example/u);
  assert.equal(itSummary(null), "");
});

test("sensitivity examples name the 15-point IP link", () => {
  assert.match(sensitivityExample("standard"), /stays below a warning/u);
  assert.match(sensitivityExample("high"), /Suspicious/u);
});

test("practice cases score the documented labels without a mailbox", () => {
  assert.equal(PRACTICE_CASES.length, 4);
  const results = runPractice("standard");
  assert.deepEqual(
    results.map(({ name, result }) => [name, result.label]),
    [
      ["Plain note", "Safe"],
      ["Mismatched link", "Suspicious"],
      ["Urgency and password request", "Suspicious"],
      ["Password request and sign-in link", "Likely phishing"],
    ],
  );
  assert.equal(analyzeMessage(PRACTICE_CASES[0].snapshot, { sensitivity: "standard", allowlist: [] }).score, 0);
});

test("an Unable to check result is never collapsible", () => {
  const view = presentResult({ status: "checked", label: "Unable to check", score: 0, findings: [], coverage: ["x"] });
  assert.equal(view.expandable, false);
  assert.equal(view.collapsed, false);
});

test("an incomplete result keeps detected attachment evidence and shows protective steps", () => {
  const result = analyzeMessage({
    sender: null,
    links: [],
    text: "The report is ready.",
    attachments: ["report.docm"],
  });
  const view = presentResult(result);
  assert.equal(view.displayLabel, "Unable to check");
  assert.equal(view.score, "");
  assert.deepEqual(
    view.groups.map(({ title }) => title),
    ["Files"],
  );
  // An unchecked message with a risky file leads with the file advice.
  assert.deepEqual(
    view.actions.map(({ id }) => id),
    ["attachment", "verify"],
  );
});

test("a Safe result whose findings are all 0 points starts collapsed and keeps them under Details", () => {
  const tracked = {
    status: "checked",
    score: 0,
    label: "Safe",
    coverage: [],
    findings: [
      {
        code: "link-tracked",
        points: 0,
        details: ["A link passes through Mailchimp click tracking (x.list-manage.com)."],
      },
    ],
  };
  const view = presentResult(tracked);
  assert.equal(view.collapsed, true);
  assert.equal(view.expandable, true);
  assert.equal(view.emptyRules, false);
  assert.deepEqual(
    view.groups.map((group) => group.title),
    ["Links"],
  );
  assert.equal(presentResult({ ...tracked, coverage: ["1 link destination could not be checked."] }).collapsed, true);
  const scored = {
    ...tracked,
    score: 15,
    findings: [...tracked.findings, { code: "link-ip-address", points: 15, details: ["x"] }],
  };
  assert.equal(presentResult(scored).collapsed, true);
});

const LIKELY_EXAMPLE = {
  sender: { name: "PayPal Support", address: "alerts@mail-secure.example" },
  text: "Dear customer, Your account will be suspended. Act within 24 hours. Please verify your password now. paypal.com Sign in to PayPal Help centre",
  links: [
    { text: "paypal.com", href: "https://evil-site.example/login" },
    { text: "Sign in to PayPal", href: "https://signin.other.example/login" },
    { text: "Help centre", href: "https://www.paypal.com/help" },
  ],
  attachments: [],
};

test("a long warning folds findings under 10 points into one line and keeps the rest", () => {
  const result = analyzeMessage(LIKELY_EXAMPLE);
  assert.equal(result.label, "Likely phishing");
  assert.ok(result.findings.length > 4);
  const view = presentResult(result);
  const shown = view.groups.flatMap(({ items }) => items);
  const weak = result.findings.filter(({ points }) => points < 10);
  assert.ok(weak.length >= 2);
  assert.equal(view.weak.count, weak.length);
  assert.equal(
    view.weak.points,
    weak.reduce((total, { points }) => total + points, 0),
  );
  assert.ok(view.weak.names.includes("generic greeting") && view.weak.names.includes("urgent wording"));
  assert.ok(
    shown.every(({ points }) => points >= 10),
    "no strong finding is folded",
  );
  assert.equal(shown.length + weak.length, result.findings.length, "nothing is lost");
});

test("four findings or fewer, or a low-risk result, are never folded", () => {
  const low = presentResult({
    status: "checked",
    label: "Safe",
    score: 9,
    findings: Array.from({ length: 6 }, () => ({ code: "content-greeting", points: 1, details: ["x"] })),
  });
  assert.equal(low.weak, null);
  const few = presentResult({
    status: "checked",
    label: "Suspicious",
    score: 40,
    findings: [
      { code: "content-greeting", points: 3, details: ["a"] },
      { code: "content-urgency", points: 8, details: ["b"] },
      { code: "link-ip-address", points: 30, details: ["c"] },
      { code: "content-sensitive-request", points: 20, details: ["d"] },
    ],
  });
  assert.equal(few.weak, null);
  assert.equal(few.groups.flatMap(({ items }) => items).length, 4);
});

test("the Why line uses the two highest-scoring findings' own detail strings, only for warnings", () => {
  const result = analyzeMessage(LIKELY_EXAMPLE);
  const top = [...result.findings].sort((a, b) => b.points - a.points).slice(0, 2);
  assert.deepEqual(
    presentResult(result).why.map(({ text }) => text),
    top.map(({ details }) => details[0]),
  );
  assert.deepEqual(
    presentResult({
      status: "checked",
      label: "Safe",
      score: 3,
      findings: [{ code: "content-greeting", points: 3, details: ["a"] }],
    }).why,
    [],
  );
});

test("every finding code has a short name for the folded line", async () => {
  const { readdir, readFile } = await import("node:fs/promises");
  const folder = new URL("../src/detection/", import.meta.url);
  for (const name of await readdir(folder)) {
    const source = await readFile(new URL(name, folder), "utf8");
    for (const [, code] of source.matchAll(
      /["']((?:sender|link|content|attachment|header)-[a-z]+(?:-[a-z]+)*)["']/gu,
    )) {
      assert.notEqual(shortName(code), "other rule", code);
    }
  }
});

test("warnings, and only warnings, carry the reassurance line", () => {
  assert.equal(
    presentResult(suspicious).reassurance,
    "Reading this message is not the risk. Its links, attachments and replies are.",
  );
  assert.equal(presentResult(safe).reassurance, "");
});

test("a low result without the sender address, or while checks are not running, is not fully checked", () => {
  const noSender = {
    status: "checked",
    score: 0,
    label: "Safe",
    coverage: ["Sender address unavailable."],
    findings: [],
  };
  for (const [result, options] of [
    [noSender, {}],
    [safe, { healthBroken: true }],
  ]) {
    const view = presentResult(result, options);
    assert.equal(view.displayLabel, "Not fully checked");
    assert.equal(view.risk, "not-checked");
    assert.equal(view.score, "");
    assert.equal(view.collapsed, true);
    assert.equal(presentedLabel(result, options), "Unable to check");
  }
  assert.equal(
    threadRollup([presentedLabel(noSender), presentedLabel(safe)]),
    "1 unable to check",
  );
  assert.equal(presentResult(safe).displayLabel, "No strong warning signs");
  // A warning keeps its warning.
  const warned = { ...suspicious, coverage: ["Sender address unavailable."] };
  assert.equal(presentResult(warned, { healthBroken: true }).displayLabel, "Suspicious");
  assert.equal(presentedLabel(warned, { healthBroken: true }), "Suspicious");
});

test("a real check without the sender address is downgraded by the sentence the check itself writes", () => {
  const result = analyzeMessage({ sender: null, links: [{ text: "Read", href: "https://shop.example" }] });
  assert.equal(result.status, "checked");
  assert.equal(result.label, "Safe");
  assert.deepEqual(result.coverage, [SENDER_UNAVAILABLE]);
  assert.equal(presentedLabel(result), "Unable to check");
  assert.equal(presentResult(result).displayLabel, "Not fully checked");
  assert.equal(SENDER_UNAVAILABLE, "Sender address unavailable.");
  assert.equal(LINKS_UNAVAILABLE, "Message links unavailable.");
});

test("a Reply-To finding is grouped with the sender; only failed checks are grouped as Authentication", () => {
  const replyTo = {
    code: "header-reply-to",
    points: 5,
    details: ["The Reply-To address differs from the From address."],
  };
  const spf = { code: "header-spf", points: 8, details: ["SPF failed."] };
  const own = { code: "sender-own-address", points: 25, details: ["The display name shows your own address."] };
  const groups = (findings) =>
    presentResult(
      { status: "checked", score: 30, label: "Suspicious", coverage: [], findings },
      { sensitivity: "standard" },
    ).groups.map(({ id, title, items }) => [id, title, items.map(({ code }) => code)]);
  assert.deepEqual(groups([replyTo]), [["sender", "Sender", ["header-reply-to"]]]);
  assert.deepEqual(groups([replyTo, spf, own]), [
    ["sender", "Sender", ["header-reply-to", "sender-own-address"]],
    ["authentication", "Authentication", ["header-spf"]],
  ]);
});

test("checks that passed only for another organisation's domain are named in the summary sentence", () => {
  const finding = {
    code: "header-other-domain",
    points: 0,
    details: ["SPF and DKIM passed for campaigns.example and campaignapp.example, not for shop.example."],
    domains: ["campaigns.example", "campaignapp.example"],
    fromDomain: "shop.example",
  };
  const view = (statuses, result = safe) =>
    presentResult({
      ...result,
      findings: [...result.findings, finding],
      authentication: { source: "From Gmail", binding: "strong", context: "gmail", methods: statuses },
    });
  const sentence = "Authentication passed for campaigns.example and campaignapp.example, not for shop.example.";
  // It wins over the results sentence and over "Some authentication results unavailable."
  for (const statuses of [methods("pass", "pass", "unavailable"), methods("pass", "pass", "fail")]) {
    const shown = view(statuses);
    assert.equal(shown.authPrompt, sentence);
    assert.equal(shown.authPromptRepeatsRow, false);
  }
  assert.equal(view(methods("pass", "pass", "none"), suspicious).authPrompt, sentence);
  // A zero-point fact: the label stays quiet, collapsed, with a Details button, and it gives no advice.
  const quiet = view(methods("pass", "pass", "unavailable"));
  assert.equal(quiet.displayLabel, "No strong warning signs");
  assert.equal(quiet.collapsed, true);
  assert.equal(quiet.expandable, true);
  assert.equal(quiet.emptyRules, false);
  assert.deepEqual(quiet.actions, []);
  assert.deepEqual(
    quiet.groups.map(({ title }) => title),
    ["Authentication"],
  );
  assert.equal(quiet.groups[0].items[0].why, whyFor("header-other-domain"));
  assert.match(whyFor("header-other-domain"), /“via”/u);
  assert.equal(shortName("header-other-domain"), "passed for another domain");
});
