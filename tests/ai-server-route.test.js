import assert from "node:assert/strict";
import test from "node:test";
import { ADDRESS_ROUTE_TIMEOUT_MS, extractJsonObject, requestOpinion } from "../src/ai/opinion.js";
import { TRANSPORTS } from "../src/ai/address.js";

const signals = { findings: [] };
const accept = () => true;
const LOCAL = "http://127.0.0.1:11434/v1";
const OWN = "https://llm.example.test/v1";
const OPINION = { verdict: "suspicious", reason: "The sender is new.", evidence: [] };
const OPINION_TEXT = JSON.stringify(OPINION);
const MODEL = "hf.co/org/model:Q4_K_M";

const answer = (content, extra = {}) => Response.json({ choices: [{ message: { content, ...extra } }] });

function recorder(...replies) {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    const next = replies[Math.min(calls.length - 1, replies.length - 1)];
    return typeof next === "function" ? next(init) : next;
  };
  return { calls, fetcher };
}

function ask(fetcher, options = {}, token = "") {
  return requestOpinion(signals, token, {
    providerId: "local",
    modelId: MODEL,
    address: LOCAL,
    transport: TRANSPORTS.thisComputer,
    validate: accept,
    fetcher,
    ...options,
  });
}

async function failureOf(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  return assert.fail("the review should fail");
}

test("the request goes to the chat-completions path with the six fixed body keys", async () => {
  const { calls, fetcher } = recorder(answer(OPINION_TEXT));
  assert.deepEqual(await ask(fetcher), OPINION);
  const [{ url, init, body }] = calls;
  assert.equal(url, LOCAL + "/chat/completions");
  assert.deepEqual(Object.keys(body), ["model", "messages", "stream", "max_tokens", "temperature", "response_format"]);
  assert.equal(body.model, MODEL);
  assert.equal(body.stream, false);
  assert.equal(body.max_tokens, 2048);
  assert.equal(body.temperature, 0);
  assert.equal(body.response_format.type, "json_schema");
  assert.equal(init.redirect, "error");
  assert.equal(init.credentials, "omit");
  assert.equal(init.method, "POST");
});

test("no Authorization header without a key, a Bearer header with one on https and this computer", async () => {
  const none = recorder(answer(OPINION_TEXT));
  await ask(none.fetcher, {}, "");
  assert.equal(Object.hasOwn(none.calls[0].init.headers, "Authorization"), false);
  for (const [transport, address] of [
    [TRANSPORTS.https, OWN],
    [TRANSPORTS.thisComputer, LOCAL],
  ]) {
    const { calls, fetcher } = recorder(answer(OPINION_TEXT));
    await ask(fetcher, { providerId: "own", address, transport }, "k");
    assert.equal(calls[0].init.headers.Authorization, "Bearer k");
  }
});

test("a key over plain http is refused before anything is sent", async () => {
  const { calls, fetcher } = recorder(answer(OPINION_TEXT));
  const error = await failureOf(
    ask(fetcher, { providerId: "own", address: "http://192.168.1.5/v1", transport: TRANSPORTS.plainHttp }, "k"),
  );
  assert.equal(error.kind, "unsupported-model");
  assert.equal(calls.length, 0);
});

test("a 400 that names json_schema is retried once with json_object", async () => {
  const refusal = Response.json({ error: "response_format json_schema not supported" }, { status: 400 });
  const { calls, fetcher } = recorder(refusal, answer(OPINION_TEXT));
  assert.deepEqual(await ask(fetcher), OPINION);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].body.response_format, { type: "json_object" });
});

test("a 400 that does not name the format is not retried", async () => {
  const { calls, fetcher } = recorder(Response.json({ error: "context too long" }, { status: 400 }));
  const error = await failureOf(ask(fetcher));
  assert.equal(error.kind, "bad-request");
  assert.equal(calls.length, 1);
});

test("the answer is found inside think blocks, fences, surrounding text and beside a reasoning field", async () => {
  const contents = [
    "<think>x {not json}</think>" + OPINION_TEXT,
    "```json\n" + OPINION_TEXT + "\n```",
    "Here is my answer: " + OPINION_TEXT + " Hope it helps.",
  ];
  for (const content of contents) {
    assert.deepEqual(await ask(recorder(answer(content)).fetcher), OPINION, content);
  }
  const withReasoning = answer(OPINION_TEXT, { reasoning: "thinking out loud" });
  assert.deepEqual(await ask(recorder(withReasoning).fetcher), OPINION);
});

test("an answer with no JSON is an unreadable result", async () => {
  const error = await failureOf(ask(recorder(answer("no json here")).fetcher));
  assert.equal(error.kind, "unreadable-result");
});

test("extractJsonObject returns the first balanced object, aware of strings, or null", () => {
  assert.equal(extractJsonObject('a {"x":"}"} b {"y":1}'), '{"x":"}"}');
  assert.equal(extractJsonObject('<think>{</think>{"a":{"b":1}}'), '{"a":{"b":1}}');
  assert.equal(extractJsonObject('{"a":'), null);
  assert.equal(extractJsonObject("none"), null);
});

test("a network error is server-unreachable with route-specific text", async () => {
  const down = async () => {
    throw new TypeError("Failed to fetch");
  };
  const local = await failureOf(ask(down));
  assert.equal(local.kind, "server-unreachable");
  assert.equal(
    local.message,
    `Nothing answered at ${LOCAL}. Check that your model app is running and the port is right. If it is, update Chrome.`,
  );
  const own = await failureOf(ask(down, { providerId: "own", address: OWN, transport: TRANSPORTS.https }));
  assert.equal(
    own.message,
    "Couldn't reach llm.example.test. Check the address and your network. An https server needs a certificate Chrome trusts.",
  );
});

test("403 is server-refused, 404 is model-missing, 401 is the server key text", async () => {
  const status = (code) => recorder(new Response("", { status: code })).fetcher;
  const local = await failureOf(ask(status(403)));
  assert.equal(local.kind, "server-refused");
  assert.equal(local.message, "The model app refused the extension. In Settings, follow the steps to allow it.");
  const own = await failureOf(ask(status(403), { providerId: "own", address: OWN, transport: TRANSPORTS.https }));
  assert.equal(
    own.message,
    "The server refused the request (HTTP 403). Check the key and the server's allowed origins.",
  );
  const missing = await failureOf(ask(status(404)));
  assert.equal(missing.kind, "model-missing");
  assert.equal(
    missing.message,
    `The server has no model ${MODEL} at ${LOCAL}. Check the model name, and that the address ends where the API starts (often /v1).`,
  );
  const noKey = await failureOf(ask(status(401)));
  assert.equal(noKey.kind, "authentication");
  assert.equal(noKey.message, "The server needs a key. Add it in Settings.");
  const key = await failureOf(ask(status(401), {}, "sent-key"));
  assert.equal(key.kind, "authentication");
  assert.equal(key.message, "The server did not accept the key. Check the key in Settings.");
});

test("hitting the time limit is slow-model, not timeout", async () => {
  const hang = (init) =>
    new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason)));
  const error = await failureOf(ask(recorder(hang).fetcher, { timeoutMs: 20 }));
  assert.equal(error.kind, "slow-model");
  assert.equal(
    error.message,
    "The model took longer than 2 minutes. Large models can be slow the first time. Try again.",
  );
});

test("the address is re-checked: a malformed address, a mismatched transport or a missing transport sends nothing", async () => {
  const cases = [
    { address: "not a url", transport: TRANSPORTS.thisComputer, token: "" },
    { providerId: "own", address: OWN, transport: TRANSPORTS.thisComputer, token: "k" },
    { address: LOCAL, transport: undefined, token: "k" },
  ];
  for (const { token, ...options } of cases) {
    const { calls, fetcher } = recorder(answer(OPINION_TEXT));
    const error = await failureOf(ask(fetcher, options, token));
    assert.equal(error.kind, "unsupported-model", JSON.stringify(options));
    assert.equal(calls.length, 0);
  }
});

test("the time limits are pinned: 2 minutes for an address route, 18 seconds for a cloud route", async () => {
  assert.equal(ADDRESS_ROUTE_TIMEOUT_MS, 120000);
  const timeouts = [];
  const spy = (_url, init) => {
    timeouts.push(init.signal);
    return answer(OPINION_TEXT);
  };
  const realTimeout = AbortSignal.timeout;
  const requested = [];
  AbortSignal.timeout = (ms) => {
    requested.push(ms);
    return realTimeout.call(AbortSignal, ms);
  };
  try {
    await ask(spy);
    await requestOpinion(signals, "t", {
      providerId: "openrouter",
      modelId: "gpt-6-luna",
      validate: accept,
      fetcher: async () => Response.json({ choices: [{ message: { content: OPINION_TEXT } }] }),
    });
  } finally {
    AbortSignal.timeout = realTimeout;
  }
  assert.deepEqual(requested, [120000, 18000]);
});

test("extractJsonObject handles an escaped quote and a brace inside a string", () => {
  const object = '{"reason":"he said \\"}\\" here","verdict":"safe"}';
  assert.equal(extractJsonObject("Sure: " + object + " done"), object);
});

// Gmail's page can read the panel, so a failure shown there never names the address or host.
test("in Gmail a failure carries no address or host", async () => {
  const down = async () => {
    throw new TypeError("Failed to fetch");
  };
  const status = (code) => recorder(new Response("", { status: code })).fetcher;
  const own = { providerId: "own", address: OWN, transport: TRANSPORTS.https, isInGmail: true };
  const local = await failureOf(ask(down, { isInGmail: true }));
  assert.equal(
    local.message,
    "Nothing answered from the app on this computer. Check that your model app is running and the port is right. If it is, update Chrome.",
  );
  const unreachable = await failureOf(ask(down, own));
  assert.equal(
    unreachable.message,
    "Couldn't reach your own server. Check the address in Settings and your network. An https server needs a certificate Chrome trusts.",
  );
  const missing = await failureOf(ask(status(404), { isInGmail: true }));
  assert.equal(
    missing.message,
    `The server has no model ${MODEL}. Check the model name in Settings, and that the address ends where the API starts (often /v1).`,
  );
  const ownMissing = await failureOf(ask(status(404), own));
  for (const error of [local, unreachable, missing, ownMissing]) {
    assert.ok(!error.message.includes("127.0.0.1"), error.message);
    assert.ok(!error.message.includes("llm.example.test"), error.message);
    assert.ok(!error.message.includes("11434"), error.message);
  }
});
