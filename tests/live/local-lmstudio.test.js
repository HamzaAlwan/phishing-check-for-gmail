import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { extension, openExtensionPage, thread, withFixture } from "../browser/harness.js";
import { connectLocal, openAddressSettings } from "../browser/ai-helpers.js";

// Live check of the Help advice for LM Studio against a real LM Studio. Run by hand; it is not in the default test globs:
//   npm run build && node --test tests/live/local-lmstudio.test.js
// It needs the `lms` CLI and a loaded model (for example `lms get qwen/qwen3-0.6b` then `lms load qwen/qwen3-0.6b`).
// It starts the LM Studio server on port 1234 twice, first without CORS and then with it, and stops it at the end.
const LMS_BINARY = join(homedir(), ".lmstudio", "bin", "lms");
const LMS_PORT = 1234;
const LMS_BASE = `http://127.0.0.1:${LMS_PORT}`;
const TEST_TIMEOUT_MS = 300000;
const VERDICT_TIMEOUT_MS = 200000;
const LMS_COMMAND_LIMIT_MS = 60000;
const SETTINGS_STATUS_LIMIT_MS = 60000;
const MODELS_URL = `${LMS_BASE}/v1/models`;
const SERVER_POLL_MS = 250;
const SERVER_READY_LIMIT_MS = 30000;

const execFileAsync = promisify(execFile);
const lms = (...args) => execFileAsync(LMS_BINARY, args, { timeout: LMS_COMMAND_LIMIT_MS });

async function loadedModel() {
  const { stdout } = await lms("ps", "--json");
  return JSON.parse(stdout).find(({ type }) => type === "llm")?.identifier;
}

async function waitForModelsEndpoint() {
  const deadline = Date.now() + SERVER_READY_LIMIT_MS;
  while (Date.now() < deadline) {
    if ((await fetch(MODELS_URL).catch(() => null))?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, SERVER_POLL_MS));
  }
  assert.fail(`LM Studio did not answer ${MODELS_URL} within ${SERVER_READY_LIMIT_MS} ms`);
}

async function startServer({ isCorsOn }) {
  const flags = isCorsOn ? ["--cors"] : [];
  const { stdout, stderr } = await lms("server", "start", "--port", String(LMS_PORT), ...flags);
  console.log(`lms server start --port ${LMS_PORT} ${flags.join(" ")}: ${(stdout + stderr).trim()}`);
  await waitForModelsEndpoint();
}

// The answer of a page at another origin: it is the CORS header the browser looks for.
async function corsHeaderFor(origin) {
  const answer = await fetch(MODELS_URL, { headers: { Origin: origin } });
  return answer.headers.get("access-control-allow-origin");
}

async function readFindModelsStatus(options) {
  await options.getByRole("button", { name: "Find models" }).click();
  await options.waitForFunction(
    () => {
      const status = document.querySelector("#ai-server-status").textContent;
      return status && !status.startsWith("Asking the server");
    },
    null,
    { timeout: SETTINGS_STATUS_LIMIT_MS },
  );
  return (await options.locator("#ai-server-status").innerText()).replace(/\s+/gu, " ");
}

test(
  "Local model with STUBBED permissions: Help's LM Studio advice, CORS off fails and CORS on gives a verdict",
  { timeout: TEST_TIMEOUT_MS },
  async (t) => {
    if (!existsSync(LMS_BINARY)) {
      const reason = `lms CLI not found at ${LMS_BINARY}`;
      console.log("SKIPPED: " + reason);
      return t.skip(reason);
    }
    const model = await loadedModel().catch(() => undefined);
    if (!model) {
      const reason = "no model is loaded in LM Studio (run `lms load <model>`)";
      console.log("SKIPPED: " + reason);
      return t.skip(reason);
    }
    console.log(`Model: ${model}`);
    await withFixture(
      async ({ gmail, context, unexpected }) => {
        const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
        const extensionOrigin = "chrome-extension://" + new URL(worker.url()).host;
        assert.match(extensionOrigin, /^chrome-extension:\/\/[a-p]{32}$/u);
        try {
          await startServer({ isCorsOn: false });
          console.log(
            `CORS off: Access-Control-Allow-Origin for ${extensionOrigin} = ${await corsHeaderFor(extensionOrigin)}`,
          );
          const options = await openAddressSettings({ gmail, context });
          await options.getByLabel("AI provider").selectOption("local");
          await options.getByLabel("Server address").fill(LMS_BASE);
          const offStatus = await readFindModelsStatus(options);
          console.log(`CORS off: Settings status after Find models: "${offStatus}"`);
          assert.ok(
            await options.locator("#ai-model-name-field").isVisible(),
            "CORS off: no model list, typed-name field shown",
          );
          await lms("server", "stop");

          await startServer({ isCorsOn: true });
          console.log(
            `CORS on: Access-Control-Allow-Origin for ${extensionOrigin} = ${await corsHeaderFor(extensionOrigin)}`,
          );
          await connectLocal({ options, base: LMS_BASE, model });
          const onStatus = (await options.locator("#ai-server-status").innerText()).replace(/\s+/gu, " ");
          console.log(`CORS on: Settings status after Find models: "${onStatus}"`);
          assert.ok(await options.locator("#ai-model").isVisible(), "CORS on: the loaded model is in the list");
          await gmail.bringToFront();
          await gmail.getByRole("button", { name: "Review with AI", exact: true }).click();
          const review = gmail.getByRole("region", { name: "AI second opinion" });
          await review.getByRole("button", { name: "Send email context for AI review" }).click();
          const startedAt = Date.now();
          const verdict = review.locator(".gpc-ai-verdict");
          await verdict.waitFor({ timeout: VERDICT_TIMEOUT_MS });
          console.log(
            `Verdict after ${Date.now() - startedAt} ms: ${(await verdict.innerText()).replace(/\s+/gu, " ")}`,
          );
          console.log(`unexpected: ${JSON.stringify(unexpected)}`);
          assert.deepEqual(unexpected, [], "no cloud host was reached");
        } finally {
          await lms("server", "stop").catch((error) => console.log(`lms server stop failed: ${error.message}`));
        }
      },
      thread,
      { allowLocalPorts: [LMS_PORT] },
    );
  },
);

// A copy of the extension that holds http://127.0.0.1 by default, so site access is real and chrome.permissions is not stubbed.
async function realAccessCopy(t) {
  const root = await mkdtemp(join(tmpdir(), "gpc-lmstudio-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const copy = join(root, "extension");
  await cp(extension, copy, { recursive: true });
  const manifestPath = join(copy, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  await writeFile(manifestPath, JSON.stringify({ ...manifest, host_permissions: ["http://127.0.0.1/*"] }));
  return copy;
}

test(
  "Local model with REAL site access to 127.0.0.1 (no permissions stub): CORS off, Find models and a review",
  { timeout: TEST_TIMEOUT_MS },
  async (t) => {
    if (!existsSync(LMS_BINARY)) {
      const reason = `lms CLI not found at ${LMS_BINARY}`;
      console.log("SKIPPED: " + reason);
      return t.skip(reason);
    }
    const model = await loadedModel().catch(() => undefined);
    if (!model) {
      const reason = "no model is loaded in LM Studio (run `lms load <model>`)";
      console.log("SKIPPED: " + reason);
      return t.skip(reason);
    }
    const extensionPath = await realAccessCopy(t);
    await withFixture(
      async ({ gmail, context, unexpected }) => {
        try {
          await startServer({ isCorsOn: false });
          const options = await openExtensionPage(context, gmail, "options.html");
          const isGranted = await options.evaluate(() =>
            chrome.permissions.contains({ origins: ["http://127.0.0.1/*"] }),
          );
          console.log(`REAL ACCESS, CORS off: extension holds http://127.0.0.1/* = ${isGranted}`);
          assert.ok(isGranted, "the copy really holds the local site");
          await options.waitForFunction(() => !document.querySelector("#ai-fields").disabled);
          await options.getByLabel("AI provider").selectOption("local");
          await options.getByLabel("Server address").fill(LMS_BASE);
          const status = await readFindModelsStatus(options);
          console.log(`REAL ACCESS, CORS off: Settings status after Find models: "${status}"`);
          const isListShown = await options.locator("#ai-model").isVisible();
          console.log(`REAL ACCESS, CORS off: model list shown = ${isListShown}`);
          await connectLocal({ options, base: LMS_BASE, model });
          await gmail.bringToFront();
          await gmail.getByRole("button", { name: "Review with AI", exact: true }).click();
          const review = gmail.getByRole("region", { name: "AI second opinion" });
          await review.getByRole("button", { name: "Send email context for AI review" }).click();
          const startedAt = Date.now();
          const verdict = review.locator(".gpc-ai-verdict");
          const hasVerdict = await verdict
            .waitFor({ timeout: VERDICT_TIMEOUT_MS })
            .then(() => true)
            .catch(() => false);
          console.log(`REAL ACCESS, CORS off: verdict appeared = ${hasVerdict} after ${Date.now() - startedAt} ms`);
          if (hasVerdict) console.log(`Verdict: ${(await verdict.innerText()).replace(/\s+/gu, " ")}`);
          else console.log(`Review area: ${(await review.innerText()).replace(/\s+/gu, " ")}`);
          console.log(`unexpected: ${JSON.stringify(unexpected)}`);
          assert.deepEqual(unexpected, [], "no cloud host was reached");
        } finally {
          await lms("server", "stop").catch((error) => console.log(`lms server stop failed: ${error.message}`));
        }
      },
      thread,
      { allowLocalPorts: [LMS_PORT], extensionPath },
    );
  },
);
