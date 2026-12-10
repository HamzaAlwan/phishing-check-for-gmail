// The pure parts of `npm run smoke:live` (ROADMAP 2.15). The checks themselves run against the saved Gmail page in
// tests/browser/smoke-live.test.js.
import assert from "node:assert/strict";
import test from "node:test";
import {
  CASES,
  accountFromLabel,
  accountFromTitle,
  formatResults,
  isSignInPage,
  sameAccount,
  searchAddress,
} from "../scripts/smoke-checks.mjs";
import { launchOptions, loginCommand, parseArgs } from "../scripts/smoke-live.mjs";

test("arguments: --login alone, or --account with an optional --connect", () => {
  assert.deepEqual(parseArgs(["--login"]), { mode: "login" });
  assert.deepEqual(parseArgs(["--account", "Smoke.Test@gmail.com"]), {
    mode: "run",
    account: "Smoke.Test@gmail.com",
    connect: null,
  });
  assert.deepEqual(parseArgs(["--connect", "http://127.0.0.1:9222", "--account", "smoke@gmail.com"]), {
    mode: "run",
    account: "smoke@gmail.com",
    connect: "http://127.0.0.1:9222",
  });
});

test("arguments: anything else is refused with a sentence that says what to type", () => {
  const refused = (args, pattern) => assert.throws(() => parseArgs(args), pattern, args.join(" "));
  refused([], /--login.*--account/u);
  refused(["--bogus"], /Unknown argument: --bogus/u);
  refused(["--account", "smoke@gmail.com", "extra"], /Unknown argument: extra/u);
  refused(["--login", "--account", "smoke@gmail.com"], /--login takes no other argument/u);
  refused(["--login", "--connect", "http://127.0.0.1:9222"], /--login takes no other argument/u);
  refused(["--account"], /--account needs the test account's address/u);
  refused(["--account", "--connect"], /--account needs the test account's address/u);
  refused(["--account", "not-an-address"], /--account needs the test account's address/u);
  refused(["--connect", "http://127.0.0.1:9222"], /--account is required/u);
  refused(["--account", "smoke@gmail.com", "--connect"], /--connect needs/u);
  refused(["--account", "smoke@gmail.com", "--connect", "file:///etc/passwd"], /--connect needs/u);
  refused(["--account", "a@gmail.com", "--account", "b@gmail.com"], /--account is given twice/u);
});

test("the case table: one required message and two optional extras, each with what to send", () => {
  assert.deepEqual(
    CASES.map(({ id, subject, required }) => [id, subject, required]),
    [
      ["mismatch", "GPC smoke mismatch", true],
      ["plain", "GPC smoke plain", false],
      ["attachment", "GPC smoke attachment", false],
    ],
  );
  for (const item of CASES) assert.ok(item.send.length > 20, item.id);
  assert.match(CASES[0].send, /example\.com.*https:\/\/example\.net/u);
});

test("a subject becomes Gmail's search address for that exact subject", () => {
  assert.equal(
    searchAddress("GPC smoke plain"),
    "https://mail.google.com/mail/u/0/#search/subject%3A%22GPC%20smoke%20plain%22",
  );
});

test("the signed-in address is read from the title, or from the account button's label", () => {
  assert.equal(accountFromTitle("Inbox (3) - smoke.test@gmail.com - Gmail"), "smoke.test@gmail.com");
  assert.equal(
    accountFromTitle("Re: a - b - c - smoke.test@gmail.com - Gmail"),
    "smoke.test@gmail.com",
    "a subject with dashes",
  );
  assert.equal(accountFromTitle("Synthetic Gmail thread"), null);
  assert.equal(accountFromTitle("Inbox - Gmail"), null);
  assert.equal(accountFromTitle(""), null);
  assert.equal(accountFromLabel("Google Account: Smoke Test  \n(smoke.test@gmail.com)"), "smoke.test@gmail.com");
  assert.equal(accountFromLabel("Google apps"), null);
  assert.equal(accountFromLabel(null), null);
});

test("accounts compare case-insensitively and an unknown address never matches", () => {
  assert.equal(sameAccount("Smoke.Test@Gmail.com", " smoke.test@gmail.com "), true);
  assert.equal(sameAccount("owner@gmail.com", "smoke.test@gmail.com"), false);
  assert.equal(sameAccount(null, "smoke.test@gmail.com"), false);
  assert.equal(sameAccount("", ""), false);
});

test("a redirect away from Gmail to another Google page means the profile is not signed in", () => {
  assert.equal(isSignInPage("https://accounts.google.com/v3/signin/identifier?continue=x"), true);
  assert.equal(isSignInPage("https://mail.google.com/mail/u/0/#inbox"), false);
  assert.equal(isSignInPage("https://workspace.google.com/intl/en/gmail/"), true, "Gmail's product page");
  assert.equal(isSignInPage("about:blank"), false);
  assert.equal(isSignInPage("not a url"), false);
});

test("the result table lists every check, then each failure with what was expected, found and on screen", () => {
  const text = formatResults([
    { name: "Inbox: list rows", status: "pass", note: "5 rows" },
    {
      name: "Plain: label",
      status: "fail",
      expected: "Low risk in available checks",
      found: "Not fully checked",
      notes: "At failure: /mail/u/0/: Not fully checked",
    },
    { name: "Attachment: named in Details", status: "skip", note: "Send GPC smoke attachment" },
  ]);
  assert.equal(
    text,
    [
      "Check                         Result  Note",
      "Inbox: list rows              pass    5 rows",
      "Plain: label                  FAIL    see below",
      "Attachment: named in Details  skip    Send GPC smoke attachment",
      "",
      "1 passed, 1 failed, 1 skipped.",
      "",
      "FAILED: Plain: label",
      "  Expected: Low risk in available checks",
      "  Found: Not fully checked",
      "  At failure: /mail/u/0/: Not fully checked",
    ].join("\n"),
  );
  assert.match(formatResults([{ name: "A", status: "pass", note: "" }]), /1 passed, 0 failed, 0 skipped\.$/u);
});

test("--login starts the bundled Chromium itself, with the profile and the extension and no automation flag", () => {
  const { command, args } = loginCommand({
    executable: "/cache/chromium/Chromium",
    profile: "/repo/.smoke-profile",
    extension: "/repo/extension",
  });
  assert.equal(command, "/cache/chromium/Chromium");
  assert.deepEqual(args, [
    "--user-data-dir=/repo/.smoke-profile",
    "--disable-extensions-except=/repo/extension",
    "--load-extension=/repo/extension",
    "--no-first-run",
    "--no-default-browser-check",
    "--use-mock-keychain",
    "--password-store=basic",
    "https://mail.google.com/mail/u/0/",
  ]);
  for (const arg of args) assert.doesNotMatch(arg, /remote-debugging|enable-automation|headless/u);
});

test("the run opens the same profile headed through Playwright, keeping the same cookie store as --login", () => {
  const { userDataDir, options } = launchOptions({ profile: "/repo/.smoke-profile", extension: "/repo/extension" });
  assert.equal(userDataDir, "/repo/.smoke-profile");
  assert.deepEqual(options, {
    channel: "chromium",
    headless: false,
    executablePath: undefined,
    viewport: null,
    ignoreDefaultArgs: ["--enable-automation"],
    args: ["--disable-extensions-except=/repo/extension", "--load-extension=/repo/extension"],
  });
  assert.equal(
    launchOptions({ profile: "p", extension: "e", executable: "/x/chrome" }).options.executablePath,
    "/x/chrome",
  );
});
