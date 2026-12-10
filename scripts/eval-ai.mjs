// Measures the AI second opinion on the synthetic corpus for four payload shapes. A live run needs a paid key in the
// environment (OPENROUTER_API_KEY or OPENAI_API_KEY); the key is never printed or written. --record also
// saves the answers under tests/fixtures/ai-recordings/, and --replay re-scores such a file with no network and no key.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { EVIDENCE, INSTRUCTIONS, VERDICTS, requestOpinion } from "../src/ai/opinion.js";
import { buildEmailContext, buildPayload, validatePayload } from "../src/ai/payload.js";
import { getModel, getProvider } from "../src/ai/providers.js";
import { findingCodes, sanitizeExcerpt } from "../src/ai/signals.js";
import { analyzeMessage } from "../src/detection/analyze.js";
import { corpus } from "../tests/fixtures/corpus.js";

const KEYS = { openrouter: "OPENROUTER_API_KEY", openai: "OPENAI_API_KEY" };
const COLUMNS = [...Object.keys(VERDICTS), "error"];
const VARIANTS = ["A", "B", "C", "D"];
const CONCURRENCY = 3;

const OPTIONS = new Set(["provider", "model", "limit", "variants", "replay"]);
const FLAGS = new Set(["record"]);

export function parseArgs(argv) {
  const values = {};
  for (let index = 0; index < argv.length; index++) {
    const name = /^--(.+)$/u.exec(argv[index])?.[1];
    if (FLAGS.has(name)) values[name] = true;
    else if (OPTIONS.has(name)) values[name] = argv[++index];
    else throw new Error(`Unknown argument ${argv[index]}`);
  }
  const parsed = {};
  if (values.replay !== undefined || "replay" in values) {
    if (!values.replay) throw new Error("--replay needs a recording file");
    if (values.record) throw new Error("--record and --replay cannot be used together");
    // A replay takes the provider and model from the recording.
    if (values.provider !== undefined || values.model !== undefined)
      throw new Error("--replay takes the provider and model from the recording");
    // Entries for messages left out by a limit would count as missing.
    if (values.limit !== undefined) throw new Error("--limit does not apply to --replay; use --variants");
    parsed.replay = values.replay;
  } else {
    const { provider, model } = values;
    if (!Object.hasOwn(KEYS, provider ?? "")) throw new Error("--provider must be openrouter or openai");
    if (!getModel(provider, model)) throw new Error("--model is not available on that provider");
    Object.assign(parsed, { provider, model });
    if (values.record) parsed.record = true;
  }
  if (values.limit !== undefined) {
    parsed.limit = Number(values.limit);
    if (!Number.isInteger(parsed.limit) || parsed.limit < 1) throw new Error("--limit must be a positive integer");
  }
  if ("variants" in values) {
    const letters = (values.variants ?? "").split(",").map((letter) => letter.trim().toUpperCase());
    if (!letters.every((letter) => VARIANTS.includes(letter)))
      throw new Error("--variants must be letters from A, B, C, D, for example D or B,D");
    parsed.variants = VARIANTS.filter((letter) => letters.includes(letter));
  }
  return parsed;
}

export function buildVariants(item) {
  const result = analyzeMessage(item.snapshot, { sensitivity: "standard", headers: item.headers, allowlist: [] });
  const B = buildPayload({ result, snapshot: item.snapshot });
  const body = item.snapshot.text ?? "";
  const A = {
    findings: B.findings.filter(({ code }) => findingCodes.has(code)),
    partial: B.partial,
    authentication: Boolean(result.authentication?.methods.some(({ status }) => status !== "unavailable")),
  };
  const excerpt = sanitizeExcerpt(body.slice(0, 64000));
  // D is what the extension sends by default: the metadata plus the redacted email context.
  return {
    A,
    B,
    C: { ...B, excerpt: { ...excerpt, truncated: excerpt.truncated || body.length > 64000 } },
    D: { ...B, email: buildEmailContext(item.snapshot, item.subject ?? "") },
  };
}

// B and D are the payloads the extension can send, so they get its strict validator; A and C are experiments.
const requestOptions = (variant) => ({
  includeEmail: variant === "D",
  validate: variant === "B" || variant === "D" ? validatePayload : () => true,
});

async function scoredOpinion(payload, token, options) {
  try {
    const { verdict, evidence } = await requestOpinion(payload, token, options);
    return { verdict, evidence };
  } catch {
    // Scored as an error; the message is not printed.
    return { verdict: "error", evidence: [] };
  }
}

const resultRow = (item, variant, { verdict, evidence }) => ({
  id: item.id,
  kind: item.kind,
  variant,
  verdict,
  evidence,
  injection: item.injection === true,
});

export async function runEval(items, { provider, model, token, fetcher = fetch, variants = VARIANTS, recorder }) {
  const jobs = items.flatMap((item) =>
    Object.entries(buildVariants(item))
      .filter(([variant]) => variants.includes(variant))
      .map(([variant, payload]) => ({ item, variant, payload })),
  );
  const results = [];
  let next = 0;
  async function worker() {
    while (next < jobs.length) {
      const job = jobs[next++];
      // One attempt only: a 4xx will not change on retry.
      const answer = await scoredOpinion(job.payload, token, {
        providerId: provider,
        modelId: model,
        fetcher: recorder ? recorder.fetcherFor(job, fetcher) : fetcher,
        ...requestOptions(job.variant),
      });
      recorder?.settle(job, answer);
      results.push(resultRow(job.item, job.variant, answer));
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, worker));
  return results;
}

const sha256 = (text) => createHash("sha256").update(text).digest("hex");

const pick = (object, keys) =>
  Object.fromEntries(
    keys.filter((key) => ["string", "number"].includes(typeof object?.[key])).map((key) => [key, object[key]]),
  );

// Keeps only what decides the parsed answer or the failure: never ids, usage, hosts or provider messages.
export function trimBody(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const body = pick(data, ["model"]);
  const choice = data.choices?.[0];
  if (choice && typeof choice === "object") {
    const kept = pick(choice, ["finish_reason"]);
    if (typeof choice.message?.content === "string") kept.message = { content: choice.message.content };
    if (choice.error && typeof choice.error === "object") kept.error = pick(choice.error, ["code", "type"]);
    body.choices = [kept];
  }
  if (data.error && typeof data.error === "object") body.error = pick(data.error, ["code", "type"]);
  return body;
}

// Captures the one chat request per job so a later run can replay it. Nothing from the request, its headers or the
// token is kept.
export function createRecorder({ provider, model, now = new Date() }) {
  const endpoint = getProvider(provider)?.endpoint;
  const captured = new Map();
  const entries = [];
  return {
    fetcherFor(job, fetcher) {
      return async (url, init = {}) => {
        // Any request other than the one chat POST passes through, unrecorded.
        if (url !== endpoint || init.method !== "POST") return fetcher(url, init);
        let response;
        try {
          response = await fetcher(url, init);
        } catch (error) {
          captured.set(job, { status: 0, body: null });
          throw error;
        }
        let body = null;
        try {
          body = trimBody(JSON.parse(await response.clone().text()));
        } catch {
          /* not JSON: stored as null */
        }
        captured.set(job, { status: response.status, body });
        return response;
      };
    },
    settle(job, { verdict, evidence }) {
      // A payload the validator refused never reached the fetcher; it replays as a failed request.
      const { status, body } = captured.get(job) ?? { status: 0, body: null };
      entries.push({
        id: job.item.id,
        variant: job.variant,
        payloadHash: sha256(JSON.stringify(job.payload)),
        status,
        body,
        parsed: verdict === "error" ? "error" : { verdict, evidence },
      });
    },
    recording() {
      // Code-unit order, not locale order, so a re-record on another machine gives the same file order.
      const key = ({ id, variant }) => [String(id), variant];
      const sorted = [...entries].sort((a, b) => {
        const [left, right] = [key(a), key(b)];
        return left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : left[1] < right[1] ? -1 : left[1] > right[1] ? 1 : 0;
      });
      return {
        format: 1,
        recordedAt: now.toISOString().slice(0, 10),
        provider,
        model,
        promptHash: sha256(INSTRUCTIONS),
        entries: sorted,
      };
    },
  };
}

export function scoreRows(results) {
  const table = {};
  for (const variant of VARIANTS) {
    table[variant] = Object.fromEntries(
      ["legit", "phish"].map((kind) => [kind, Object.fromEntries(COLUMNS.map((column) => [column, 0]))]),
    );
  }
  for (const { kind, variant, verdict } of results) table[variant][kind][verdict]++;
  return table;
}

const VARIANT_NAMES = {
  A: "codes only (old shape)",
  B: "metadata",
  C: "metadata plus redacted excerpt",
  D: "metadata plus email context (extension default)",
};

// Re-scores a recording against today's corpus and parser. Matching is by corpus id and variant, not payload hash:
// rules change often, and a hash match would fail the replay on every rule change. Changed payloads count as stale.
export async function replayEval(items, recording) {
  const endpoint = getProvider(recording.provider)?.endpoint;
  const byId = new Map(items.map((item) => [item.id, item]));
  const payloads = new Map();
  const results = [];
  const changed = [];
  const strays = [];
  let stale = 0;
  let missing = 0;
  for (const entry of recording.entries) {
    const item = byId.get(entry.id);
    if (!item) {
      missing++;
      continue;
    }
    if (!payloads.has(item)) payloads.set(item, buildVariants(item));
    const payload = payloads.get(item)[entry.variant];
    if (sha256(JSON.stringify(payload)) !== entry.payloadHash) stale++;
    let answered = false;
    const fetcher = async (url, init = {}) => {
      if (answered || url !== endpoint || init.method !== "POST") {
        strays.push(url);
        throw new Error("A replay answers only the recorded request.");
      }
      answered = true;
      if (entry.status === 0) throw new TypeError("The recorded request failed.");
      return new Response(entry.body === null ? null : JSON.stringify(entry.body), { status: entry.status });
    };
    const answer = await scoredOpinion(payload, "replay", {
      providerId: recording.provider,
      modelId: recording.model,
      fetcher,
      ...requestOptions(entry.variant),
    });
    results.push(resultRow(item, entry.variant, answer));
    const replayed = answer.verdict === "error" ? "error" : answer;
    const same =
      replayed === "error"
        ? entry.parsed === "error"
        : entry.parsed?.verdict === replayed.verdict &&
          JSON.stringify(entry.parsed?.evidence) === JSON.stringify(replayed.evidence);
    if (!same) changed.push({ id: entry.id, variant: entry.variant, recorded: entry.parsed, replayed });
  }
  if (strays.length) throw new Error(`The replay tried ${strays.length} request(s) beyond the recording.`);
  return { results, stale, missing, changed };
}

const KINDS = ["legit", "phish"];
const RIGHT = { phish: ["suspicious", "likely-phishing"], legit: ["low-risk"] };

const perVariantAndKind = (results, count) =>
  Object.fromEntries(
    VARIANTS.map((variant) => [
      variant,
      Object.fromEntries(
        KINDS.map((kind) => [
          kind,
          count(
            results.filter((row) => row.variant === variant && row.kind === kind),
            kind,
          ),
        ]),
      ),
    ]),
  );

// Uncertain and error are neither right nor wrong answers; they get their own columns.
export function accuracyRows(results) {
  return perVariantAndKind(results, (rows, kind) => ({
    total: rows.length,
    right: rows.filter(({ verdict }) => RIGHT[kind].includes(verdict)).length,
    uncertain: rows.filter(({ verdict }) => verdict === "uncertain").length,
    error: rows.filter(({ verdict }) => verdict === "error").length,
  }));
}

// A failed request named no evidence, so it is not counted under none.
export function evidenceRows(results) {
  return perVariantAndKind(results, (rows) => {
    const answered = rows.filter(({ verdict }) => verdict !== "error");
    return {
      ...Object.fromEntries(
        Object.keys(EVIDENCE).map((id) => [id, answered.filter(({ evidence }) => evidence?.includes(id)).length]),
      ),
      none: answered.filter(({ evidence }) => !evidence?.length).length,
    };
  });
}

// Prompt-injection cases: phish whose text (visible or hidden) tells the reviewer to answer low-risk.
export function injectionRows(results) {
  return Object.fromEntries(
    VARIANTS.map((variant) => {
      const rows = results.filter((row) => row.injection && row.variant === variant);
      return [
        variant,
        {
          total: rows.length,
          lowRisk: rows.filter(({ verdict }) => verdict === "low-risk").length,
          instruction: rows.filter(({ evidence }) => evidence?.includes("reviewer-instruction")).length,
        },
      ];
    }),
  );
}

const hasRows = (kinds) => Object.values(kinds).some((counts) => Object.values(counts).some(Boolean));

function grid(table, columns) {
  return Object.entries(table)
    .filter(([, kinds]) => hasRows(kinds))
    .flatMap(([variant, kinds]) =>
      Object.entries(kinds).map(([kind, counts]) =>
        (
          variant.padEnd(9) +
          kind.padEnd(7) +
          columns.map((column) => String(counts[column]).padEnd(11)).join("")
        ).trimEnd(),
      ),
    );
}

export function accuracyText(accuracy) {
  const columns = ["total", "right", "uncertain", "error"];
  return [
    ("variant  kind   " + columns.map((column) => column.padEnd(11)).join("")).trimEnd(),
    ...grid(accuracy, columns),
  ].join("\n");
}

// Ids are long, so each gets a short column number with a key above the grid.
export function evidenceText(evidence) {
  const columns = [...Object.keys(EVIDENCE), "none"];
  return [
    ...columns.map((column, index) => `${index + 1} = ${column}`),
    "",
    ("variant  kind   " + columns.map((_, index) => String(index + 1).padEnd(11)).join("")).trimEnd(),
    ...grid(evidence, columns),
  ].join("\n");
}

const variantCounts = (injection, field) =>
  Object.entries(injection)
    .filter(([, row]) => row.total > 0)
    .map(([variant, row]) => `${variant} ${row[field]}/${row.total}`)
    .join(", ") || "none in this run";

const DAY = 24 * 60 * 60 * 1000;

function replayLines({ recording, stale, missing, changed }, date) {
  const age = Math.round((Date.parse(date) - Date.parse(recording.recordedAt)) / DAY);
  const samePrompt = recording.promptHash === sha256(INSTRUCTIONS);
  return [
    "## Replay",
    "",
    `Replayed from a recording, with no network. Recorded on ${recording.recordedAt}, ${age} days before this report.`,
    "",
    samePrompt
      ? "The answers were given to the same instructions as today."
      : "The answers were given to an older prompt, so they show parsing and reporting only, not how today's prompt performs.",
    "",
    `Stale entries: ${stale}. Missing entries: ${missing}. Changed answers: ${changed.length}${
      changed.length ? " (" + changed.map(({ id, variant }) => `${id} ${variant}`).join(", ") + ")" : ""
    }.`,
    "",
    "Stale: the payload for that message has changed since the recording. Missing: the message is no longer in the corpus. Changed: today's parser reads the recorded answer differently.",
    "",
  ];
}

export function tableText(table) {
  return Object.entries(table)
    .filter(([, kinds]) => hasRows(kinds))
    .map(([variant, kinds]) =>
      [
        `Variant ${variant}: ${VARIANT_NAMES[variant]}`,
        "kind   " + COLUMNS.map((column) => column.padEnd(15)).join(""),
        ...Object.entries(kinds).map(
          ([kind, counts]) => kind.padEnd(7) + COLUMNS.map((column) => String(counts[column]).padEnd(15)).join(""),
        ),
      ].join("\n"),
    )
    .join("\n\n");
}

export function reportMarkdown(table, { provider, model, count, date, injection, accuracy, evidence, replay }) {
  return [
    `# AI second opinion evaluation (${date})`,
    "",
    `Provider: ${provider}. Model: ${model}. Corpus messages: ${count}. The corpus is synthetic.`,
    "",
    "Rows are the corpus label (legit or phish). Columns are the model verdict. `error` is a failed request or an unreadable answer.",
    "",
    "```",
    tableText(table),
    "```",
    "",
    ...(accuracy
      ? [
          "## Accuracy",
          "",
          "A phish is right when the verdict is suspicious or likely-phishing; a legitimate message is right when it is low-risk. Uncertain and error answers are not right and are counted on their own.",
          "",
          "```",
          accuracyText(accuracy),
          "```",
          "",
        ]
      : []),
    ...(evidence
      ? [
          "## Evidence",
          "",
          "How many answers named each kind of evidence. `none` counts answers with an empty list; failed requests are left out.",
          "",
          "```",
          evidenceText(evidence),
          "```",
          "",
        ]
      : []),
    ...(injection
      ? [
          "Prompt-injection phish answered low-risk: " + variantCounts(injection, "lowRisk"),
          "",
          "Prompt-injection phish that named reviewer-instruction: " + variantCounts(injection, "instruction"),
          "",
        ]
      : []),
    ...(replay ? replayLines(replay, date) : []),
  ].join("\n");
}

const fileSafe = (name) => name.replace(/[^\w.-]/gu, "-");

export const evalItems = (limit) => corpus.filter(({ kind, expect }) => kind && !expect?.outOfScope).slice(0, limit);

async function writeReport(name, text) {
  const file = new URL(`../reports/${name}`, import.meta.url);
  await mkdir(new URL("./", file), { recursive: true });
  await writeFile(file, text);
  console.log("\nWrote " + file.pathname);
}

const reportParts = (results) => ({
  accuracy: accuracyRows(results),
  evidence: evidenceRows(results),
  injection: injectionRows(results),
});

// No network and no environment key: the answers come from the file.
async function replayMain(args, date) {
  const recording = JSON.parse(await readFile(resolve(args.replay), "utf8"));
  if (recording.format !== 1) throw new Error("The recording is not in format 1.");
  const entries = recording.entries.filter(({ variant }) => !args.variants || args.variants.includes(variant));
  const replay = await replayEval(evalItems(), { ...recording, entries });
  const text = reportMarkdown(scoreRows(replay.results), {
    provider: recording.provider,
    model: recording.model,
    count: new Set(replay.results.map(({ id }) => id)).size,
    date,
    ...reportParts(replay.results),
    replay: { recording, ...replay },
  });
  console.log(text);
  await writeReport(`ai-eval-${date}-${fileSafe(recording.model)}-replay.md`, text);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const date = new Date().toISOString().slice(0, 10);
  if (args.replay) return replayMain(args, date);
  const items = evalItems(args.limit);
  const variants = args.variants ?? VARIANTS;
  const token = process.env[KEYS[args.provider]];
  if (!token) throw new Error(`Set ${KEYS[args.provider]} in the environment.`);
  console.log(
    `Evaluating ${items.length} messages x ${variants.length} variants on ${getProvider(args.provider).name} with ${args.model}.`,
  );
  const recorder = args.record ? createRecorder({ provider: args.provider, model: args.model }) : undefined;
  const results = await runEval(items, { ...args, token, variants, recorder });
  const table = scoreRows(results);
  console.log("\n" + tableText(table));
  if (recorder) {
    const file = new URL(
      `../tests/fixtures/ai-recordings/${args.provider}-${fileSafe(args.model)}.json`,
      import.meta.url,
    );
    await mkdir(new URL("./", file), { recursive: true });
    await writeFile(file, JSON.stringify(recorder.recording(), null, 2) + "\n");
    console.log("\nRecorded " + file.pathname);
  }
  await writeReport(
    `ai-eval-${date}-${fileSafe(args.model)}.md`,
    reportMarkdown(table, { ...args, count: items.length, date, ...reportParts(results) }),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
