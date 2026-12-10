import assert from "node:assert/strict";
import test from "node:test";
import {
  CHECK_RESULTS,
  CHECK_TIMEOUT_MS,
  checkCredential,
  checkResultOf,
  credentialChecks,
  credentialNotAccepted,
} from "../src/ai/credential-check.js";
import { CLOUD_PROVIDER_IDS, providerPermission, providers } from "../src/ai/providers.js";
import { CHECK_STEPS, presentCredentialCheck } from "../src/session/settings.js";

test("every provider has a check on its own host permission", () => {
  assert.deepEqual(Object.keys(credentialChecks), CLOUD_PROVIDER_IDS);
  assert.deepEqual(Object.keys(providers), [...CLOUD_PROVIDER_IDS, "local", "own"]);
  assert.equal(credentialChecks.openrouter.url, "https://openrouter.ai/api/v1/key");
  assert.equal(credentialChecks.openai.url, "https://api.openai.com/v1/models");
  assert.equal(credentialChecks.anthropic.url, "https://api.anthropic.com/v1/models");
  for (const [id, { url }] of Object.entries(credentialChecks)) {
    const held = providerPermission(providers[id]).origins[0].slice(0, -2);
    assert.equal(new URL(url).origin, held, id);
  }
});

test("checkResultOf: each provider's HTTP outcome gives one result, and only 401 rejects", () => {
  const rows = [
    // status, result
    [200, "accepted"],
    [204, "accepted"],
    [401, "rejected"],
    [403, "unknown"],
    [400, "unknown"],
    [404, "unknown"],
    [408, "unknown"],
    [429, "unknown"],
    [500, "unknown"],
    [502, "unknown"],
    [503, "unknown"],
    [301, "unknown"],
    [0, "unknown"],
    [undefined, "unknown"],
    [null, "unknown"],
  ];
  for (const provider of Object.keys(credentialChecks)) {
    for (const [status, result] of rows) assert.equal(checkResultOf(provider, status), result, `${provider} ${status}`);
  }
  assert.equal(checkResultOf("other", 200), "unknown");
  assert.equal(checkResultOf("other", 401), "unknown");
  for (const [, result] of rows) assert.ok(CHECK_RESULTS.includes(result));
});

// A Response whose body throws if anything reads it; cancelling it is allowed and counted.
function unreadable(status) {
  const reads = [];
  const body = {
    cancelled: 0,
    cancel() {
      this.cancelled++;
      return Promise.resolve();
    },
    getReader() {
      reads.push("getReader");
      throw new Error("the body was read");
    },
  };
  const read = (name) => () => {
    reads.push(name);
    throw new Error("the body was read");
  };
  return {
    reads,
    body,
    response: {
      status,
      ok: status >= 200 && status < 300,
      body,
      json: read("json"),
      text: read("text"),
      arrayBuffer: read("arrayBuffer"),
      blob: read("blob"),
      formData: read("formData"),
      clone: read("clone"),
    },
  };
}

test("checkCredential sends only the bearer credential, with no cookies, referrer or body, and never reads the reply", async () => {
  for (const [provider, status, result] of [
    ["openrouter", 200, "accepted"],
    ["openrouter", 401, "rejected"],
    ["openai", 200, "accepted"],
    ["openai", 401, "rejected"],
    ["openai", 403, "unknown"],
    ["openrouter", 429, "unknown"],
    ["openrouter", 503, "unknown"],
  ]) {
    const calls = [];
    const fake = unreadable(status);
    const outcome = await checkCredential(provider, "fixture_token_1234567890", {
      fetcher: async (url, init) => {
        calls.push({ url, init });
        return fake.response;
      },
    });
    assert.equal(outcome, result, `${provider} ${status}`);
    assert.deepEqual(fake.reads, [], "the body is never read");
    assert.equal(fake.body.cancelled, 1, "the body is cancelled unread");
    assert.equal(calls.length, 1);
    const [{ url, init }] = calls;
    assert.equal(url, credentialChecks[provider].url);
    assert.equal(init.method, "GET");
    assert.deepEqual(init.headers, { Authorization: "Bearer fixture_token_1234567890" });
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    assert.equal(init.referrer, "");
    assert.equal(init.referrerPolicy, "no-referrer");
    assert.equal(init.body, undefined);
    assert.ok(init.signal instanceof AbortSignal);
  }
});

test("checkCredential: a network error, a timeout or a body that cannot be cancelled is unknown or ignored, never thrown", async () => {
  assert.equal(
    await checkCredential("openrouter", "fixture_token_1234567890", {
      fetcher: async () => {
        throw new TypeError("Failed to fetch");
      },
    }),
    "unknown",
  );
  const started = Date.now();
  assert.equal(
    await checkCredential("openrouter", "fixture_token_1234567890", {
      timeoutMs: 30,
      fetcher: (_url, { signal }) =>
        new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
    }),
    "unknown",
  );
  assert.ok(Date.now() - started < 2000);
  assert.equal(CHECK_TIMEOUT_MS, 8000);
  const fake = unreadable(200);
  fake.body.cancel = () => {
    throw new Error("locked");
  };
  assert.equal(await checkCredential("openrouter", "t", { fetcher: async () => fake.response }), "accepted");
  assert.equal(
    await checkCredential("openrouter", "t", { fetcher: async () => ({ status: 401, body: null }) }),
    "rejected",
  );
  assert.equal(await checkCredential("nope", "t", { fetcher: async () => assert.fail("no request") }), "unknown");
});

test("presentCredentialCheck: each step gives one status line and tone", () => {
  const names = { providerName: "OpenRouter", credential: "OpenRouter API key" };
  const rows = [
    // step, message, kind
    ["none", "", ""],
    ["checking", "Checking the OpenRouter API key…", "loading"],
    ["accepted", "OpenRouter accepted the OpenRouter API key.", "success"],
    [
      "rejected",
      "Your OpenRouter API key was not accepted. It may have expired or been revoked. Create a new one and save it in Settings.",
      "error",
    ],
    [
      "unknown",
      "Couldn’t check the OpenRouter API key right now. It may still work. Reload this page to check again.",
      "",
    ],
  ];
  assert.deepEqual(
    rows.map(([step]) => step),
    CHECK_STEPS,
  );
  for (const [step, message, kind] of rows) {
    const view = presentCredentialCheck(step, names);
    assert.deepEqual([view.message, view.kind, view.credentialRejected], [message, kind, step === "rejected"], step);
  }
  assert.throws(() => presentCredentialCheck("expired", names), /Unknown credential check step/u);
});

test("presentCredentialCheck: only a rejection is an error, and the rejection reads as a failed review does", () => {
  for (const [id, provider] of Object.entries(providers)) {
    const names = { providerName: provider.name, credential: provider.credential };
    for (const step of CHECK_STEPS) {
      const view = presentCredentialCheck(step, names);
      assert.equal(view.kind === "error", step === "rejected", `${id} ${step}`);
    }
    assert.equal(presentCredentialCheck("unknown", names).kind, "", "unknown is neutral, never a failure");
    assert.equal(presentCredentialCheck("rejected", names).message, credentialNotAccepted(provider.credential));
    assert.match(presentCredentialCheck("accepted", names).message, new RegExp(`^${provider.name} accepted the `, "u"));
  }
  assert.equal(
    presentCredentialCheck("accepted", { providerName: "OpenAI", credential: "OpenAI API key" }).message,
    "OpenAI accepted the OpenAI API key.",
  );
});
