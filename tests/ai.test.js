import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeExcerpt } from "../src/ai/signals.js";
import { requestOpinion } from "../src/ai/opinion.js";
import { RETIRED_AI_KEYS, forgetRetiredAiChoices } from "../src/ai/settings.js";

const signals = {
  findings: [{ code: "link-domain-mismatch", count: "one" }],
  partial: true,
  authentication: { spf: "pass", dkim: "pass", dmarc: "pass" },
  sender: { domain: "example.test", claimsBrand: null },
  links: { count: 1, domains: ["example.org"], evidence: [{ shown: null, destination: "example.org", flags: [] }] },
  attachments: { types: [] },
};

// The evaluation script (npm run eval:ai) still compares a masked-excerpt payload; the extension no longer shows one.
test("sanitizeExcerpt, used by the AI evaluation, redacts identifiable strings and trims quoted and signed text", () => {
  const sample =
    "Contact person@example.test or https://example.test/a. Code: 123456. API token: private_key_42\n-- \nMy signature\nOn Tuesday, a person wrote:\nprivate reply";
  const { text } = sanitizeExcerpt(sample);
  for (const value of [
    "person@example.test",
    "https://example.test/a",
    "123456",
    "private_key_42",
    "My signature",
    "private reply",
  ]) {
    assert.ok(!text.includes(value), value);
  }
  assert.equal(sanitizeExcerpt("a".repeat(2001)).truncated, true);
});

test("the retired excerpt-preview choices are removed from local storage", async () => {
  assert.deepEqual(RETIRED_AI_KEYS, ["aiExcerptPreview", "aiExcerptSend"]);
  const removed = [];
  await forgetRetiredAiChoices({ remove: async (keys) => removed.push(keys) });
  assert.deepEqual(removed, [["aiExcerptPreview", "aiExcerptSend"]]);
});

test("OpenRouter receives the reviewed signals and returns an independently validated opinion", async () => {
  const response = {
    choices: [
      {
        finish_reason: "stop",
        message: {
          content: JSON.stringify({ verdict: "suspicious", reason: "The displayed and destination domains differ." }),
        },
      },
    ],
  };
  const result = await requestOpinion(signals, "fixture-token", {
    fetcher: async (url, options) => {
      assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
      assert.equal(options.headers.Authorization, "Bearer fixture-token");
      assert.equal(options.redirect, "error");
      const request = JSON.parse(options.body);
      assert.deepEqual(JSON.parse(request.messages[1].content), signals);
      assert.equal(request.tools, undefined);
      assert.equal(request.stream, false);
      assert.equal(request.provider.allow_fallbacks, true);
      return Response.json(response);
    },
  });
  // An answer without evidence still resolves, with an empty evidence list (3.9).
  assert.deepEqual(result, {
    verdict: "suspicious",
    reason: "The displayed and destination domains differ.",
    evidence: [],
  });
});

test("provider errors and malformed responses are reported without echoing private details", async () => {
  for (const response of [
    new Response("private provider error", { status: 401 }),
    new Response("private provider error", { status: 429 }),
    Response.json({ choices: [{ message: { content: '{"verdict":"execute","reason":"untrusted"}' } }] }),
  ]) {
    await assert.rejects(
      () => requestOpinion(signals, "fixture-token", { fetcher: async () => response }),
      (error) =>
        Boolean(error.message) &&
        !error.message.includes("private provider error") &&
        !error.message.includes("fixture-token"),
    );
  }
});

test("OpenRouter failures are told apart: policy, billing, access, and route", async () => {
  const fixtures = [
    [403, { code: 403, metadata: { reasons: ["private message excerpt"] } }, /content policy/u],
    [403, { code: 403, metadata: { error_type: "refusal" } }, /content policy/u],
    [403, { code: 403, metadata: { limit_source: "openrouter_key_limit" } }, /spending limit/u],
    [403, {}, /declined the review \(HTTP 403\)/u],
    // A 401 names its way out, so the Open AI settings recovery appears.
    [401, { code: 401 }, /OpenRouter API key was not accepted.*save it in Settings/u],
    [200, { code: 404 }, /model is unavailable/u],
  ];
  for (const [status, detail, expected] of fixtures) {
    await assert.rejects(
      requestOpinion(signals, "fixture-token", {
        fetcher: async (url, options) => {
          assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
          assert.equal(options.method, "POST");
          assert.equal(options.headers["Content-Type"], "application/json");
          assert.deepEqual(JSON.parse(JSON.parse(options.body).messages[1].content), signals);
          return Response.json({ error: { ...detail, message: "private message excerpt" } }, { status });
        },
      }),
      (error) =>
        expected.test(error.message) &&
        !error.message.includes("private message excerpt") &&
        (status !== 401 || error.recovery === "settings"),
    );
  }
  await assert.rejects(
    requestOpinion(signals, "fixture-token", {
      fetcher: async () =>
        Response.json({
          choices: [
            {
              finish_reason: "error",
              error: { code: 429, metadata: { error_type: "rate_limit_exceeded" } },
            },
          ],
        }),
    }),
    /rate-limited/u,
  );
});

test("each provider sends the selected model and credential only to its configured endpoint", async () => {
  const routes = [
    ["openrouter", "https://openrouter.ai/api/v1/chat/completions", "openai/gpt-6.1-terra"],
    ["openai", "https://api.openai.com/v1/chat/completions", "gpt-6.1-terra"],
  ];
  for (const [providerId, endpoint, model] of routes) {
    let sent;
    await requestOpinion(signals, "fixture-key", {
      providerId,
      modelId: "gpt-6.1-terra",
      fetcher: async (url, options) => {
        sent = { url, authorization: options.headers.Authorization, body: JSON.parse(options.body) };
        return Response.json({
          choices: [{ message: { content: '{"verdict":"uncertain","reason":"Limited evidence."}' } }],
        });
      },
    });
    assert.equal(sent.url, endpoint);
    assert.equal(sent.authorization, "Bearer fixture-key");
    assert.equal(sent.body.model, model);
    assert.deepEqual(JSON.parse(sent.body.messages[1].content), signals);
    if (providerId === "openai") {
      assert.equal(sent.body.store, false);
      assert.equal(sent.body.provider, undefined);
    } else {
      assert.deepEqual(sent.body.provider.only, ["azure"]);
      assert.equal(sent.body.provider.zdr, true);
      assert.equal(sent.body.provider.data_collection, "deny");
    }
  }
  const fetcher = async () => assert.fail("A request reached an unapproved provider or model");
  await assert.rejects(
    requestOpinion(signals, "fixture-key", { providerId: "https://example.test", fetcher }),
    /supported/u,
  );
  await assert.rejects(requestOpinion(signals, "fixture-key", { modelId: "openrouter/auto", fetcher }), /supported/u);
});

test("a stalled API request times out and disconnect also aborts the request", async () => {
  const fetcher = async (_, { signal }) =>
    new Promise((resolve, reject) => {
      const guard = setTimeout(() => resolve(Response.json({})), 100);
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(guard);
          reject(signal.reason);
        },
        { once: true },
      );
    });
  await assert.rejects(requestOpinion(signals, "fixture-token", { fetcher, timeoutMs: 5 }), /timed out/u);
  const controller = new AbortController();
  const pending = requestOpinion(signals, "fixture-token", { fetcher, signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, /connection changed/iu);
});

test("Claude is available through OpenRouter and pins inference to its zero-retention hosts", async () => {
  for (const providerId of ["openrouter"]) {
    await requestOpinion(signals, "fixture-key", {
      providerId,
      modelId: "claude-haiku-5.5",
      fetcher: async (_, options) => {
        const body = JSON.parse(options.body);
        assert.equal(body.model, "anthropic/claude-haiku-5.5");
        assert.deepEqual(body.provider.only, ["amazon-bedrock", "google-vertex"]);
        assert.equal(body.provider.zdr, true);
        assert.equal(body.response_format.type, "json_schema");
        return Response.json({
          choices: [{ message: { content: '{"verdict":"uncertain","reason":"Limited evidence."}' } }],
        });
      },
    });
  }
  await assert.rejects(
    requestOpinion(signals, "fixture-key", {
      providerId: "openai",
      modelId: "claude-haiku-5.5",
      fetcher: async () => assert.fail("The model reached the wrong provider"),
    }),
    /supported/u,
  );
});

test("GPT-6 Luna reasons, so it gets the extended budget with hidden low-effort reasoning", async () => {
  let body;
  await requestOpinion(signals, "fixture-token", {
    modelId: "gpt-6-luna",
    fetcher: async (_, options) => {
      body = JSON.parse(options.body);
      return Response.json({
        choices: [{ message: { content: '{"verdict":"uncertain","reason":"Limited evidence."}' } }],
      });
    },
  });
  assert.equal(body.model, "openai/gpt-6-luna");
  assert.equal(body.max_completion_tokens, 800);
  assert.deepEqual(body.reasoning, { effort: "low", exclude: true });
});

test("a busy model host says so instead of a generic outage", async () => {
  await assert.rejects(
    requestOpinion(signals, "fixture-token", {
      fetcher: async () =>
        Response.json(
          {
            error: {
              code: 502,
              message: "The system is currently experiencing high demand",
              metadata: { provider_name: "Azure" },
            },
          },
          { status: 502 },
        ),
    }),
    /model host is busy.*Try again/u,
  );
});
