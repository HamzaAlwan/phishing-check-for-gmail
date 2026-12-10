import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_LISTED_MODELS,
  MAX_MODEL_LIST_BYTES,
  SERVER_CHECK_COPY,
  SERVER_CHECK_RESULTS,
  checkServer,
} from "../src/ai/credential-check.js";

const LOCAL = { providerId: "local", address: "http://127.0.0.1:11434", token: "", transport: "this-computer" };
const OWN_HTTPS = { providerId: "own", address: "https://models.example.com/v1", token: "sk-abc", transport: "https" };

function replying(body, status = 200) {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, init });
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return new Response(text, { status });
  };
  return { fetcher, calls };
}

const listOf = (...ids) => ({ data: ids.map((id) => ({ id })) });

test("result names and copy", () => {
  assert.deepEqual(SERVER_CHECK_RESULTS, ["connected", "no-models", "rejected", "refused", "unreachable", "unknown"]);
  assert.equal(MAX_LISTED_MODELS, 500);
  assert.equal(MAX_MODEL_LIST_BYTES, 256 * 1024);
  assert.equal(SERVER_CHECK_COPY.connected(2), "Connected. 2 models found.");
  assert.equal(SERVER_CHECK_COPY.connected(1), "Connected. 1 model found.");
  assert.equal(SERVER_CHECK_COPY.noModels, "Connected, but the server lists no models. Type a model name.");
  assert.equal(SERVER_CHECK_COPY.rejected, "The server did not accept the key.");
  assert.equal(SERVER_CHECK_COPY.refused, "The server refused the extension.");
  assert.equal(
    SERVER_CHECK_COPY.unreachable("http://127.0.0.1:11434"),
    "Nothing answered at http://127.0.0.1:11434. Start your model app, then select Check again.",
  );
});

test("200 with models gives connected and the ids", async () => {
  const { fetcher, calls } = replying(listOf("a", "b"));
  const outcome = await checkServer(LOCAL, { fetcher });
  assert.deepEqual(outcome, { result: "connected", models: ["a", "b"] });
  assert.equal(calls[0].url, "http://127.0.0.1:11434/v1/models");
  assert.equal(calls[0].init.method, "GET");
});

test("duplicates and invalid names are dropped, first-seen order kept", async () => {
  const body = {
    data: [{ id: "b" }, { id: "a" }, { id: "b" }, { id: "bad\nname" }, { id: 7 }, {}, null, { id: "" }, { id: "c" }],
  };
  const { fetcher } = replying(body);
  assert.deepEqual(await checkServer(LOCAL, { fetcher }), { result: "connected", models: ["b", "a", "c"] });
});

test("the list is capped", async () => {
  const ids = Array.from({ length: 600 }, (_, index) => "m" + index);
  const { fetcher } = replying(listOf(...ids));
  const outcome = await checkServer(LOCAL, { fetcher });
  assert.equal(outcome.models.length, 500);
  assert.equal(outcome.models[0], "m0");
});

test("a body over the byte limit gives no-models", async () => {
  const { fetcher } = replying(JSON.stringify(listOf("a")) + " ".repeat(MAX_MODEL_LIST_BYTES + 1));
  assert.deepEqual(await checkServer(LOCAL, { fetcher }), { result: "no-models", models: [] });
});

test("an empty, missing, non-array or non-JSON list gives no-models", async () => {
  for (const body of [{ data: [] }, {}, { data: "x" }, { data: { id: "a" } }, "not json", "null"]) {
    const { fetcher } = replying(body);
    assert.deepEqual(await checkServer(LOCAL, { fetcher }), { result: "no-models", models: [] }, JSON.stringify(body));
  }
});

test("statuses and errors", async () => {
  const rows = [
    [401, "rejected"],
    [403, "refused"],
    [500, "unknown"],
    [404, "unknown"],
    [429, "unknown"],
  ];
  for (const [status, result] of rows) {
    const { fetcher } = replying("{}", status);
    assert.deepEqual(await checkServer(LOCAL, { fetcher }), { result, models: [] }, String(status));
  }
  const refusing = async () => {
    throw new TypeError("Failed to fetch");
  };
  assert.deepEqual(await checkServer(LOCAL, { fetcher: refusing }), { result: "unreachable", models: [] });
  const odd = async () => {
    throw new Error("boom");
  };
  assert.deepEqual(await checkServer(LOCAL, { fetcher: odd }), { result: "unknown", models: [] });
});

test("the request sends no cookies, follows no redirect and is not cached", async () => {
  const { fetcher, calls } = replying(listOf("a"));
  await checkServer(LOCAL, { fetcher });
  assert.equal(calls[0].init.redirect, "error");
  assert.equal(calls[0].init.credentials, "omit");
  assert.equal(calls[0].init.cache, "no-store");
  assert.equal(calls[0].init.headers.Authorization, undefined);
});

test("a key goes over https and to this computer, never over plain http", async () => {
  const https = replying(listOf("a"));
  await checkServer(OWN_HTTPS, { fetcher: https.fetcher });
  assert.equal(https.calls[0].init.headers.Authorization, "Bearer sk-abc");

  const here = replying(listOf("a"));
  await checkServer({ ...LOCAL, token: "k1" }, { fetcher: here.fetcher });
  assert.equal(here.calls[0].init.headers.Authorization, "Bearer k1");

  const plain = replying(listOf("a"));
  const input = { providerId: "own", address: "http://192.168.1.20:8080", token: "sk-abc", transport: "plain-http" };
  const outcome = await checkServer(input, { fetcher: plain.fetcher });
  assert.equal(outcome.result, "connected");
  assert.equal(plain.calls[0].init.headers.Authorization, undefined);
});

test("an invalid address is not fetched", async () => {
  const { fetcher, calls } = replying(listOf("a"));
  const input = { providerId: "own", address: "ftp://nope", token: "k", transport: "https" };
  assert.deepEqual(await checkServer(input, { fetcher }), { result: "unknown", models: [] });
  assert.equal(calls.length, 0);
});

test("a transport that differs from the address is not fetched", async () => {
  const { fetcher, calls } = replying(listOf("a"));
  const input = { providerId: "own", address: "http://192.168.1.20:8080", token: "sk-abc", transport: "https" };
  assert.deepEqual(await checkServer(input, { fetcher }), { result: "unknown", models: [] });
  assert.equal(calls.length, 0);
});

const SHORT_TIMEOUT_MS = 20;

function abortError(signal) {
  return signal.reason ?? new DOMException("aborted", "AbortError");
}

test("a server that never answers before the timeout is unreachable", async () => {
  const fetcher = (url, init) =>
    new Promise((resolve, reject) => init.signal.addEventListener("abort", () => reject(abortError(init.signal))));
  assert.deepEqual(await checkServer(LOCAL, { fetcher, timeoutMs: SHORT_TIMEOUT_MS }), {
    result: "unreachable",
    models: [],
  });
});

test("a server that sends headers and then stalls is unreachable, not no-models", async () => {
  const fetcher = async (url, init) => {
    const encoder = new TextEncoder();
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('{"data":['));
        init.signal.addEventListener("abort", () => controller.error(abortError(init.signal)));
      },
    });
    return new Response(body, { status: 200 });
  };
  assert.deepEqual(await checkServer(LOCAL, { fetcher, timeoutMs: SHORT_TIMEOUT_MS }), {
    result: "unreachable",
    models: [],
  });
});

test("the byte limit counts received bytes, not the Content-Length header", async () => {
  const chunk = new TextEncoder().encode(" ".repeat(1024));
  const chunkCount = MAX_MODEL_LIST_BYTES / chunk.length + 1;
  const fetcher = async () => {
    let sent = 0;
    const body = new ReadableStream({
      pull(controller) {
        if (sent++ < chunkCount) controller.enqueue(chunk);
        else controller.close();
      },
    });
    return new Response(body, { status: 200, headers: { "Content-Length": "10" } });
  };
  assert.deepEqual(await checkServer(LOCAL, { fetcher }), { result: "no-models", models: [] });
});

test("a 200-character model name is kept and a 201-character one is dropped", async () => {
  const kept = "k".repeat(200);
  const { fetcher } = replying(listOf(kept, "d".repeat(201)));
  assert.deepEqual(await checkServer(LOCAL, { fetcher }), { result: "connected", models: [kept] });
});

test("600 entries with duplicates give 500 unique ids in first-seen order", async () => {
  const ids = [];
  for (let index = 0; index < 600; index++) ids.push("m" + index, "m" + index);
  const { fetcher } = replying(listOf(...ids));
  const { models } = await checkServer(LOCAL, { fetcher });
  assert.deepEqual(
    models,
    Array.from({ length: 500 }, (_, index) => "m" + index),
  );
});
