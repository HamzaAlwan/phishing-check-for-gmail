// npm run smoke:live: the release smoke test on a real, signed-in Gmail test account (ROADMAP 2.15, docs/development.md "Live
// Gmail smoke checklist"). The checks live in scripts/smoke-checks.mjs and are proven on the saved Gmail page by
// tests/browser/smoke-live.test.js; this file only parses the arguments and starts the browser.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { GMAIL, bannerStyles, formatResults, runSmoke, searchAddress } from "./smoke-checks.mjs";

// The signed-in test profile. It holds a Google session: treat it like a password (docs/development.md).
const PROFILE = fileURLToPath(new URL("../.smoke-profile", import.meta.url));
const EXTENSION = fileURLToPath(new URL("../extension", import.meta.url));
const extensionArgs = (extension) => ["--disable-extensions-except=" + extension, "--load-extension=" + extension];

const USAGE =
  "Use npm run smoke:live -- --login to sign the test profile in by hand, then " +
  "npm run smoke:live -- --account <test address> [--connect http://127.0.0.1:9222] to run the checks.";

export function parseArgs(argv) {
  const args = { login: false, account: null, connect: null };
  for (let index = 0; index < argv.length; index++) {
    const name = argv[index];
    const value = argv[index + 1];
    if (name === "--login") args.login = true;
    else if (name === "--account") {
      if (args.account !== null) throw new Error("--account is given twice.");
      if (!value || value.startsWith("--") || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value))
        throw new Error("--account needs the test account's address, for example --account smoke.test@gmail.com.");
      args.account = value;
      index++;
    } else if (name === "--connect") {
      if (!value || !/^https?:\/\/[^\s/]+\/?$/u.test(value))
        throw new Error(
          "--connect needs the address of the browser's debugging port, for example --connect http://127.0.0.1:9222.",
        );
      args.connect = value;
      index++;
    } else throw new Error(`Unknown argument: ${name}. ${USAGE}`);
  }
  if (args.login) {
    if (args.account !== null || args.connect !== null) throw new Error("--login takes no other argument. " + USAGE);
    return { mode: "login" };
  }
  if (args.account === null) {
    if (args.connect !== null) throw new Error("--account is required, so the checks never run on another mailbox.");
    throw new Error(USAGE);
  }
  return { mode: "run", account: args.account, connect: args.connect };
}

// --login: the bundled Chromium started directly, not through Playwright, with no debugging port and no automation
// flag, so a person can sign in by hand. The two storage switches are the ones Playwright passes, so the run reads the
// same cookie store (on macOS the cookies are otherwise sealed with a Keychain entry the run does not use).
export function loginCommand({ executable, profile, extension }) {
  return {
    command: executable,
    args: [
      "--user-data-dir=" + profile,
      ...extensionArgs(extension),
      "--no-first-run",
      "--no-default-browser-check",
      "--use-mock-keychain",
      "--password-store=basic",
      GMAIL,
    ],
  };
}

// The run: the same profile through Playwright, headed so a person can watch it. Extensions load only in the bundled
// Chromium and only in a persistent context, as in tests/browser/harness.js.
export function launchOptions({ profile, extension, executable }) {
  return {
    userDataDir: profile,
    options: {
      channel: "chromium",
      headless: false,
      executablePath: executable,
      viewport: null,
      // Fewer signs of automation for Google's sign-in checks; the session was made by hand in --login.
      ignoreDefaultArgs: ["--enable-automation"],
      args: extensionArgs(extension),
    },
  };
}

async function login() {
  const { command, args } = loginCommand({
    executable: process.env.PHISHING_TEST_CHROMIUM || chromium.executablePath(),
    profile: PROFILE,
    extension: EXTENSION,
  });
  console.log(
    [
      "A Chromium window opens with the test profile (" + PROFILE + ") and the extension.",
      "1. Sign in to the throwaway test account by hand. Never use your own account here.",
      "2. Wait until its Gmail inbox shows, then close the window. This command returns when it is closed.",
      "If Google refuses this browser, use the --connect fallback in docs/development.md.",
    ].join("\n"),
  );
  const child = spawn(command, args, { stdio: "inherit" });
  const code = await new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", resolve);
  });
  console.log("The browser closed. Now run: npm run smoke:live -- --account <test address>");
  return code ?? 0;
}

// The navigation step on live Gmail: the search for an exact subject, then its first row.
function liveOpen(page) {
  const rows = '[role="main"] tr.zA';
  return {
    inbox: async () => {
      await page.goto(GMAIL + "#inbox");
    },
    message: async (subject) => {
      await page.goto(searchAddress(subject));
      const row = page.locator(rows).filter({ hasText: subject }).first();
      const none = page.getByText("No messages matched your search", { exact: false });
      const found = await Promise.race([
        row.waitFor({ state: "visible", timeout: 30_000 }).then(() => true),
        none.waitFor({ state: "visible", timeout: 30_000 }).then(() => false),
      ]).catch(() => null);
      if (found === false) return false;
      if (found === null)
        throw new Error("Gmail showed neither a row for this subject nor “No messages matched your search”.");
      await row.click();
      await page.locator(".adn, .h7").first().waitFor({ state: "attached", timeout: 30_000 });
      return true;
    },
  };
}

async function run({ account, connect }) {
  let browser = null;
  let context;
  let page;
  if (connect) {
    browser = await chromium.connectOverCDP(connect);
    context = browser.contexts()[0];
    page = await context.newPage();
  } else {
    if (!existsSync(PROFILE)) throw new Error("No test profile yet. Run npm run smoke:live -- --login first.");
    const { userDataDir, options } = launchOptions({
      profile: PROFILE,
      extension: EXTENSION,
      executable: process.env.PHISHING_TEST_CHROMIUM || undefined,
    });
    context = await chromium.launchPersistentContext(userDataDir, options);
    page = context.pages()[0] ?? (await context.newPage());
  }
  context.setDefaultTimeout(30_000);
  try {
    const outcome = await runSmoke({ page, context, account, open: liveOpen(page), styles: await bannerStyles() });
    if (outcome.stopped) {
      console.error(outcome.stopped);
      return 1;
    }
    console.log(formatResults(outcome.results));
    if (outcome.diagnostics) {
      console.log("\nDiagnostics (the same as Copy diagnostics: counts only, no mail text):\n" + outcome.diagnostics);
      return 1;
    }
    return 0;
  } finally {
    // An attached browser belongs to the owner: only the tab this run opened is closed.
    if (browser) {
      await page.close().catch(() => {});
      await browser.close().catch(() => {});
    } else await context.close();
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  process.exitCode = args.mode === "login" ? await login() : await run(args);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
