import assert from "node:assert/strict";
import test from "node:test";
import {
  CLOUD_PROVIDER_IDS,
  DEFAULT_MODEL,
  RECOMMENDED_MODEL,
  defaultModel,
  describeRoute,
  getModel,
  isAddressRoute,
  modelGroups,
  models,
  openRouterModels,
  providers,
  savedModel,
} from "../src/ai/providers.js";
import { requestOpinion } from "../src/ai/opinion.js";
import { checkModels } from "../scripts/check-models.mjs";

const signals = {
  findings: [],
  partial: false,
  authentication: { spf: "pass", dkim: "pass", dmarc: "pass" },
  sender: { domain: "example.test", claimsBrand: null },
  links: { count: 0, domains: [], evidence: [] },
  attachments: { types: [] },
};
const reply = () =>
  Response.json({ choices: [{ message: { content: '{"verdict":"uncertain","reason":"Limited evidence."}' } }] });

test("OpenRouter routes name the zero-retention hosts that exist for each vendor", async () => {
  assert.deepEqual(getModel("openrouter", "gpt-6-luna").hosts, ["azure"]);
  assert.deepEqual(getModel("openrouter", "claude-haiku-5.5").hosts, ["amazon-bedrock", "google-vertex"]);
  for (const [providerId, modelId, only, slug] of [
    ["openrouter", "gpt-6.1-terra", ["azure"], "openai/gpt-6.1-terra"],
    ["openrouter", "gpt-6-luna", ["azure"], "openai/gpt-6-luna"],
    ["openrouter", "claude-haiku-5.5", ["amazon-bedrock", "google-vertex"], "anthropic/claude-haiku-5.5"],
  ]) {
    let body;
    await requestOpinion(signals, "fixture-key-123456", {
      providerId,
      modelId,
      fetcher: async (_, options) => {
        body = JSON.parse(options.body);
        return reply();
      },
    });
    assert.equal(body.model, slug);
    assert.deepEqual(body.provider, {
      only,
      allow_fallbacks: true,
      require_parameters: true,
      data_collection: "deny",
      zdr: true,
    });
  }
});

// The models each route offers, in catalog order. Checked on 2026-12-10 with `npm run check:models` and OpenAI's and
// Anthropic's model lists. OpenRouter has no zero-retention host for GPT-6.2 Sol and Astra.
const ROUTED_OFFER = [
  "gpt-6-luna",
  "claude-haiku-5.5",
  "gpt-6.1-terra",
  "claude-sonnet-5.5",
  "claude-opus-5.5",
  "claude-sonnet-5",
  "gpt-6.1-sol",
  "claude-opus-5",
  "gpt-6-sol",
  "claude-opus-4.8",
  "gpt-6-astra",
  "claude-sonnet-4.6",
  "gpt-5.6-sol",
  "gpt-5.6-terra",
  "gpt-5.6-luna",
];
const OFFERED = {
  openrouter: ROUTED_OFFER,
  openai: [
    "gpt-6-luna",
    "gpt-6.1-terra",
    "gpt-6.2-sol",
    "gpt-6.2-astra",
    "gpt-6.1-sol",
    "gpt-6-sol",
    "gpt-6-astra",
    "gpt-5.6-sol",
    "gpt-5.6-terra",
    "gpt-5.6-luna",
  ],
  anthropic: [
    "claude-haiku-5.5",
    "claude-sonnet-5.5",
    "claude-opus-5.5",
    "claude-sonnet-5",
    "claude-opus-5",
    "claude-opus-4.8",
    "claude-sonnet-4.6",
  ],
};

test("each route offers its own models: OpenRouter offers Claude and GPT, OpenAI direct only GPT, Anthropic direct only Claude", () => {
  assert.equal(DEFAULT_MODEL, "gpt-6-luna");
  assert.deepEqual(Object.keys(providers), ["openrouter", "openai", "anthropic", "local", "own"]);
  assert.deepEqual(CLOUD_PROVIDER_IDS, ["openrouter", "openai", "anthropic"]);
  assert.deepEqual(models, {
    "gpt-6-luna": "GPT-6 Luna",
    "claude-haiku-5.5": "Claude Haiku 5.5",
    "gpt-6.1-terra": "GPT-6.1 Terra",
    "claude-sonnet-5.5": "Claude Sonnet 5.5",
    "gpt-6.2-sol": "GPT-6.2 Sol",
    "claude-opus-5.5": "Claude Opus 5.5",
    "gpt-6.2-astra": "GPT-6.2 Astra",
    "claude-sonnet-5": "Claude Sonnet 5",
    "gpt-6.1-sol": "GPT-6.1 Sol",
    "claude-opus-5": "Claude Opus 5",
    "gpt-6-sol": "GPT-6 Sol",
    "claude-opus-4.8": "Claude Opus 4.8",
    "gpt-6-astra": "GPT-6 Astra",
    "claude-sonnet-4.6": "Claude Sonnet 4.6",
    "gpt-5.6-sol": "GPT-5.6 Sol",
    "gpt-5.6-terra": "GPT-5.6 Terra",
    "gpt-5.6-luna": "GPT-5.6 Luna",
  });
  for (const [providerId, ids] of Object.entries(OFFERED)) {
    assert.deepEqual(
      Object.keys(models).filter((id) => getModel(providerId, id)),
      ids,
      providerId,
    );
    assert.ok(getModel(providerId, defaultModel(providerId)), providerId);
    assert.equal(savedModel(providerId, "retired-model"), defaultModel(providerId), providerId);
  }
  assert.equal(defaultModel("openrouter"), DEFAULT_MODEL);
  assert.equal(defaultModel("openai"), DEFAULT_MODEL);
  assert.equal(defaultModel("anthropic"), "claude-haiku-5.5");
  // Anthropic direct offers only Anthropic's own models.
  for (const id of OFFERED.anthropic) assert.equal(getModel("anthropic", id).vendor, "anthropic", id);
  assert.equal(getModel("anthropic", "gpt-6-luna"), null);
  // OpenAI direct offers only OpenAI's own models.
  for (const id of OFFERED.openai) assert.equal(getModel("openai", id).vendor, "openai", id);
  for (const providerId of ["openrouter", "openai"]) {
    assert.equal(getModel(providerId, "gpt-6.1-sol").vendor, "openai", providerId);
    assert.equal(getModel(providerId, "gpt-5.6-luna").vendor, "openai", providerId);
  }
  // No zero-retention host on OpenRouter: OpenAI direct only.
  for (const id of ["gpt-6.2-sol", "gpt-6.2-astra"]) {
    assert.equal(getModel("openai", id).vendor, "openai", id);
    assert.equal(getModel("openrouter", id), null, id);
  }
  assert.equal(getModel("openai", "claude-sonnet-5"), null);
  assert.deepEqual(getModel("openrouter", "claude-sonnet-5"), getModel("openrouter", "claude-sonnet-5.5"));
  // Only American models: Mistral is not offered on any route.
  for (const id of ["mistral-large-4-0", "mistral-small-2603"])
    for (const providerId of CLOUD_PROVIDER_IDS) assert.equal(getModel(providerId, id), null, providerId + " " + id);
  assert.equal(RECOMMENDED_MODEL, "claude-sonnet-5.5");
  assert.ok(getModel("openrouter", RECOMMENDED_MODEL));
  for (const id of ["gpt-5.5", "gpt-5.4", "gpt-5.4-mini", "gpt-4.1-mini", "gpt-4.1", "gpt-4o-mini", "claude-haiku-4.5"])
    assert.equal(models[id], undefined, id);
  // Gemini's only OpenRouter hosts keep data for safety review, and Claude Fable has no zero-retention host.
  for (const id of ["gemini-4-hydrogen", "claude-fable-5.2", "toString", "__proto__", ""])
    for (const providerId of CLOUD_PROVIDER_IDS) assert.equal(getModel(providerId, id), null, providerId + " " + id);
});

test("a saved model that its route no longer offers falls back to the default", () => {
  assert.equal(savedModel("openrouter", "claude-opus-5.5"), "claude-opus-5.5");
  assert.equal(savedModel("openai", "gpt-6.2-astra"), "gpt-6.2-astra");
  assert.equal(savedModel("openrouter", "gpt-6.2-astra"), DEFAULT_MODEL);
  assert.equal(savedModel("openrouter", "gpt-6.2-sol"), DEFAULT_MODEL);
  assert.equal(savedModel("anthropic", "claude-opus-4.8"), "claude-opus-4.8");
  assert.equal(savedModel("openrouter", "claude-sonnet-5"), "claude-sonnet-5");
  assert.equal(savedModel("openai", "gpt-6.1-sol"), "gpt-6.1-sol");
  assert.equal(savedModel("openai", undefined), DEFAULT_MODEL);
  for (const [providerId, modelId] of [
    ["openai", "claude-sonnet-5.5"],
    ["openai", "claude-sonnet-5"],
    ["openrouter", "mistral-large-4-0"],
    ["openrouter", "gpt-5.4-mini"],
    ["openrouter", "claude-haiku-4.5"],
    ["openai", "gemini-4-hydrogen"],
  ])
    assert.equal(savedModel(providerId, modelId), DEFAULT_MODEL, providerId + " " + modelId);
});

test("the new direct choices are sent in each route's existing format", async () => {
  for (const [providerId, modelId, url, model] of [
    ["openrouter", "claude-sonnet-5.5", "https://openrouter.ai/api/v1/chat/completions", "anthropic/claude-sonnet-5.5"],
    ["openrouter", "claude-opus-5.5", "https://openrouter.ai/api/v1/chat/completions", "anthropic/claude-opus-5.5"],
    ["openrouter", "gpt-6-sol", "https://openrouter.ai/api/v1/chat/completions", "openai/gpt-6-sol"],
    ["openrouter", "claude-opus-4.8", "https://openrouter.ai/api/v1/chat/completions", "anthropic/claude-opus-4.8"],
    ["openrouter", "claude-sonnet-5", "https://openrouter.ai/api/v1/chat/completions", "anthropic/claude-sonnet-5"],
    ["openrouter", "gpt-6.1-sol", "https://openrouter.ai/api/v1/chat/completions", "openai/gpt-6.1-sol"],
    ["openai", "gpt-6.1-sol", "https://api.openai.com/v1/chat/completions", "gpt-6.1-sol"],
    ["openai", "gpt-6.2-sol", "https://api.openai.com/v1/chat/completions", "gpt-6.2-sol"],
    ["openai", "gpt-6.2-astra", "https://api.openai.com/v1/chat/completions", "gpt-6.2-astra"],
    ["openai", "gpt-5.6-luna", "https://api.openai.com/v1/chat/completions", "gpt-5.6-luna"],
  ]) {
    let request;
    await requestOpinion(signals, "fixture-key-123456", {
      providerId,
      modelId,
      fetcher: async (address, options) => {
        request = { address, body: JSON.parse(options.body) };
        return reply();
      },
    });
    assert.equal(request.address, url, modelId);
    assert.equal(request.body.model, model);
    if (providerId === "openai") {
      assert.deepEqual(
        [request.body.store, request.body.reasoning_effort, request.body.provider],
        [false, "low", undefined],
      );
      assert.deepEqual(request.body.response_format, { type: "json_object" });
    } else {
      assert.deepEqual(request.body.provider.only, getModel(providerId, modelId).hosts);
      assert.equal(request.body.provider.zdr, true);
    }
  }
});

test("higher-capability requests use the OpenRouter key and route with a bounded reasoning budget", async () => {
  for (const [modelId, vendor, only, format] of [
    ["gpt-6-astra", "openai", ["azure"], "json_object"],
    ["claude-sonnet-5.5", "anthropic", ["amazon-bedrock", "google-vertex"], "json_schema"],
    ["claude-opus-5.5", "anthropic", ["amazon-bedrock", "google-vertex"], "json_schema"],
    ["claude-opus-5", "anthropic", ["amazon-bedrock", "google-vertex"], "json_schema"],
    ["claude-sonnet-5", "anthropic", ["amazon-bedrock", "google-vertex"], "json_schema"],
    ["gpt-6.1-sol", "openai", ["azure"], "json_object"],
  ]) {
    let request;
    await requestOpinion(signals, "fixture-openrouter-token", {
      providerId: "openrouter",
      modelId,
      fetcher: async (url, options) => {
        request = { url, authorization: options.headers.Authorization, body: JSON.parse(options.body) };
        return reply();
      },
    });
    assert.equal(request.url, "https://openrouter.ai/api/v1/chat/completions");
    assert.equal(request.authorization, "Bearer fixture-openrouter-token");
    assert.equal(request.body.model, `${vendor}/${modelId}`);
    assert.deepEqual(request.body.provider, {
      only,
      allow_fallbacks: true,
      require_parameters: true,
      data_collection: "deny",
      zdr: true,
    });
    assert.deepEqual(request.body.reasoning, { effort: "low", exclude: true });
    const limitField = vendor === "openai" ? "max_completion_tokens" : "max_tokens";
    assert.equal(request.body[limitField], vendor === "openai" ? 800 : 1600);
    assert.equal(request.body[vendor === "openai" ? "max_tokens" : "max_completion_tokens"], undefined);
    assert.equal(request.body.response_format.type, format);
    assert.deepEqual(JSON.parse(request.body.messages[1].content), signals);
  }
});

test("the earlier and newly routed models are sent exactly like their current siblings on OpenRouter", async () => {
  const bodyFor = async (modelId) => {
    let body;
    await requestOpinion(signals, "fixture-key-123456", {
      providerId: "openrouter",
      modelId,
      fetcher: async (_, options) => {
        body = JSON.parse(options.body);
        return reply();
      },
    });
    return body;
  };
  const sonnet5 = await bodyFor("claude-sonnet-5");
  assert.equal(sonnet5.model, "anthropic/claude-sonnet-5");
  assert.equal(sonnet5.max_tokens, 1600);
  assert.equal(sonnet5.max_completion_tokens, undefined);
  assert.deepEqual(sonnet5.provider.only, ["amazon-bedrock", "google-vertex"]);
  assert.deepEqual({ ...sonnet5, model: undefined }, { ...(await bodyFor("claude-sonnet-5.5")), model: undefined });
  assert.equal(sonnet5.response_format.type, "json_schema");
  for (const modelId of ["claude-opus-5", "claude-opus-4.8", "claude-sonnet-4.6"]) {
    const body = await bodyFor(modelId);
    assert.equal(body.model, "anthropic/" + modelId);
    assert.deepEqual({ ...body, model: undefined }, { ...sonnet5, model: undefined }, modelId);
  }
  for (const modelId of ["gpt-6.1-sol", "gpt-6-sol", "gpt-6-astra", "gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna"]) {
    const body = await bodyFor(modelId);
    assert.equal(body.model, "openai/" + modelId);
    assert.equal(body.max_completion_tokens, 800, modelId);
    assert.equal(body.max_tokens, undefined, modelId);
    assert.deepEqual(body.provider.only, ["azure"], modelId);
    assert.deepEqual(body.response_format, { type: "json_object" }, modelId);
  }
});

test("route descriptions and privacy copy name the real host", () => {
  assert.equal(describeRoute("openrouter", "gpt-6-luna"), "OpenRouter → Azure (OpenAI GPT-6 Luna)");
  assert.equal(
    describeRoute("openrouter", "claude-haiku-5.5"),
    "OpenRouter → Amazon Bedrock or Google Vertex (Anthropic Claude Haiku 5.5)",
  );
  assert.equal(describeRoute("openai", "gpt-6.1-terra"), "OpenAI (GPT-6.1 Terra)");
  assert.equal(describeRoute("openai", "gpt-6.1-sol"), "OpenAI (GPT-6.1 Sol)");
  assert.equal(describeRoute("openai", "gpt-6.2-astra"), "OpenAI (GPT-6.2 Astra)");
  assert.equal(describeRoute("openrouter", "gpt-5.6-luna"), "OpenRouter → Azure (OpenAI GPT-5.6 Luna)");
  assert.equal(describeRoute("anthropic", "claude-opus-4.8"), "Anthropic (Claude Opus 4.8)");
  assert.equal(describeRoute("openrouter", "gpt-6.1-sol"), "OpenRouter → Azure (OpenAI GPT-6.1 Sol)");
  assert.equal(
    describeRoute("openrouter", "claude-sonnet-5"),
    "OpenRouter → Amazon Bedrock or Google Vertex (Anthropic Claude Sonnet 5)",
  );
  assert.match(
    providers.openrouter.privacy,
    /zero-data-retention hosts \(Azure for GPT models; Amazon Bedrock or Google Vertex for Claude\)/u,
  );
});

test("openRouterModels lists every model offered through OpenRouter", () => {
  const list = openRouterModels();
  assert.ok(list.some(({ slug, hosts }) => slug === "openai/gpt-6-luna" && hosts.includes("azure")));
  assert.ok(list.some(({ slug }) => slug === "anthropic/claude-haiku-5.5"));
  assert.ok(list.some(({ slug }) => slug === "anthropic/claude-opus-5.5"));
  assert.deepEqual(
    list.map(({ id }) => id),
    Object.keys(models).filter((id) => getModel("openrouter", id)),
  );
  assert.equal(list.length, 15);
  const claudeHosts = ["amazon-bedrock", "google-vertex"];
  assert.deepEqual(
    list.map(({ slug, hosts }) => [slug, hosts]),
    [
      ["openai/gpt-6-luna", ["azure"]],
      ["anthropic/claude-haiku-5.5", claudeHosts],
      ["openai/gpt-6.1-terra", ["azure"]],
      ["anthropic/claude-sonnet-5.5", claudeHosts],
      ["anthropic/claude-opus-5.5", claudeHosts],
      ["anthropic/claude-sonnet-5", claudeHosts],
      ["openai/gpt-6.1-sol", ["azure"]],
      ["anthropic/claude-opus-5", claudeHosts],
      ["openai/gpt-6-sol", ["azure"]],
      ["anthropic/claude-opus-4.8", claudeHosts],
      ["openai/gpt-6-astra", ["azure"]],
      ["anthropic/claude-sonnet-4.6", claudeHosts],
      ["openai/gpt-5.6-sol", ["azure"]],
      ["openai/gpt-5.6-terra", ["azure"]],
      ["openai/gpt-5.6-luna", ["azure"]],
    ],
  );
});

test("checkModels flags missing models, missing response_format and missing zero-retention hosts, and a safety-retention host is not zero retention", () => {
  const offered = [
    { slug: "openai/ok", hosts: ["azure"] },
    { slug: "openai/gone", hosts: ["azure"] },
    { slug: "openai/no-format", hosts: ["azure"] },
    { slug: "anthropic/no-zdr", hosts: ["amazon-bedrock", "google-vertex"] },
    { slug: "anthropic/bedrock", hosts: ["amazon-bedrock", "google-vertex"] },
    { slug: "google/safety-only", hosts: ["google-vertex"] },
  ];
  const catalog = {
    data: [
      { id: "openai/ok", supported_parameters: ["response_format", "max_tokens"] },
      { id: "openai/no-format", supported_parameters: ["max_tokens"] },
      { id: "anthropic/no-zdr", supported_parameters: ["response_format"] },
      { id: "anthropic/bedrock", supported_parameters: ["response_format"] },
      { id: "google/safety-only", supported_parameters: ["response_format"] },
    ],
  };
  const zdr = {
    data: [
      { model_id: "openai/ok", tag: "azure" },
      { model_id: "openai/no-format", tag: "azure" },
      { model_id: "anthropic/no-zdr", tag: "anthropic" },
      { model_id: "anthropic/bedrock", tag: "amazon-bedrock/global", safety_retention: false },
      { model_id: "google/safety-only", tag: "google-vertex/global", safety_retention: true },
    ],
  };
  const rows = checkModels(offered, catalog, zdr);
  const by = Object.fromEntries(rows.map((row) => [row.slug, row]));
  assert.equal(by["openai/ok"].ok, true);
  assert.deepEqual([by["openai/gone"].exists, by["openai/gone"].ok], [false, false]);
  assert.deepEqual([by["openai/no-format"].responseFormat, by["openai/no-format"].ok], [false, false]);
  assert.deepEqual([by["anthropic/no-zdr"].zdr, by["anthropic/no-zdr"].ok], [false, false]);
  assert.equal(by["anthropic/bedrock"].ok, true);
  assert.deepEqual([by["google/safety-only"].zdr, by["google/safety-only"].ok], [false, false]);
});

test("the model picker groups every model exactly once, recommended first", () => {
  assert.deepEqual(
    modelGroups.map(({ label }) => label),
    ["Recommended", "Most accurate", "Balanced", "Lowest cost", "Earlier versions"],
  );
  assert.deepEqual(modelGroups[0].ids, [RECOMMENDED_MODEL]);
  assert.deepEqual(
    modelGroups.map(({ ids }) => ids),
    [
      ["claude-sonnet-5.5"],
      ["claude-opus-5.5", "gpt-6.2-astra", "gpt-6.2-sol"],
      ["claude-haiku-5.5", "gpt-6.1-terra"],
      ["gpt-6-luna"],
      [
        "claude-opus-5",
        "claude-sonnet-5",
        "claude-opus-4.8",
        "claude-sonnet-4.6",
        "gpt-6.1-sol",
        "gpt-6-astra",
        "gpt-6-sol",
        "gpt-5.6-sol",
        "gpt-5.6-terra",
        "gpt-5.6-luna",
      ],
    ],
  );
  const listed = modelGroups.flatMap(({ ids }) => ids);
  assert.deepEqual([...listed].sort(), Object.keys(models).sort());
  assert.equal(new Set(listed).size, listed.length);
});

test("address routes accept any valid model name and have no catalog or cloud fallback", () => {
  assert.deepEqual(getModel("local", "qwen3:0.6b"), { vendor: "server" });
  assert.deepEqual(getModel("own", "llama3"), { vendor: "server" });
  assert.equal(getModel("local", ""), null);
  assert.equal(getModel("own", "x\ny"), null);
  assert.equal(getModel("local", 5), null);
  assert.equal(savedModel("own", "llama3"), "llama3");
  assert.equal(savedModel("local", ""), null);
  assert.equal(defaultModel("local"), "");
  assert.equal(defaultModel("own"), "");
  assert.deepEqual(
    [isAddressRoute("local"), isAddressRoute("own"), isAddressRoute("openai"), isAddressRoute("x")],
    [true, true, false, false],
  );
  assert.equal(providers.local.name, "Local model");
  assert.equal(providers.own.label, "Own server");
  assert.equal(providers.local.endpoint, undefined);
  assert.equal(getModel("openai", "qwen3:0.6b"), null);
});
