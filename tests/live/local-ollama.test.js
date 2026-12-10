import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import test from "node:test";
import { thread, wait, withFixture } from "../browser/harness.js";
import { connectLocal, openAddressSettings } from "../browser/ai-helpers.js";

// Live check of the Local model route against a real Ollama. Run by hand; it is not in the default test globs:
//   npm run build && node --test tests/live/local-ollama.test.js
// It starts its own Ollama on a spare port and leaves the Ollama already running on 11434 alone.
const OLLAMA_BINARY = "/Applications/Ollama.app/Contents/Resources/ollama";
const OLLAMA_PORT = 11435;
const OLLAMA_ADDRESS = `127.0.0.1:${OLLAMA_PORT}`;
const OLLAMA_BASE = `http://${OLLAMA_ADDRESS}`;
const MODEL = "qwen3:0.6b";
const TEST_TIMEOUT_MS = 240000;
// The route's own limit is 120 s; the first call also loads the model.
const VERDICT_TIMEOUT_MS = 200000;
const SERVER_START_LIMIT_MS = 30000;
const SERVER_POLL_MS = 250;
const SERVER_STOP_LIMIT_MS = 10000;

async function waitForServer(isAlive) {
  const deadline = Date.now() + SERVER_START_LIMIT_MS;
  while (Date.now() < deadline) {
    const answer = await fetch(`${OLLAMA_BASE}/api/version`).catch(() => null);
    if (answer?.ok) return;
    assert.ok(isAlive(), "ollama serve exited before it answered");
    await wait(SERVER_POLL_MS);
  }
  assert.fail("ollama serve did not answer within " + SERVER_START_LIMIT_MS + " ms");
}

async function stopServer(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  child.kill("SIGTERM");
  const timer = setTimeout(() => child.kill("SIGKILL"), SERVER_STOP_LIMIT_MS);
  await exited;
  clearTimeout(timer);
}

async function hasModel() {
  const answer = await fetch(`${OLLAMA_BASE}/api/tags`);
  const { models = [] } = await answer.json();
  return models.some(({ name }) => name === MODEL);
}

test(
  "Local model: a real Ollama returns a verdict, and no cloud host is reached",
  { timeout: TEST_TIMEOUT_MS },
  async (t) => {
    if (!existsSync(OLLAMA_BINARY)) {
      const reason = `Ollama binary not found at ${OLLAMA_BINARY}`;
      console.log("SKIPPED: " + reason);
      return t.skip(reason);
    }
    await withFixture(
      async ({ gmail, context, unexpected }) => {
        const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
        const extensionOrigin = "chrome-extension://" + new URL(worker.url()).host;
        assert.match(extensionOrigin, /^chrome-extension:\/\/[a-p]{32}$/u);
        const ollama = spawn(OLLAMA_BINARY, ["serve"], {
          env: { ...process.env, OLLAMA_HOST: OLLAMA_ADDRESS, OLLAMA_ORIGINS: extensionOrigin },
          stdio: "ignore",
        });
        try {
          await waitForServer(() => ollama.exitCode === null && ollama.signalCode === null);
          if (!(await hasModel())) {
            const reason = `Model ${MODEL} is not pulled`;
            console.log("SKIPPED: " + reason);
            return t.skip(reason);
          }
          const options = await openAddressSettings({ gmail, context });
          await connectLocal({ options, base: OLLAMA_BASE, model: MODEL });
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
          assert.deepEqual(unexpected, [], "no cloud host was reached");
        } finally {
          await stopServer(ollama);
        }
      },
      thread,
      { allowLocalPorts: [OLLAMA_PORT] },
    );
  },
);
