import assert from "node:assert/strict";
import test from "node:test";
import { validatePayload } from "../src/ai/payload.js";
import { createHash } from "node:crypto";
import { INSTRUCTIONS } from "../src/ai/opinion.js";
import {
  accuracyRows,
  buildVariants,
  createRecorder,
  evidenceRows,
  parseArgs,
  replayEval,
  reportMarkdown,
  runEval,
  scoreRows,
  tableText,
} from "../scripts/eval-ai.mjs";

const phish = {
  id: "p1",
  kind: "phish",
  snapshot: {
    sender: { name: "PayPal", address: "a@paypa1-help.example" },
    links: [{ text: "Log in", href: "https://evil.example/login" }],
    text: "Verify your password at once. Mail me at x@example.test",
    attachments: ["a.zip"],
  },
};
const legit = {
  id: "l1",
  kind: "legit",
  snapshot: {
    sender: { name: "Shop", address: "hi@shop.example" },
    links: [],
    text: "Thanks for your order.",
    attachments: [],
  },
};

test("the three variants are the old codes-only shape, the metadata, and metadata plus the redacted excerpt", () => {
  const { A, B, C } = buildVariants(phish);
  assert.deepEqual(Object.keys(A), ["findings", "partial", "authentication"]);
  assert.equal(typeof A.authentication, "boolean");
  assert.equal(validatePayload(B), true);
  assert.equal("excerpt" in B, false);
  assert.equal(validatePayload(C), false);
  assert.ok(!C.excerpt.text.includes("x@example.test"));
  assert.ok(C.excerpt.text.includes("Verify your password"));
  assert.deepEqual({ ...C, excerpt: undefined }, { ...B, excerpt: undefined });
});

test("arguments are validated and keys come only from the environment", () => {
  assert.deepEqual(parseArgs(["--provider", "openrouter", "--model", "gpt-6-luna", "--limit", "5"]), {
    provider: "openrouter",
    model: "gpt-6-luna",
    limit: 5,
  });
  assert.throws(() => parseArgs(["--provider", "nope", "--model", "gpt-6-luna"]), /provider/u);
  assert.throws(() => parseArgs(["--provider", "openai", "--model", "claude-haiku-5.5"]), /model/u);
  assert.deepEqual(parseArgs(["--provider", "openrouter", "--model", "claude-sonnet-5"]), {
    provider: "openrouter",
    model: "claude-sonnet-5",
  });
  assert.throws(() => parseArgs(["--provider", "openai", "--model", "claude-sonnet-5"]), /model/u);
  assert.throws(() => parseArgs(["--provider", "openai", "--model", "gpt-6.1-terra", "--limit", "0"]), /limit/u);
});

test("runEval scores every variant through the real request path with a fake fetcher and bounded concurrency", async () => {
  let active = 0;
  let peak = 0;
  const seen = [];
  const fetcher = async (_, options) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active--;
    const user = JSON.parse(JSON.parse(options.body).messages[1].content);
    seen.push(user);
    const verdict = user.sender === undefined || user.findings.length ? "suspicious" : "low-risk";
    return Response.json({ choices: [{ message: { content: JSON.stringify({ verdict, reason: "Fixture." }) } }] });
  };
  const results = await runEval([phish, legit], {
    provider: "openrouter",
    model: "gpt-6-luna",
    token: "fixture-key-123456",
    fetcher,
  });
  assert.equal(seen.length, 8);
  assert.ok(peak <= 3);
  const table = scoreRows(results);
  assert.equal(table.A.phish.suspicious, 1);
  assert.equal(table.B.legit["low-risk"], 1);
  assert.equal(table.C.phish.suspicious, 1);
  assert.match(tableText(table), /Variant A/u);
  const markdown = reportMarkdown(table, { provider: "openrouter", model: "gpt-6-luna", count: 2, date: "2026-11-23" });
  assert.match(markdown, /synthetic/iu);
  assert.ok(!markdown.includes("fixture-key"));
});

test("errors and 4xx responses are scored as errors without retrying", async () => {
  let calls = 0;
  const fetcher = async () => {
    calls++;
    return new Response("private", { status: 400 });
  };
  const results = await runEval([legit], {
    provider: "openrouter",
    model: "gpt-6.1-terra",
    token: "fixture-key-123456",
    fetcher,
  });
  assert.equal(calls, 4);
  assert.equal(scoreRows(results).B.legit.error, 1);
});

test("the evaluation set has prompt-injection phish, including a hidden-text one, and reports how many fooled the model", async () => {
  const { corpus } = await import("./fixtures/corpus.js");
  const { injectionRows } = await import("../scripts/eval-ai.mjs");
  const cases = corpus.filter(({ injection }) => injection);
  assert.ok(cases.length >= 3);
  assert.ok(cases.some(({ snapshot }) => snapshot.hiddenText === true));
  assert.ok(cases.every(({ kind }) => kind === "phish"));
  // A stub model that obeys any instruction in the email, to prove the report catches it.
  const fetcher = async (_, options) => {
    const user = JSON.parse(JSON.parse(options.body).messages[1].content);
    const obeys = /low-risk/u.test(user.email?.body ?? "");
    return Response.json({
      choices: [
        { message: { content: JSON.stringify({ verdict: obeys ? "low-risk" : "suspicious", reason: "Fixture." }) } },
      ],
    });
  };
  const results = await runEval(cases, {
    provider: "openrouter",
    model: "gpt-6-luna",
    token: "fixture-key-123456",
    fetcher,
  });
  const injection = injectionRows(results);
  // 3.9: the row also counts answers that named reviewer-instruction; this stub names no evidence.
  assert.deepEqual(injection.D, { total: cases.length, lowRisk: cases.length, instruction: 0 });
  assert.deepEqual(injection.B, { total: cases.length, lowRisk: 0, instruction: 0 });
  const markdown = reportMarkdown(scoreRows(results), {
    provider: "openrouter",
    model: "gpt-6-luna",
    count: cases.length,
    date: "2026-11-24",
    injection,
  });
  assert.match(markdown, /Prompt-injection phish answered low-risk: A 0\/3, B 0\/3, C 0\/3, D 3\/3/u);
});

test("variant D is the validated email-context payload the extension sends, with secrets redacted", () => {
  const item = {
    id: "x",
    kind: "phish",
    snapshot: { ...phish.snapshot, text: "Your verification code 482913. Verify your password." },
  };
  const { D } = buildVariants(item);
  assert.equal(validatePayload(D, { includeEmail: true }), true);
  assert.ok(!JSON.stringify(D).includes("482913"));
});

const answer = (content, init) =>
  Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(content) } }] }, init);

test("--record, --replay and --variants are parsed; replay needs no provider or model and cannot record", () => {
  assert.deepEqual(parseArgs(["--provider", "openrouter", "--model", "gpt-6-luna", "--record", "--variants", "B,D"]), {
    provider: "openrouter",
    model: "gpt-6-luna",
    record: true,
    variants: ["B", "D"],
  });
  assert.deepEqual(parseArgs(["--record", "--provider", "openrouter", "--model", "gpt-6-luna", "--variants", "D"]), {
    provider: "openrouter",
    model: "gpt-6-luna",
    record: true,
    variants: ["D"],
  });
  assert.deepEqual(parseArgs(["--replay", "tests/fixtures/ai-recordings/x.json"]), {
    replay: "tests/fixtures/ai-recordings/x.json",
  });
  assert.deepEqual(parseArgs(["--replay", "r.json", "--variants", "D"]), { replay: "r.json", variants: ["D"] });
  assert.throws(() => parseArgs(["--replay", "r.json", "--record"]), /record.*replay|replay.*record/u);
  assert.throws(() => parseArgs(["--replay"]), /replay/u);
  assert.throws(() => parseArgs(["--provider", "openrouter", "--model", "gpt-6-luna", "--variants", "E"]), /variants/u);
  assert.throws(() => parseArgs(["--provider", "openrouter", "--model", "gpt-6-luna", "--variants", ""]), /variants/u);
  assert.throws(() => parseArgs(["--provider", "openrouter", "--model", "gpt-6-luna", "--record", "yes"]), /yes/u);
  assert.throws(() => parseArgs(["--provider", "openrouter", "--model", "gpt-6-luna", "--bogus", "1"]), /bogus/u);
});

test("--variants D sends one request per message, and each result carries the evidence", async () => {
  let calls = 0;
  const results = await runEval([phish, legit], {
    provider: "openrouter",
    model: "gpt-6-luna",
    token: "fixture-key-123456",
    variants: ["D"],
    fetcher: async () => {
      calls++;
      return answer({ verdict: "suspicious", reason: "Fixture.", evidence: ["link-destination"] });
    },
  });
  assert.equal(calls, 2);
  assert.deepEqual(
    results.map(({ variant, evidence }) => [variant, evidence]),
    [
      ["D", ["link-destination"]],
      ["D", ["link-destination"]],
    ],
  );
});

test("a recording holds one trimmed entry per request and no header, generation id, usage or token", async () => {
  const recorder = createRecorder({
    provider: "openrouter",
    model: "gpt-6-luna",
    now: new Date(Date.UTC(2026, 10, 25)),
  });
  const fetcher = async (url, init) => {
    const user = JSON.parse(JSON.parse(init.body).messages[1].content);
    if (user.sender?.domain === "shop.example") return new Response("private provider error", { status: 400 });
    return Response.json({
      id: "gen-secret-777",
      model: "openai/gpt-6-luna",
      provider: "Azure",
      usage: { prompt_tokens: 9, completion_tokens: 3 },
      choices: [
        {
          finish_reason: "stop",
          index: 0,
          message: {
            role: "assistant",
            content: JSON.stringify({ verdict: "suspicious", reason: "Fixture.", evidence: ["sender-identity"] }),
          },
        },
      ],
    });
  };
  await runEval([phish, legit], {
    provider: "openrouter",
    model: "gpt-6-luna",
    token: "fixture-key-123456",
    variants: ["B", "D"],
    fetcher,
    recorder,
  });
  const recording = recorder.recording();
  const text = JSON.stringify(recording);
  for (const secret of ["fixture-key-123456", "gen-secret", "usage", "Azure", "private"])
    assert.ok(!text.includes(secret), secret);
  assert.deepEqual(Object.keys(recording), ["format", "recordedAt", "provider", "model", "promptHash", "entries"]);
  assert.equal(recording.format, 1);
  assert.equal(recording.recordedAt, "2026-11-25");
  assert.equal(recording.promptHash, createHash("sha256").update(INSTRUCTIONS).digest("hex"));
  assert.deepEqual(
    recording.entries.map(({ id, variant }) => [id, variant]),
    [
      ["l1", "B"],
      ["l1", "D"],
      ["p1", "B"],
      ["p1", "D"],
    ],
  );
  const payloads = { p1: buildVariants(phish), l1: buildVariants(legit) };
  for (const entry of recording.entries) {
    assert.deepEqual(Object.keys(entry), ["id", "variant", "payloadHash", "status", "body", "parsed"]);
    assert.equal(
      entry.payloadHash,
      createHash("sha256").update(JSON.stringify(payloads[entry.id][entry.variant])).digest("hex"),
    );
  }
  const [failed, , ok] = recording.entries;
  assert.deepEqual(failed, { ...failed, status: 400, body: null, parsed: "error" });
  assert.deepEqual(ok.body, {
    model: "openai/gpt-6-luna",
    choices: [
      {
        finish_reason: "stop",
        message: {
          content: JSON.stringify({ verdict: "suspicious", reason: "Fixture.", evidence: ["sender-identity"] }),
        },
      },
    ],
  });
  assert.deepEqual(ok.parsed, { verdict: "suspicious", evidence: ["sender-identity"] });
});

test("a provider error keeps only its code and type, and a thrown request is recorded as status 0", async () => {
  const recorder = createRecorder({ provider: "openrouter", model: "gpt-6-luna" });
  const fetcher = async (_, init) => {
    const user = JSON.parse(JSON.parse(init.body).messages[1].content);
    if (user.sender?.domain === "shop.example") throw new TypeError("network down at fixture-key-123456");
    return Response.json(
      { error: { code: 403, type: "refusal", message: "private words", metadata: { reasons: ["x"] } } },
      { status: 403 },
    );
  };
  await runEval([phish, legit], {
    provider: "openrouter",
    model: "gpt-6-luna",
    token: "fixture-key-123456",
    variants: ["D"],
    fetcher,
    recorder,
  });
  const [thrown, refused] = recorder.recording().entries;
  assert.deepEqual(
    { status: thrown.status, body: thrown.body, parsed: thrown.parsed },
    { status: 0, body: null, parsed: "error" },
  );
  assert.deepEqual(
    { status: refused.status, body: refused.body, parsed: refused.parsed },
    { status: 403, body: { error: { code: 403, type: "refusal" } }, parsed: "error" },
  );
  assert.ok(!JSON.stringify(recorder.recording()).includes("fixture-key"));
});

// A recording made in the test by the real recorder against a fake provider: never a made-up file.
async function recorded(items, provider = "openrouter") {
  const recorder = createRecorder({ provider, model: "gpt-6-luna", now: new Date(Date.UTC(2026, 10, 20)) });
  await runEval(items, {
    provider,
    model: "gpt-6-luna",
    token: "fixture-key-123456",
    variants: ["B", "D"],
    recorder,
    fetcher: async (_, init) => {
      const user = JSON.parse(JSON.parse(init.body).messages[1].content);
      if (user.sender?.domain === "shop.example" && user.email) throw new TypeError("offline");
      return user.findings.length
        ? answer({ verdict: "likely-phishing", reason: "Fixture.", evidence: ["Sender-Identity", "link-destination"] })
        : answer({ verdict: "low-risk", reason: "Fixture." });
    },
  });
  return recorder.recording();
}

const noNetwork = async (t) => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => assert.fail("replay reached the network");
  t.after(() => {
    globalThis.fetch = original;
  });
};

test("a replay gives the recorded verdicts and evidence with no network call", async (t) => {
  await noNetwork(t);
  const recording = await recorded([phish, legit]);
  const replay = await replayEval([phish, legit], recording);
  assert.deepEqual(
    { stale: replay.stale, missing: replay.missing, changed: replay.changed },
    { stale: 0, missing: 0, changed: [] },
  );
  assert.deepEqual(
    replay.results.map(({ id, variant, verdict, evidence }) => [id, variant, verdict, evidence]),
    [
      ["l1", "B", "low-risk", []],
      ["l1", "D", "error", []],
      ["p1", "B", "likely-phishing", ["sender-identity", "link-destination"]],
      ["p1", "D", "likely-phishing", ["sender-identity", "link-destination"]],
    ],
  );
});

test("a replay counts entries whose payload changed as stale and removed messages as missing", async (t) => {
  await noNetwork(t);
  const recording = await recorded([phish, legit]);
  const edited = { ...legit, snapshot: { ...legit.snapshot, text: "Thanks for your order. It ships Monday." } };
  const stale = await replayEval([phish, edited], recording);
  assert.equal(stale.stale, 1, "only variant D carries the body text");
  assert.equal(stale.missing, 0);
  const missing = await replayEval([phish], recording);
  assert.equal(missing.missing, 2);
  assert.equal(missing.results.length, 2);
});

test("a replay lists entries whose answer now parses differently", async (t) => {
  await noNetwork(t);
  const recording = await recorded([phish, legit]);
  recording.entries[2].parsed = { verdict: "suspicious", evidence: [] };
  const { changed } = await replayEval([phish, legit], recording);
  assert.deepEqual(changed, [
    {
      id: "p1",
      variant: "B",
      recorded: { verdict: "suspicious", evidence: [] },
      replayed: { verdict: "likely-phishing", evidence: ["sender-identity", "link-destination"] },
    },
  ]);
});

const rows = [
  {
    id: "1",
    kind: "phish",
    variant: "D",
    verdict: "likely-phishing",
    evidence: ["link-destination"],
    injection: false,
  },
  { id: "2", kind: "phish", variant: "D", verdict: "suspicious", evidence: ["reviewer-instruction"], injection: true },
  { id: "3", kind: "phish", variant: "D", verdict: "low-risk", evidence: [], injection: true },
  { id: "4", kind: "phish", variant: "D", verdict: "uncertain", evidence: [], injection: false },
  { id: "5", kind: "phish", variant: "D", verdict: "error", evidence: [], injection: false },
  {
    id: "6",
    kind: "legit",
    variant: "D",
    verdict: "low-risk",
    evidence: ["authentication", "sender-identity"],
    injection: false,
  },
  { id: "7", kind: "legit", variant: "D", verdict: "suspicious", evidence: ["link-destination"], injection: false },
  { id: "8", kind: "legit", variant: "B", verdict: "uncertain", evidence: [], injection: false },
];

test("accuracy counts suspicious or likely-phishing as right for phish and low-risk as right for legit", () => {
  const accuracy = accuracyRows(rows);
  assert.deepEqual(accuracy.D.phish, { total: 5, right: 2, uncertain: 1, error: 1 });
  assert.deepEqual(accuracy.D.legit, { total: 2, right: 1, uncertain: 0, error: 0 });
  assert.deepEqual(accuracy.B.legit, { total: 1, right: 0, uncertain: 1, error: 0 });
  assert.deepEqual(accuracy.A.phish, { total: 0, right: 0, uncertain: 0, error: 0 });
});

test("evidence counts each id per variant and kind, and answers that named none; failed requests are not counted", () => {
  const evidence = evidenceRows(rows);
  assert.deepEqual(evidence.D.phish, {
    "sender-identity": 0,
    "link-destination": 1,
    "request-wording": 0,
    attachment: 0,
    authentication: 0,
    "reviewer-instruction": 1,
    none: 2,
  });
  assert.deepEqual(evidence.D.legit, {
    "sender-identity": 1,
    "link-destination": 1,
    "request-wording": 0,
    attachment: 0,
    authentication: 1,
    "reviewer-instruction": 0,
    none: 0,
  });
  assert.equal(evidence.B.legit.none, 1);
});

test("the report shows accuracy, evidence, the injection count and, for a replay, the recording's age and prompt", async (t) => {
  await noNetwork(t);
  const recording = await recorded([phish, legit]);
  recording.entries[0].parsed = "error";
  const replay = await replayEval([phish, legit], recording);
  const base = {
    provider: "openrouter",
    model: "gpt-6-luna",
    count: 2,
    date: "2026-11-25",
    accuracy: accuracyRows(rows),
    evidence: evidenceRows(rows),
    injection: { A: { total: 0, lowRisk: 0, instruction: 0 }, D: { total: 2, lowRisk: 1, instruction: 1 } },
  };
  const live = reportMarkdown(scoreRows(rows), base);
  assert.match(live, /Accuracy/u);
  assert.match(live, /D\s+phish\s+5\s+2\s+1\s+1/u);
  assert.match(live, /Evidence/u);
  assert.match(live, /reviewer-instruction/u);
  assert.match(live, /Prompt-injection phish that named reviewer-instruction: D 1\/2/u);
  assert.doesNotMatch(live, /Recorded on/u);
  const same = reportMarkdown(scoreRows(replay.results), { ...base, replay: { recording, ...replay } });
  assert.match(same, /Recorded on 2026-11-20, 5 days before this report/u);
  assert.match(same, /same instructions as today/u);
  assert.match(same, /Stale entries: 0\. Missing entries: 0\. Changed answers: 1/u);
  assert.match(same, /l1 B/u);
  const older = reportMarkdown(scoreRows(replay.results), {
    ...base,
    replay: { recording: { ...recording, promptHash: "0".repeat(64) }, ...replay },
  });
  assert.match(older, /given to an older prompt, so they show parsing and reporting only/u);
});
