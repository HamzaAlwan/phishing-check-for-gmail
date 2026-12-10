import assert from "node:assert/strict";
import test from "node:test";
import { checkCredential } from "../src/ai/credential-check.js";
import { requestOpinion, systemPrompt } from "../src/ai/opinion.js";
import { describeRoute, getProvider, providerPermission } from "../src/ai/providers.js";

const KEY = "sk-ant-fixture-key_1234567890";
const signals = {
  findings: [],
  partial: false,
  authentication: { spf: "pass", dkim: "pass", dmarc: "pass" },
  sender: { domain: "example.test", claimsBrand: null },
  links: { count: 0, domains: [], evidence: [] },
  attachments: { types: [] },
};
const ANSWER = '{"verdict":"uncertain","reason":"Limited evidence.","evidence":[]}';
const messagesReply = (overrides = {}) =>
  Response.json({
    type: "message",
    role: "assistant",
    content: [
      { type: "thinking", thinking: "" },
      { type: "text", text: ANSWER },
    ],
    stop_reason: "end_turn",
    ...overrides,
  });

const review = (fetcher, options = {}) =>
  requestOpinion(signals, KEY, { providerId: "anthropic", modelId: "claude-sonnet-5.5", fetcher, ...options });

test("Anthropic direct is described by its own name, key and host", () => {
  const provider = getProvider("anthropic");
  assert.equal(provider.label, "Anthropic direct");
  assert.equal(provider.credential, "Anthropic API key");
  assert.deepEqual(providerPermission(provider), { origins: ["https://api.anthropic.com/*"] });
  assert.equal(describeRoute("anthropic", "claude-sonnet-5.5"), "Anthropic (Claude Sonnet 5.5)");
  assert.equal(describeRoute("openai", "gpt-6-luna"), "OpenAI (GPT-6 Luna)");
});

test("an Anthropic review is one Messages request with the key in x-api-key and never as a bearer token", async () => {
  const calls = [];
  const opinion = await review(async (url, init) => {
    calls.push({ url, init });
    return messagesReply();
  });
  assert.deepEqual(opinion, { verdict: "uncertain", reason: "Limited evidence.", evidence: [] });
  assert.equal(calls.length, 1);
  const [{ url, init }] = calls;
  assert.equal(url, "https://api.anthropic.com/v1/messages");
  assert.equal(init.method, "POST");
  assert.equal(init.credentials, "omit");
  assert.equal(init.redirect, "error");
  assert.deepEqual(init.headers, {
    "Content-Type": "application/json",
    "x-api-key": KEY,
    "anthropic-version": "2026-10-21",
    "anthropic-dangerous-direct-browser-access": "true",
  });
  const body = JSON.parse(init.body);
  assert.deepEqual(Object.keys(body), ["model", "max_tokens", "system", "messages", "output_config"]);
  assert.equal(body.model, "claude-sonnet-5-5", "Anthropic's ids use hyphens");
  assert.equal(body.max_tokens, 1600);
  assert.equal(body.system, systemPrompt());
  assert.deepEqual(body.messages, [{ role: "user", content: JSON.stringify(signals) }]);
  assert.equal(body.output_config.effort, "low");
  assert.equal(body.output_config.format.type, "json_schema");
  assert.deepEqual(body.output_config.format.schema.required, ["verdict", "reason", "evidence"]);
  assert.equal(body.output_config.format.schema.additionalProperties, false);
});

test("every Claude model keeps its own id on the Anthropic route", async () => {
  for (const [modelId, sent] of [
    ["claude-haiku-5.5", "claude-haiku-5-5"],
    ["claude-opus-5.5", "claude-opus-5-5"],
    ["claude-sonnet-5", "claude-sonnet-5"],
    ["claude-opus-5", "claude-opus-5"],
    ["claude-opus-4.8", "claude-opus-4-8"],
    ["claude-sonnet-4.6", "claude-sonnet-4-6"],
  ]) {
    let body;
    await review(
      async (_, init) => {
        body = JSON.parse(init.body);
        return messagesReply();
      },
      { modelId },
    );
    assert.equal(body.model, sent);
  }
});

test("a GPT model is not offered on the Anthropic route", async () => {
  await assert.rejects(
    review(async () => assert.fail("no request"), { modelId: "gpt-6-luna" }),
    { kind: "unsupported-model" },
  );
});

test("a reply that is cut short, has no text or is not an answer is unreadable", async () => {
  for (const overrides of [
    { stop_reason: "max_tokens" },
    { content: [{ type: "thinking", thinking: "" }] },
    { content: "text" },
    { content: [{ type: "text", text: "not json" }] },
    { content: [{ type: "text", text: '{"verdict":"safe"}' }] },
  ]) {
    await assert.rejects(
      review(async () => messagesReply(overrides)),
      { kind: "unreadable-result" },
      JSON.stringify(overrides),
    );
  }
});

test("a refusal is a content-policy failure, with the summary retry only when the email was included", async () => {
  const refused = async () => messagesReply({ content: [], stop_reason: "refusal" });
  await assert.rejects(review(refused), { kind: "content-policy", recovery: "" });
  const withEmail = { ...signals, email: { subject: "Hello", sender: "a@example.test", body: "Hi" } };
  await assert.rejects(
    requestOpinion(withEmail, KEY, {
      providerId: "anthropic",
      modelId: "claude-sonnet-5.5",
      fetcher: refused,
      includeEmail: true,
      validate: () => true,
    }),
    { kind: "content-policy", recovery: "summary" },
  );
});

test("Anthropic's HTTP errors map to the same failure kinds as the other routes", async () => {
  for (const [status, type, kind] of [
    [401, "authentication_error", "authentication"],
    [402, "billing_error", "billing-limit"],
    [403, "permission_error", "declined"],
    [404, "not_found_error", "model-unavailable"],
    [400, "invalid_request_error", "bad-request"],
    [429, "rate_limit_error", "rate-limited"],
    [529, "overloaded_error", "host-busy"],
    [500, "api_error", "outage"],
  ]) {
    const failed = async () => Response.json({ type: "error", error: { type, message: "x" } }, { status });
    await assert.rejects(review(failed), { kind }, String(status));
  }
  const rejected = async () =>
    Response.json({ type: "error", error: { type: "authentication_error", message: "x" } }, { status: 401 });
  await assert.rejects(review(rejected), {
    message:
      "Your Anthropic API key was not accepted. It may have expired or been revoked. Create a new one and save it in Settings.",
    recovery: "settings",
  });
});

test("the Anthropic key check is one GET with the key in x-api-key, and only 401 rejects", async () => {
  for (const [status, result] of [
    [200, "accepted"],
    [401, "rejected"],
    [403, "unknown"],
    [529, "unknown"],
  ]) {
    const calls = [];
    const outcome = await checkCredential("anthropic", KEY, {
      fetcher: async (url, init) => {
        calls.push({ url, init });
        return { status, body: { cancel: () => Promise.resolve() } };
      },
    });
    assert.equal(outcome, result, String(status));
    const [{ url, init }] = calls;
    assert.equal(url, "https://api.anthropic.com/v1/models");
    assert.equal(init.method, "GET");
    assert.equal(init.body, undefined);
    assert.deepEqual(init.headers, {
      "x-api-key": KEY,
      "anthropic-version": "2026-10-21",
      "anthropic-dangerous-direct-browser-access": "true",
    });
  }
});

test("the other routes still send the key as a bearer token", async () => {
  let headers;
  await checkCredential("openrouter", KEY, {
    fetcher: async (_, init) => {
      headers = init.headers;
      return { status: 200, body: { cancel: () => Promise.resolve() } };
    },
  });
  assert.deepEqual(headers, { Authorization: "Bearer " + KEY });
});
