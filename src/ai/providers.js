import { isValidModelName } from "./address.js";

export const DEFAULT_PROVIDER = "openrouter";
// The lowest-cost model on the OpenRouter and OpenAI routes.
export const DEFAULT_MODEL = "gpt-6-luna";
// The lowest-cost model on the Anthropic route, which offers only Claude models.
const DEFAULT_CLAUDE_MODEL = "claude-haiku-5.5";

// Checked on 2026-12-10 against OpenRouter's public lists (`npm run check:models`: each model offered through OpenRouter
// has a zero-data-retention host and JSON output) and Anthropic's model list. OpenRouter lists no zero-data-retention
// host for GPT-6.2 Sol and GPT-6.2 Astra, so those two are offered on OpenAI direct only.
// GPT runs only on Azure; Claude has two hosts (Bedrock and Vertex), so busy-host failures can fall back.
export const models = {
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
};

const ADDRESS_ROUTE_VENDOR = "server";
const ROUTED = ["openrouter"];
const OPENAI_ONLY = ["openai"];
const GPT_ROUTES = [...ROUTED, ...OPENAI_ONLY];
const CLAUDE_ROUTES = [...ROUTED, "anthropic"];
// The routes that offer each model. OpenAI direct offers only OpenAI's models and Anthropic direct only Claude. GPT-6.2
// Astra costs twice Claude Opus 5.5 but is offered for people who want more choice. Earlier versions are for people who
// want to stay on a model they know. Claude Haiku 4.5 is left out: it rejects the effort setting every request sends.
const modelRoutes = {
  "gpt-6-luna": GPT_ROUTES,
  "claude-haiku-5.5": CLAUDE_ROUTES,
  "gpt-6.1-terra": GPT_ROUTES,
  "claude-sonnet-5.5": CLAUDE_ROUTES,
  "gpt-6.2-sol": OPENAI_ONLY,
  "claude-opus-5.5": CLAUDE_ROUTES,
  "gpt-6.2-astra": OPENAI_ONLY,
  "claude-sonnet-5": CLAUDE_ROUTES,
  "gpt-6.1-sol": GPT_ROUTES,
  "claude-opus-5": CLAUDE_ROUTES,
  "gpt-6-sol": GPT_ROUTES,
  "claude-opus-4.8": CLAUDE_ROUTES,
  "gpt-6-astra": GPT_ROUTES,
  "claude-sonnet-4.6": CLAUDE_ROUTES,
  "gpt-5.6-sol": GPT_ROUTES,
  "gpt-5.6-terra": GPT_ROUTES,
  "gpt-5.6-luna": GPT_ROUTES,
};

// Best accuracy for the price: a strong reasoning model, with two private hosts and room for larger requests.
export const RECOMMENDED_MODEL = "claude-sonnet-5.5";
// Categories for the model picker, in display order. Groups with no model on the selected route are skipped.
export const modelGroups = [
  { label: "Recommended", ids: [RECOMMENDED_MODEL] },
  { label: "Most accurate", ids: ["claude-opus-5.5", "gpt-6.2-astra", "gpt-6.2-sol"] },
  { label: "Balanced", ids: ["claude-haiku-5.5", "gpt-6.1-terra"] },
  { label: "Lowest cost", ids: ["gpt-6-luna"] },
  {
    label: "Earlier versions",
    ids: [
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
  },
];

// OpenRouter lists no first-party OpenAI or Anthropic zero-data-retention endpoints, only these hosts.
// Verify with `npm run check:models`.
const vendors = {
  openai: { vendor: "openai", name: "OpenAI", hosts: ["azure"], hostName: "Azure" },
  anthropic: {
    vendor: "anthropic",
    name: "Anthropic",
    hosts: ["amazon-bedrock", "google-vertex"],
    hostName: "Amazon Bedrock or Google Vertex",
  },
};
const ROUTED_PRIVACY =
  "OpenRouter routes only to zero-data-retention hosts (Azure for GPT models; Amazon Bedrock or Google Vertex for Claude).";

export const providers = {
  openrouter: {
    name: "OpenRouter",
    label: "OpenRouter direct",
    credential: "OpenRouter API key",
    keyPage: "https://openrouter.ai/keys",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    via: ["OpenRouter"],
    privacy: ROUTED_PRIVACY,
  },
  openai: {
    name: "OpenAI",
    label: "OpenAI direct",
    credential: "OpenAI API key",
    keyPage: "https://platform.openai.com/api-keys",
    endpoint: "https://api.openai.com/v1/chat/completions",
    via: [],
    privacy: "The request disables optional response storage. OpenAI’s API retention terms apply.",
  },
  anthropic: {
    name: "Anthropic",
    label: "Anthropic direct",
    credential: "Anthropic API key",
    keyPage: "https://platform.claude.com/settings/keys",
    endpoint: "https://api.anthropic.com/v1/messages",
    via: [],
    privacy: "Anthropic’s API retention terms apply.",
  },
  // The address routes have no fixed host: the address, the model and the key are the user's. Their privacy line
  // depends on the address, so it comes from `route-copy.js`.
  local: {
    name: "Local model",
    label: "Local model",
    isAddressRoute: true,
    credential: "key",
    keyOptional: true,
    via: [],
  },
  own: { name: "Own server", label: "Own server", isAddressRoute: true, credential: "key", keyOptional: true, via: [] },
};

// The routes with a fixed host, key page and catalog. Code that needs a fixed host loops over these.
export const CLOUD_PROVIDER_IDS = ["openrouter", "openai", "anthropic"];

export function isAddressRoute(providerId) {
  return Object.hasOwn(providers, providerId) && providers[providerId].isAddressRoute === true;
}

// The model a route starts with: the lowest-cost one it offers.
export function defaultModel(providerId) {
  if (isAddressRoute(providerId)) return "";
  return getModel(providerId, DEFAULT_MODEL) ? DEFAULT_MODEL : DEFAULT_CLAUDE_MODEL;
}

export function getProvider(id) {
  return Object.hasOwn(providers, id) ? providers[id] : null;
}

const vendorOf = (modelId) => (modelId.startsWith("claude-") ? vendors.anthropic : vendors.openai);

export function getModel(providerId, modelId) {
  if (isAddressRoute(providerId)) return isValidModelName(modelId) ? { vendor: ADDRESS_ROUTE_VENDOR } : null;
  if (!getProvider(providerId) || typeof modelId !== "string" || !Object.hasOwn(models, modelId)) return null;
  if (!modelRoutes[modelId].includes(providerId)) return null;
  return { ...vendorOf(modelId) };
}

// A saved connection whose model its route no longer offers keeps working with the route's default model.
export function savedModel(providerId, modelId) {
  if (isAddressRoute(providerId)) return isValidModelName(modelId) ? modelId : null;
  return getModel(providerId, modelId) ? modelId : defaultModel(providerId);
}

// Every model offered through OpenRouter, with the zero-retention hosts its requests are limited to.
export function openRouterModels() {
  return Object.keys(models)
    .filter((id) => modelRoutes[id].some((route) => ROUTED.includes(route)))
    .map((id) => {
      const { vendor, hosts } = vendorOf(id);
      return { id, slug: `${vendor}/${id}`, hosts };
    });
}

export function describeRoute(providerId, modelId) {
  const model = getModel(providerId, modelId);
  const label = models[modelId];
  if (providers[providerId].via.length === 0) return `${providers[providerId].name} (${label})`;
  return `${[...providers[providerId].via, model.hostName].join(" → ")} (${model.name} ${label})`;
}

export function providerPermission(provider) {
  return { origins: [new URL(provider.endpoint).origin + "/*"] };
}

export function validCredential(value) {
  return typeof value === "string" && /^[\w=-]{16,256}$/u.test(value);
}
