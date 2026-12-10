import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { OPINION_KINDS, requestOpinion } from "../src/ai/opinion.js";

const signals = { findings: [] };
const accept = () => true;
const reply = (status, error) => async () => Response.json({ error: { ...error, message: "private" } }, { status });

const ADDRESS = "http://127.0.0.1:11434/v1";
const ADDRESS_OPTIONS = { modelId: "llama3", address: ADDRESS, transport: "this-computer" };

// Every outcome of a failed review: its exact message, and its recovery with the email included and without it.
// The recovery values are the ones the wording rule gave before the failures had kinds; only the unsupported-model
// row changes, to "settings", because its text sends the user to Settings.
const HTTP_CASES = [
  {
    name: "402",
    providerId: "openrouter",
    fetcher: reply(402, {}),
    message: "OpenRouter reported a billing or spending limit. Check the provider account.",
    recovery: ["", ""],
  },
  {
    name: "a named limit source",
    fetcher: reply(403, { code: 403, metadata: { limit_source: "openrouter_key_limit" } }),
    message: "OpenRouter reported a billing or spending limit. Check the provider account.",
    recovery: ["", ""],
  },
  {
    name: "403 content policy",
    fetcher: reply(403, { code: 403, metadata: { reasons: ["x"] } }),
    message:
      "The AI service blocked this review under its content policy. If you included the email, you can retry with the summary only.",
    recovery: ["summary", ""],
  },
  {
    name: "401 other",
    providerId: "openrouter",
    fetcher: reply(401, {}),
    message:
      "Your OpenRouter API key was not accepted. It may have expired or been revoked. Create a new one and save it in Settings.",
    recovery: ["settings", "settings"],
  },
  {
    name: "403 other",
    providerId: "openrouter",
    fetcher: reply(403, {}),
    message: "OpenRouter declined the review (HTTP 403). Check model access or account restrictions with the provider.",
    recovery: ["", ""],
  },
  {
    name: "429",
    fetcher: reply(429, {}),
    message: "The AI service is rate-limited. Try again later.",
    recovery: ["", ""],
  },
  {
    name: "502",
    fetcher: reply(502, {}),
    message: "The model host is busy right now. Try again in a minute, or choose another model in Settings.",
    recovery: ["settings", "settings"],
  },
  {
    name: "529",
    fetcher: reply(529, {}),
    message: "The model host is busy right now. Try again in a minute, or choose another model in Settings.",
    recovery: ["settings", "settings"],
  },
  {
    name: "404",
    fetcher: reply(404, {}),
    message: "The selected model is unavailable on this route. Try another model in Settings.",
    recovery: ["settings", "settings"],
  },
  {
    name: "503 reported inside a 200",
    fetcher: async () => Response.json({ error: { code: 503, message: "private" } }),
    message: "The selected model is unavailable on this route. Try another model in Settings.",
    recovery: ["settings", "settings"],
  },
  {
    name: "400",
    fetcher: reply(400, {}),
    message: "OpenRouter rejected the review request (HTTP 400). Try another model in Settings.",
    recovery: ["settings", "settings"],
  },
  {
    name: "422",
    providerId: "openai",
    fetcher: reply(422, {}),
    message: "OpenAI rejected the review request (HTTP 422). Try another model in Settings.",
    recovery: ["settings", "settings"],
  },
  {
    name: "any other status",
    fetcher: reply(500, {}),
    message: "The selected AI service is unavailable. Your local check is still available.",
    recovery: ["", ""],
  },
];

// AbortSignal.timeout() does not keep Node's event loop alive: with nothing else pending, Node 22 ends the test file
// while the request still waits ("Promise resolution is still pending"). The interval holds the loop open until the
// signal fires.
const stalled = async (_, { signal }) =>
  new Promise((_resolve, reject) => {
    const hold = setInterval(() => {}, 1000);
    signal.addEventListener(
      "abort",
      () => {
        clearInterval(hold);
        reject(signal.reason);
      },
      { once: true },
    );
  });

const OTHER_CASES = [
  {
    name: "unreadable result",
    fetcher: async () => Response.json({ choices: [{ message: { content: '{"verdict":"execute"}' } }] }),
    message: "The AI service returned an unreadable result.",
    recovery: ["", ""],
  },
  {
    name: "timeout",
    fetcher: stalled,
    options: { timeoutMs: 5 },
    message: "The AI check timed out. You can review and try again.",
    recovery: ["", ""],
  },
  {
    name: "aborted",
    fetcher: stalled,
    abort: true,
    message: "AI connection changed. Open a fresh preview.",
    recovery: ["", ""],
  },
  {
    name: "aborted after an HTTP failure arrived",
    fetcher: reply(401, {}),
    abort: "before",
    message: "AI connection changed. Open a fresh preview.",
    recovery: ["", ""],
  },
  {
    name: "network",
    fetcher: async () => {
      throw new TypeError("Failed to fetch");
    },
    message: "Couldn’t reach OpenRouter. Check your connection and try again.",
    recovery: ["", ""],
  },
  {
    name: "server unreachable",
    providerId: "local",
    fetcher: async () => {
      throw new TypeError("Failed to fetch");
    },
    options: ADDRESS_OPTIONS,
    message: `Nothing answered at ${ADDRESS}. Check that your model app is running and the port is right. If it is, update Chrome.`,
    recovery: ["", ""],
  },
  {
    name: "server refused",
    providerId: "own",
    fetcher: reply(403, {}),
    options: ADDRESS_OPTIONS,
    message: "The server refused the request (HTTP 403). Check the key and the server's allowed origins.",
    recovery: ["", ""],
  },
  {
    name: "model missing",
    providerId: "local",
    fetcher: reply(404, {}),
    options: { ...ADDRESS_OPTIONS, modelId: "llama3" },
    message: `The server has no model llama3 at ${ADDRESS}. Check the model name, and that the address ends where the API starts (often /v1).`,
    recovery: ["", ""],
  },
  {
    name: "slow model",
    providerId: "local",
    fetcher: (_url, init) =>
      new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason))),
    options: { ...ADDRESS_OPTIONS, timeoutMs: 20 },
    message: "The model took longer than 2 minutes. Large models can be slow the first time. Try again.",
    recovery: ["", ""],
  },
  {
    name: "server key refused",
    providerId: "local",
    fetcher: reply(401, {}),
    options: ADDRESS_OPTIONS,
    message: "The server did not accept the key. Check the key in Settings.",
    recovery: ["settings", "settings"],
  },
  {
    name: "unsupported model",
    fetcher: async () => assert.fail("nothing is sent"),
    options: { modelId: "openrouter/auto" },
    message: "Choose a supported AI provider and model in Settings.",
    recovery: ["settings", "settings"],
  },
  {
    name: "stale preview",
    fetcher: async () => assert.fail("nothing is sent"),
    options: { validate: () => false },
    message: "The preview changed. Review the message again.",
    recovery: ["", ""],
  },
];

async function failure({ providerId = "openrouter", fetcher, options = {}, abort }, includeEmail) {
  const controller = new AbortController();
  if (abort === "before") {
    const original = fetcher;
    fetcher = async (...args) => {
      const response = await original(...args);
      controller.abort();
      return response;
    };
  }
  const pending = requestOpinion(signals, "fixture-token", {
    providerId,
    fetcher,
    validate: accept,
    includeEmail,
    signal: controller.signal,
    ...options,
  });
  if (abort === true) controller.abort();
  try {
    await pending;
  } catch (error) {
    return error;
  }
  assert.fail("the review should fail");
}

test("every failure keeps its exact message and its recovery, with and without the email", async () => {
  for (const item of [...HTTP_CASES, ...OTHER_CASES]) {
    for (const [index, includeEmail] of [true, false].entries()) {
      const error = await failure(item, includeEmail);
      assert.equal(error.message, item.message, item.name);
      assert.equal(error.recovery ?? "", item.recovery[index], `${item.name}, email ${includeEmail}`);
    }
  }
});

// Each branch has its own kind; two cases of one branch share it.
const KINDS = {
  402: "billing-limit",
  "a named limit source": "billing-limit",
  "403 content policy": "content-policy",
  "401 other": "authentication",
  "403 other": "declined",
  429: "rate-limited",
  502: "host-busy",
  529: "host-busy",
  404: "model-unavailable",
  "503 reported inside a 200": "model-unavailable",
  400: "bad-request",
  422: "bad-request",
  "any other status": "outage",
  "unreadable result": "unreadable-result",
  timeout: "timeout",
  aborted: "aborted",
  "aborted after an HTTP failure arrived": "aborted",
  network: "network",
  "unsupported model": "unsupported-model",
  "stale preview": "stale-preview",
  "server unreachable": "server-unreachable",
  "server refused": "server-refused",
  "model missing": "model-missing",
  "slow model": "slow-model",
  "server key refused": "authentication",
};

test("every failure has a fixed kind, every kind is reached, and no two branches share one", async () => {
  const reached = new Set();
  for (const item of [...HTTP_CASES, ...OTHER_CASES]) {
    for (const includeEmail of [true, false]) {
      const error = await failure(item, includeEmail);
      assert.ok(OPINION_KINDS.includes(error.kind), `${item.name}: ${error.kind}`);
      assert.equal(error.kind, KINDS[item.name], item.name);
      reached.add(error.kind);
    }
  }
  assert.deepEqual([...reached].sort(), [...OPINION_KINDS].sort());
  assert.equal(new Set(OPINION_KINDS).size, OPINION_KINDS.length);
  // failureMessage has 9 branches, requestOpinion 6 other outcomes and the address routes 4 more; each has its own kind.
  assert.equal(OPINION_KINDS.length, 9 + 6 + 4);
});

test("recovery does not depend on wording", async () => {
  const source = await readFile(new URL("../src/ai/opinion.js", import.meta.url), "utf8");
  assert.equal(source.includes("message.includes"), false);
  // The summary recovery still needs the email: it is the table's value, narrowed by the includeEmail flag only.
  const policy = HTTP_CASES.find(({ name }) => name === "403 content policy");
  assert.equal((await failure(policy, true)).recovery, "summary");
  assert.equal((await failure(policy, false)).recovery, "");
});
