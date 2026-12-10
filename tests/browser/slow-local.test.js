import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test, { describe } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { wait, withFixture } from "./harness.js";
import { startLocalServer } from "./local-server.js";

const KEEP_ALIVE_MODULE = fileURLToPath(new URL("../../src/ai/keep-alive.js", import.meta.url));
// Two browser starts (the first may need a retry), the idle stretch and the slowest reply.
const SLOW_TEST_MS = 240000;
const IDLE_BEFORE_REQUEST_MS = 15000;
const WORKER_START_MS = 25000;
const STOP_CHECK_MARGIN_MS = 15000;
const BROWSER_EXIT_GRACE_MS = 5000;
const STDERR_LIMIT_CHARS = 4000;
const PROFILE_REMOVE_RETRIES = 10;
const CORS_OPEN = { "access-control-allow-origin": "*" };

// Why this does not use the harness: Playwright keeps a debugger attached to the extension's background script, and
// Chrome never stops a script that has one (measured: 75 seconds idle, and a 100 second plain fetch, both survive; reports/browser-local-task3-spike.txt). So
// these cases start Chrome by hand, with no debugger, and a tiny extension that tells the test server what happened.
// The browser is the same Chrome for Testing build the harness launches with `channel: "chromium"`: Playwright's
// default `chromium.executablePath()` is that build's full browser, not the headless shell.
// Chrome's helper processes outlive the main one and keep writing to the profile, which made removing it fail on Linux
// (ENOTEMPTY). The browser starts in its own process group, so the whole group is stopped together.
function killBrowserGroup(browser, signal) {
  try {
    process.kill(-browser.pid, signal);
  } catch {
    // The group is already gone.
  }
}

// Resolves when the browser is gone: at once if it already exited or never started, after a kill otherwise, and by
// force after a short wait. It never waits for an "exit" event that cannot come.
async function stopBrowser(browser) {
  if (browser.pid === undefined) return;
  if (browser.exitCode !== null || browser.signalCode !== null) {
    killBrowserGroup(browser, "SIGKILL");
    return;
  }
  const hasExited = new Promise((resolve) => {
    browser.once("exit", resolve);
    browser.once("error", resolve);
  });
  killBrowserGroup(browser, "SIGTERM");
  const forceKill = setTimeout(() => killBrowserGroup(browser, "SIGKILL"), BROWSER_EXIT_GRACE_MS);
  const giveUp = new Promise((resolve) => setTimeout(resolve, BROWSER_EXIT_GRACE_MS * 2).unref());
  await Promise.race([hasExited, giveUp]);
  clearTimeout(forceKill);
}

// The server sees "started" when the script runs and "replied" only if the script was still alive when the reply came.
async function runSlowReplyOnce({ delayMs, shouldKeepAlive, idleMs = 0 }) {
  const events = [];
  const server = await startLocalServer({
    handler: (request) => {
      events.push(request.url);
      if (request.url !== "/slow") return { status: 200, headers: CORS_OPEN, body: "ok" };
      return { status: 200, headers: CORS_OPEN, body: "done", delayMs };
    },
  });
  const root = await mkdtemp(join(tmpdir(), "slow-local-"));
  const extensionDir = join(root, "extension");
  await mkdir(extensionDir);
  await writeFile(
    join(extensionDir, "manifest.json"),
    JSON.stringify({
      manifest_version: 3,
      name: "slow reply probe",
      version: "1",
      background: { service_worker: "worker.js" },
      host_permissions: ["http://127.0.0.1/*"],
    }),
  );
  const entry = join(root, "entry.js");
  await writeFile(
    entry,
    `import { withKeepAlive } from ${JSON.stringify(KEEP_ALIVE_MODULE)};
const read = async () => (await fetch(${JSON.stringify(server.base + "/slow")})).text();
(async () => {
  await fetch(${JSON.stringify(server.base + "/started")});
  await new Promise((resolve) => setTimeout(resolve, ${idleMs}));
  await (${shouldKeepAlive} ? withKeepAlive(read()) : read());
  await fetch(${JSON.stringify(server.base + "/replied")});
})();`,
  );
  await build({ entryPoints: [entry], bundle: true, format: "iife", outfile: join(extensionDir, "worker.js") });
  const browser = spawn(
    process.env.PHISHING_TEST_CHROMIUM || chromium.executablePath(),
    [
      "--headless=new",
      "--no-first-run",
      // Playwright adds this whenever its sandbox option is not true (playwright-core coreBundle.js:45187). Chrome on
      // Linux CI runners often exits at start without it.
      "--no-sandbox",
      "--use-mock-keychain",
      "--password-store=basic",
      "--user-data-dir=" + join(root, "profile"),
      "--disable-extensions-except=" + extensionDir,
      "--load-extension=" + extensionDir,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"], detached: true },
  );
  let browserStderr = "";
  browser.stderr.on("data", (chunk) => {
    if (browserStderr.length < STDERR_LIMIT_CHARS) browserStderr += chunk;
  });
  let spawnError = "";
  browser.on("error", (error) => {
    spawnError = String(error);
  });
  try {
    const startDeadline = Date.now() + WORKER_START_MS;
    const isBrowserGone = () => spawnError !== "" || browser.exitCode !== null || browser.signalCode !== null;
    while (Date.now() < startDeadline && !events.includes("/started") && !isBrowserGone()) await wait(250);
    if (!events.includes("/started")) {
      const hasExited = browser.exitCode !== null || browser.signalCode !== null;
      const why = [
        spawnError,
        hasExited ? "browser exited with " + (browser.exitCode ?? browser.signalCode) : "",
        browserStderr,
      ]
        .filter(Boolean)
        .join(" | ");
      return { events, hasStarted: false, why };
    }
    const deadline = Date.now() + idleMs + delayMs + STOP_CHECK_MARGIN_MS;
    while (Date.now() < deadline && !events.includes("/replied")) await wait(500);
    return { events, hasStarted: true };
  } finally {
    // The browser must be gone before its profile folder is removed.
    try {
      await stopBrowser(browser);
    } finally {
      await server.close();
      // A helper that is still closing its files can make one attempt fail; rm retries those errors.
      await rm(root, { recursive: true, force: true, maxRetries: PROFILE_REMOVE_RETRIES, retryDelay: 200 });
    }
  }
}

// Chrome now and then does not start the probe extension at all; that says nothing about the reply, so it runs again.
async function runSlowReply(options) {
  const first = await runSlowReplyOnce(options);
  return first.hasStarted ? first : await runSlowReplyOnce(options);
}

// Measured on the harness's Chrome build (see reports/browser-local-task3-*.txt): a reply whose headers take longer
// than 30 seconds stops the script, unless extension API calls keep arriving in the meantime.
describe("a slow local model reply and the background script", { concurrency: true }, () => {
  test(
    "is lost when the reply takes 45 seconds and nothing keeps the script awake",
    { timeout: SLOW_TEST_MS },
    async () => {
      const { events, hasStarted, why } = await runSlowReply({ delayMs: 45000, shouldKeepAlive: false });
      assert.ok(hasStarted, "the probe extension never started: " + why);
      assert.ok(!events.includes("/replied"), "the script survived: " + events);
    },
  );

  test(
    "survives a 45 second reply that starts after 15 idle seconds, when withKeepAlive wraps it",
    { timeout: SLOW_TEST_MS },
    async () => {
      const { events, hasStarted, why } = await runSlowReply({
        delayMs: 45000,
        shouldKeepAlive: true,
        idleMs: IDLE_BEFORE_REQUEST_MS,
      });
      assert.ok(hasStarted, "the probe extension never started: " + why);
      assert.ok(events.includes("/replied"), "the script was stopped: " + events);
    },
  );

  test("survives a 100 second reply when withKeepAlive wraps the request", { timeout: SLOW_TEST_MS }, async () => {
    const { events, hasStarted, why } = await runSlowReply({ delayMs: 100000, shouldKeepAlive: true });
    assert.ok(hasStarted, "the probe extension never started: " + why);
    assert.ok(events.includes("/replied"), "the script was stopped: " + events);
  });
});

// Without host permission for an address, Chrome lets the page read the reply only if the server allows it. The
// design relies on this: an address the user has not approved cannot be read by the extension.
test("a worker fetch to a local address without site access is refused when the server sends no CORS header", async () => {
  const server = await startLocalServer({
    handler: (request) =>
      request.url === "/open"
        ? { status: 200, headers: CORS_OPEN, body: "open" }
        : { status: 200, body: { secret: "reply the extension must not read" } },
  });
  try {
    await withFixture(
      async ({ context }) => {
        const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
        const hasAccess = await worker.evaluate(
          (origin) => chrome.permissions.contains({ origins: [origin + "/*"] }),
          server.base,
        );
        assert.equal(hasAccess, false, "the test needs an origin the extension has no access to");
        const attempt = (path) =>
          worker.evaluate(
            (url) =>
              fetch(url).then(
                async (response) => "resolved:" + (await response.text()),
                (error) => "rejected:" + error.name,
              ),
            server.base + path,
          );
        assert.equal(await attempt("/open"), "resolved:open", "control: a server that allows the read is readable");
        assert.equal(await attempt("/data"), "rejected:TypeError");
        assert.ok(
          server.requests.some((request) => request.url === "/data"),
          "the request reached the server",
        );
      },
      undefined,
      { allowLocalPorts: [server.port] },
    );
  } finally {
    await server.close();
  }
});
