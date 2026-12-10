// Checks that every model offered on an OpenRouter route still exists, supports response_format and has a
// zero-data-retention endpoint (not a safety-retention one) on one of the hosts the extension pins. Uses only
// OpenRouter's public lists.
import { pathToFileURL } from "node:url";
import { openRouterModels } from "../src/ai/providers.js";

const API = "https://openrouter.ai/api/v1";

export function checkModels(offered, catalog, zdr) {
  const known = new Map((catalog?.data ?? []).map((model) => [model.id, model]));
  return offered.map(({ slug, hosts }) => {
    const model = known.get(slug);
    const exists = Boolean(model);
    const responseFormat = Boolean(model?.supported_parameters?.includes("response_format"));
    // The list also holds "Safety Retention" endpoints, which may keep requests for abuse review: not zero retention.
    const tags = (zdr?.data ?? [])
      .filter((endpoint) => endpoint.model_id === slug && endpoint.safety_retention !== true)
      .map((endpoint) => String(endpoint.tag));
    const matching = tags.filter((tag) => hosts.some((host) => tag === host || tag.startsWith(host + "/")));
    return {
      slug,
      exists,
      responseFormat,
      zdr: matching.length > 0,
      hosts: matching,
      ok: exists && responseFormat && matching.length > 0,
    };
  });
}

export function formatTable(rows) {
  const mark = (value) => (value ? "yes" : "NO");
  const width = Math.max(5, ...rows.map(({ slug }) => slug.length));
  return [
    "model".padEnd(width) + "  exists  response_format  zdr  hosts",
    ...rows.map(
      (row) =>
        row.slug.padEnd(width) +
        "  " +
        mark(row.exists).padEnd(6) +
        "  " +
        mark(row.responseFormat).padEnd(15) +
        "  " +
        mark(row.zdr).padEnd(3) +
        "  " +
        row.hosts.join(", "),
    ),
  ].join("\n");
}

async function getJson(path) {
  const response = await fetch(API + path, {
    redirect: "error",
    credentials: "omit",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`);
  return response.json();
}

async function main() {
  const [catalog, zdr] = await Promise.all([getJson("/models"), getJson("/endpoints/zdr")]);
  const rows = checkModels(openRouterModels(), catalog, zdr);
  console.log(formatTable(rows));
  if (rows.some(({ ok }) => !ok)) {
    console.error("\nOne or more models have no working zero-data-retention route.");
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
