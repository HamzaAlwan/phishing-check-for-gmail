// The checks `npm run smoke:live` makes on live Gmail (ROADMAP 2.15), written as functions of a Playwright page so
// tests/browser/smoke-live.test.js can run every one of them against the saved Gmail page. They only navigate and
// read. They click only a message row (in the navigation step), the extension's own buttons, and a flagged link
// followed by Cancel in the extension's own dialog; never the address in it.
import { readFile } from "node:fs/promises";
import { failureNotes } from "../tests/browser/harness.js";
import { gmailDiagnostics } from "../src/providers/gmail-diagnostics.js";
import { LIST_SELECTORS } from "../src/providers/gmail-list.js";
import { SELECTORS } from "../src/providers/gmail.js";
import { isThreadView } from "../src/session/health.js";

export const GMAIL = "https://mail.google.com/mail/u/0/";

// The messages the owner sends to the test account once: one is enough, the other two are optional extras. `send` is
// what docs/development.md and a missing-message failure say.
export const CASES = [
  {
    id: "mismatch",
    subject: "GPC smoke mismatch",
    required: true,
    send: "Rich text whose words example.com are a link to https://example.net (Gmail's insert-link control).",
    link: { text: "example.com", destination: "example.net" },
  },
  {
    id: "plain",
    subject: "GPC smoke plain",
    required: false,
    send: "Plain text with no links, for example “Hello, this is the plain smoke-test message.”",
  },
  {
    id: "attachment",
    subject: "GPC smoke attachment",
    required: false,
    send: "Any short text with one small attachment, for example a text file.",
  },
];

export function searchAddress(subject) {
  return GMAIL + "#search/" + encodeURIComponent(`subject:"${subject}"`);
}

const ADDRESS = /^[^\s@()]+@[^\s@()]+\.[^\s@()]+$/u;

// Gmail's title ends "… - address - Gmail"; a subject before it may hold dashes of its own.
export function accountFromTitle(title) {
  const parts = String(title ?? "").split(" - ");
  if (parts.length < 3 || parts.at(-1).trim() !== "Gmail") return null;
  const address = parts.at(-2).trim();
  return ADDRESS.test(address) ? address : null;
}

// The account button's label, "Google Account: Name (address)".
export function accountFromLabel(label) {
  const match = /\(([^\s@()]+@[^\s@()]+\.[^\s@()]+)\)/u.exec(String(label ?? ""));
  return match ? match[1] : null;
}

export function sameAccount(found, expected) {
  const clean = (value) =>
    String(value ?? "")
      .trim()
      .toLowerCase();
  return clean(found) !== "" && clean(found) === clean(expected);
}

// Signed out, Gmail sends the browser to Google's sign-in page or to Gmail's product page: anything but Gmail itself.
export function isSignInPage(url) {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && hostname.endsWith(".google.com") && hostname !== "mail.google.com";
  } catch {
    return false;
  }
}

const RESULT_WORDS = { pass: "pass", fail: "FAIL", skip: "skip" };

// A plain-text table, a count line, then for each failure what was expected, what was found and what was on screen.
export function formatResults(results) {
  const rows = [
    ["Check", "Result", "Note"],
    ...results.map((item) => [
      item.name,
      RESULT_WORDS[item.status],
      item.status === "fail" ? "see below" : (item.note ?? ""),
    ]),
  ];
  const widths = [0, 1].map((column) => Math.max(...rows.map((row) => row[column].length)));
  const lines = rows.map((row) => [row[0].padEnd(widths[0]), row[1].padEnd(widths[1]), row[2]].join("  "));
  const count = (status) => results.filter((item) => item.status === status).length;
  lines.push("", `${count("pass")} passed, ${count("fail")} failed, ${count("skip")} skipped.`);
  for (const item of results.filter(({ status }) => status === "fail")) {
    lines.push("", "FAILED: " + item.name, "  Expected: " + item.expected, "  Found: " + item.found);
    if (item.notes) lines.push("  " + item.notes);
  }
  return lines.join("\n");
}

// ---- The checks on a page. Each throws a CheckFailed, or returns { note } or { skip }.

class CheckFailed extends Error {
  constructor(expected, found) {
    super(found);
    this.expected = expected;
    this.found = found;
  }
}
const fail = (expected, found) => {
  throw new CheckFailed(expected, found);
};

const BANNER = ".gpc-banner";
const LABEL = ".gpc-banner .gpc-label";
const HEALTH = ".gpc-health";
const NOT_RUNNING = "Checks are not running";

// The extension's three content stylesheets, as the manifest lists them, for the layout check's clean frame.
export async function bannerStyles(manifestUrl = new URL("../extension/manifest.json", import.meta.url)) {
  const manifest = JSON.parse(await readFile(manifestUrl, "utf8"));
  const files = manifest.content_scripts.flatMap((script) => script.css ?? []);
  return Promise.all(files.map((file) => readFile(new URL(file, manifestUrl), "utf8")));
}

// The first banner's result, after asking for a check when the extension is in Manual mode.
async function checkedLabel(page) {
  await page.locator(LABEL).first().waitFor({ state: "attached" });
  const scan = page.locator(BANNER).first().locator(".gpc-scan-button");
  if (await scan.isVisible()) await scan.click();
  const checked = await page
    .waitForFunction((selector) => {
      const text = document.querySelector(selector)?.textContent ?? "";
      return text !== "" && text !== "Not checked";
    }, LABEL)
    .then(
      () => true,
      () => false,
    );
  if (!checked) {
    const bodies = await page.evaluate((selector) => document.querySelectorAll(selector).length, SELECTORS.BODY);
    fail(
      "a checked result in the banner",
      `the banner still reads “Not checked”; the extension's body selector (${SELECTORS.BODY}) matches ${bodies} element(s)`,
    );
  }
  return (await page.locator(LABEL).first().textContent()).trim();
}

export async function checkBanner(page) {
  const found = await page
    .locator(LABEL)
    .first()
    .waitFor({ state: "attached" })
    .then(
      () => true,
      () => false,
    );
  if (!found) {
    const messages = await page.evaluate((selector) => document.querySelectorAll(selector).length, SELECTORS.MESSAGE);
    fail(
      "a Phishing Check banner on the open message",
      `no banner; the extension's message selector (${SELECTORS.MESSAGE}) matches ${messages} element(s)`,
    );
  }
  return { note: await checkedLabel(page) };
}

export async function checkLabel(page, expected) {
  const label = await checkedLabel(page);
  if (label !== expected) fail(expected, label);
  return { note: label };
}

// A result without a warning draws no banner in Automatic mode (src/session/silence.js). In Manual mode the banner
// holds the button that started this check, so it stays.
export async function checkQuietBanner(page) {
  const banner = page.locator(BANNER).first();
  if ((await banner.getAttribute("data-mode")) === "manual")
    return { note: "Manual mode: the banner holds its button" };
  if (await banner.isVisible()) fail("no banner on screen", "the banner is on screen");
  return { note: "no banner on screen" };
}

export async function checkNoHealthNotice(page) {
  const text = await page.evaluate((selector) => document.querySelector(selector)?.innerText ?? "", HEALTH);
  if (text) fail(`no “${NOT_RUNNING}” notice`, text.replace(/\s+/gu, " ").trim().slice(0, 200));
  return { note: "no notice" };
}

export async function checkListRows(page) {
  // Live Gmail draws the list after the page loads.
  await page
    .locator(LIST_SELECTORS.LIST_ROW)
    .first()
    .waitFor({ state: "attached" })
    .catch(() => {});
  const counts = await page.evaluate(
    (selectors) => Object.values(selectors).map((selector) => document.querySelectorAll(selector).length),
    LIST_SELECTORS,
  );
  if (!counts[0])
    fail(`at least one inbox row matching ${LIST_SELECTORS.LIST_ROW}`, `0 rows, ${counts[1]} sender element(s)`);
  return { note: `${counts[0]} rows, ${counts[1]} senders` };
}

// After Check headers the banner says Headers retrieved, and SPF, DKIM and DMARC each have a result.
export async function checkHeaders(page) {
  await checkedLabel(page);
  const banner = page.locator(BANNER).first();
  const button = banner.locator(".gpc-header-button");
  // The automatic header check (on by default) may still be running: let it finish first. A failed automatic check
  // is quiet and leaves Check headers, so the click below then shows why it failed.
  await page
    .waitForFunction(
      () => {
        const button = document.querySelector(".gpc-banner .gpc-header-button");
        return button?.textContent === "Headers retrieved" || button?.getAttribute("aria-disabled") !== "true";
      },
      null,
      { timeout: 30_000 },
    )
    .catch(() => {});
  if ((await button.textContent()) === "Check headers") await button.click();
  const expected = "Headers retrieved, and SPF, DKIM and DMARC each read (none Unavailable)";
  const retrieved = await page
    .waitForFunction(
      () => {
        const button = document.querySelector(".gpc-banner .gpc-header-button");
        if (button?.textContent === "Headers retrieved") return "retrieved";
        // A finished check that failed says why in the banner's status line.
        const notice = document.querySelector(".gpc-banner .gpc-feedback")?.textContent.trim();
        return button?.getAttribute("aria-disabled") !== "true" && notice ? "failed" : false;
      },
      null,
      { timeout: 30_000 },
    )
    .then(
      async (handle) => (await handle.jsonValue()) === "retrieved",
      () => false,
    );
  if (!retrieved) {
    const notice = (await banner.locator(".gpc-feedback").textContent()).trim();
    fail(
      expected,
      "the header button reads " + JSON.stringify(await button.textContent()) + (notice ? "; " + notice : ""),
    );
  }
  // The results row, or the summary sentence that stands for a row of Unavailable.
  await page
    .waitForFunction(() => document.querySelector(".gpc-banner .gpc-auth-methods dd"), null, { timeout: 5000 })
    .catch(() => {});
  const methods = await banner.locator(".gpc-auth-methods > div").evaluateAll((items) =>
    items.map((item) => ({
      method: item.querySelector("dt").textContent.trim(),
      status: item.querySelector("dd").dataset.status,
    })),
  );
  const shown = methods.map(({ method, status }) => method + " " + status).join(", ");
  if (methods.length === 0)
    fail(expected, (await banner.locator(".gpc-summary").innerText()).replace(/\s+/gu, " ").trim());
  const names = methods.map(({ method }) => method).join(",");
  if (names !== "SPF,DKIM,DMARC" || methods.some(({ status }) => status === "unavailable")) fail(expected, shown);
  return { note: shown };
}

export async function checkMismatchDetails(page, { text, destination }) {
  await checkedLabel(page);
  const findings = await page
    .locator(".gpc-banner .gpc-details .gpc-finding")
    .evaluateAll((items) =>
      items.map((item) => (item.querySelector(".gpc-finding-line") ?? item).textContent.replace(/\s+/gu, " ").trim()),
    );
  const finding = findings.find((line) => line.includes(text) && line.includes(destination));
  if (!finding)
    fail(
      `a finding in Details naming the link text ${text} and the destination ${destination}`,
      findings.length ? findings.join(" | ").slice(0, 300) : "no findings in Details",
    );
  return { note: finding.slice(0, 80) };
}

// The anchor the link guard marks: it carries data-gpc-flag (src/ui/link-guard.js) and Gmail keeps the address in href.
const flaggedLink = (page, destination) =>
  page.locator(`[role="main"] a[data-gpc-flag][href*="${destination}"], main a[data-gpc-flag][href*="${destination}"]`);

export async function checkLinkMarked(page, { destination }) {
  const link = flaggedLink(page, destination).first();
  const marked = await link.waitFor({ state: "attached", timeout: 10_000 }).then(
    () => true,
    () => false,
  );
  if (!marked) {
    const links = await page.evaluate((host) => document.querySelectorAll(`a[href*="${host}"]`).length, destination);
    fail(
      `the link to ${destination} marked by the link guard (data-gpc-flag)`,
      `${links} link(s) to ${destination}, none marked`,
    );
  }
  return { note: "data-gpc-flag=" + (await link.getAttribute("data-gpc-flag")) };
}

// Clicks the flagged link, expects the extension's dialog, and presses Cancel; never the address.
export async function checkLinkCancel(page, context, { destination }) {
  const expected =
    "the extension's “Check this link before opening it” dialog; Cancel keeps Gmail open and opens no tab";
  const before = context.pages().length;
  const address = page.url();
  const opened = [];
  const onPage = (tab) => opened.push(tab);
  context.on("page", onPage);
  try {
    await flaggedLink(page, destination).first().click();
    const dialog = page.getByRole("alertdialog");
    const asked = await dialog
      .filter({ hasText: "Check this link before opening it" })
      .waitFor({ timeout: 5000 })
      .then(
        () => true,
        () => false,
      );
    if (!asked) fail(expected, opened.length ? "a new tab opened without a question" : "no dialog appeared");
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    await page.waitForTimeout(500);
    if (opened.length || context.pages().length !== before) fail(expected, "a new tab opened after Cancel");
    if (new URL(page.url()).origin !== new URL(address).origin) fail(expected, "the page left Gmail for " + page.url());
    return { note: "asked; Cancel stayed" };
  } finally {
    context.off("page", onPage);
    // A tab the extension failed to stop is closed again, unread.
    for (const tab of opened) await tab.close().catch(() => {});
  }
}

// Gmail's own styles must not move the banner's parts: every visible element lies within the banner's left and right
// edges (1 px tolerance), and every list and list item keeps the margin-left and padding-left that the extension's own
// stylesheets give it. That expectation is measured on a copy of the same banner in a same-origin about:blank frame
// that holds only those stylesheets (constructed sheets and imported nodes, so Gmail's content security policy and
// Trusted Types allow it), then the frame is removed.
export async function checkLayout(page, styles) {
  const found = await page.evaluate((sheets) => {
    const describe = (node) =>
      node.tagName.toLowerCase() +
      [...node.classList]
        .filter((name) => name.startsWith("gpc-"))
        .map((name) => "." + name)
        .join("");
    const banners = [...document.querySelectorAll(".gpc-banner")];
    const outside = [];
    const lists = [];
    if (!banners.length) return { banners: 0, outside, lists, measured: 0 };
    const frame = document.createElement("iframe");
    Object.assign(frame.style, {
      position: "fixed",
      left: "-10000px",
      top: "0",
      width: "800px",
      height: "50px",
      border: "0",
    });
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    document.body.append(frame);
    let measured = 0;
    try {
      const clean = frame.contentDocument;
      clean.adoptedStyleSheets = sheets.map((text) => {
        const sheet = new frame.contentWindow.CSSStyleSheet();
        sheet.replaceSync(text);
        return sheet;
      });
      for (const banner of banners) {
        const edge = banner.getBoundingClientRect();
        for (const node of banner.querySelectorAll("*")) {
          if (!node.checkVisibility({ visibilityProperty: true })) continue;
          const box = node.getBoundingClientRect();
          if (box.width === 0 && box.height === 0) continue;
          if (box.left < edge.left - 1 || box.right > edge.right + 1)
            outside.push(
              `${describe(node)} spans ${Math.round(box.left)} to ${Math.round(box.right)} px, the banner ${Math.round(edge.left)} to ${Math.round(edge.right)} px`,
            );
        }
        const copy = clean.importNode(banner, true);
        clean.body.append(copy);
        const live = [...banner.querySelectorAll("ul, li")];
        const own = [...copy.querySelectorAll("ul, li")];
        live.forEach((node, index) => {
          const is = getComputedStyle(node);
          const should = frame.contentWindow.getComputedStyle(own[index]);
          measured++;
          for (const property of ["marginLeft", "paddingLeft"])
            if (is[property] !== should[property])
              lists.push(
                `${describe(node)} ${property} ${is[property]} (the extension's styles give ${should[property]})`,
              );
        });
        copy.remove();
      }
    } finally {
      frame.remove();
    }
    return { banners: banners.length, outside, lists, measured };
  }, styles);
  if (!found.banners) return { skip: "no banner on this page" };
  const problems = [...found.lists, ...found.outside];
  if (problems.length)
    fail(
      "every banner part within the banner's edges, and lists indented only by the extension's own styles",
      problems.slice(0, 6).join("; ") + (problems.length > 6 ? `; and ${problems.length - 6} more` : ""),
    );
  return { note: `${found.banners} banner(s), ${found.measured} list part(s) measured` };
}

export async function checkAttachment(page) {
  await checkedLabel(page);
  const names = await page.evaluate((selector) => {
    const main = document.querySelector('[role="main"], main') ?? document;
    return [...main.querySelectorAll(selector)]
      .map((node) => (node.getAttribute("data-filename") || node.textContent || "").trim())
      .filter(Boolean);
  }, SELECTORS.ATTACHMENTS);
  if (!names.length)
    fail(`an attachment found by the extension's attachment selectors (${SELECTORS.ATTACHMENTS})`, "none found");
  const files = await page.evaluate(() => {
    const block = [...document.querySelectorAll(".gpc-banner .gpc-group-block")].find(
      (node) => node.querySelector(".gpc-group")?.textContent.trim() === "Files",
    );
    return block ? block.textContent.replace(/\s+/gu, " ").trim() : null;
  });
  if (files === null) return { note: `no rule uses the attachment (${names.length} found)` };
  if (!names.some((name) => files.includes(name)))
    fail(`Details naming the attachment (${names.join(", ")})`, "Files: " + files.slice(0, 200));
  return { note: "Details names " + names.find((name) => files.includes(name)) };
}

// ---- The account guard.

export async function signedInAccount(page) {
  if (isSignInPage(page.url())) return { signedIn: false, address: null };
  const fromTitle = await page
    .waitForFunction(() => / - Gmail$/u.test(document.title) && document.title, null, { timeout: 20_000 })
    .then((handle) => handle.jsonValue())
    .catch(() => "");
  if (isSignInPage(page.url())) return { signedIn: false, address: null };
  const address =
    accountFromTitle(fromTitle) ??
    accountFromLabel(
      await page
        .locator('a[aria-label^="Google Account"]')
        .first()
        .getAttribute("aria-label", { timeout: 5000 })
        .catch(() => null),
    );
  return { signedIn: true, address };
}

export function accountProblem({ signedIn, address }, account) {
  if (!signedIn)
    return "Not signed in: Gmail sent the browser to Google's sign-in page. Run npm run smoke:live -- --login, sign in to the test account by hand, close that browser, then run this again.";
  if (!sameAccount(address, account))
    return `Stopped before any check: this browser is signed in to ${address ?? "an account whose address could not be read"}, not ${account}. The smoke test runs only on the account named by --account.`;
  return null;
}

// ---- Diagnostics: the same JSON as Copy diagnostics, built by the extension's own function from the page's counts.

export async function diagnostics(page) {
  const asked = [];
  gmailDiagnostics({ querySelectorAll: (selector) => (asked.push(selector), []) }, {});
  const counts = await page
    .evaluate((selectors) => selectors.map((selector) => document.querySelectorAll(selector).length), asked)
    .catch(() => asked.map(() => 0));
  const manifest = JSON.parse(await readFile(new URL("../extension/manifest.json", import.meta.url), "utf8"));
  const byName = new Map(asked.map((selector, index) => [selector, counts[index]]));
  return gmailDiagnostics(
    { querySelectorAll: (selector) => ({ length: byName.get(selector) ?? 0 }) },
    {
      version: manifest.version,
      threadView: isThreadView(new URL(page.url()).hash),
      // Only the running extension counts unreadable threads; the notice's own Copy diagnostics shows it.
      unreadableThreads: null,
    },
  );
}

// ---- The run. `open.inbox()` shows the inbox; `open.message(subject)` opens the first message with that subject
// and returns false when there is none. Live Gmail and the saved-page tests each supply their own.

export async function runSmoke({ page, context, account, open, styles }) {
  const results = [];
  // The diagnostics are taken on the page of the first failure, where the broken selector shows.
  let firstFailure = null;
  const run = async (name, expected, check) => {
    try {
      const outcome = (await check()) ?? {};
      if (outcome.skip !== undefined) results.push({ name, status: "skip", note: outcome.skip });
      else results.push({ name, status: "pass", note: outcome.note ?? "" });
    } catch (error) {
      const known = error instanceof CheckFailed;
      results.push({
        name,
        status: "fail",
        expected: known ? error.expected : expected,
        found: known ? error.found : error.message.split("\n")[0],
        notes: await failureNotes(context),
      });
      firstFailure ??= await diagnostics(page);
    }
  };
  const wholePage = async (where) => {
    await run(`${where}: no “${NOT_RUNNING}” notice`, `no “${NOT_RUNNING}” notice`, () => checkNoHealthNotice(page));
    await run(`${where}: Gmail's styles move no banner part`, "the banner's layout untouched by Gmail", () =>
      checkLayout(page, styles),
    );
  };

  await open.inbox();
  const stopped = accountProblem(await signedInAccount(page), account);
  if (stopped) return { stopped, results, diagnostics: null };

  await run("Inbox: the list reader finds rows", "inbox rows", () => checkListRows(page));
  await wholePage("Inbox");

  for (const item of CASES) {
    const title = item.id[0].toUpperCase() + item.id.slice(1);
    let opened;
    try {
      opened = await open.message(item.subject);
    } catch (error) {
      results.push({
        name: `${title}: message opened`,
        status: item.required ? "fail" : "skip",
        ...(item.required
          ? {
              expected: `the message with the subject “${item.subject}” opened from Gmail's search`,
              found: error.message.split("\n")[0],
              notes: await failureNotes(context),
            }
          : { note: "could not open it: " + error.message.split("\n")[0] }),
      });
      if (item.required) firstFailure ??= await diagnostics(page);
      continue;
    }
    if (!opened) {
      if (item.required) {
        results.push({
          name: `${title}: message found`,
          status: "fail",
          expected: `a message with the subject “${item.subject}” in the test account`,
          found: `none; send the test account an email with that subject: ${item.send}`,
          notes: "",
        });
        firstFailure ??= await diagnostics(page);
      } else
        results.push({
          name: `${title}: message found`,
          status: "skip",
          note: `optional; to check it, send “${item.subject}”: ${item.send}`,
        });
      continue;
    }
    await run(`${title}: the message is checked`, "a checked message", () => checkBanner(page));
    // Without a checked banner every other check of this message would only wait and fail the same way.
    if (results.at(-1).status === "fail") {
      results.push({ name: `${title}: other checks`, status: "skip", note: "not run: no checked banner" });
      continue;
    }
    if (item.id === "mismatch") {
      await run(`${title}: label`, "Suspicious", () => checkLabel(page, "Suspicious"));
      await run(`${title}: Details lists the link mismatch`, "a link mismatch finding", () =>
        checkMismatchDetails(page, item.link),
      );
      await run(`${title}: the link is marked`, "a marked link", () => checkLinkMarked(page, item.link));
      await run(`${title}: a click asks, Cancel stays`, "a dialog and Cancel", () =>
        checkLinkCancel(page, context, item.link),
      );
      await run(`${title}: headers retrieved and read`, "Headers retrieved", () => checkHeaders(page));
      await wholePage(title + " message");
    } else if (item.id === "plain") {
      await run(`${title}: label`, "No strong warning signs", () => checkLabel(page, "No strong warning signs"));
      await run(`${title}: no banner on screen`, "no banner on screen", () => checkQuietBanner(page));
    } else {
      await run(`${title}: named in Details when a rule uses it`, "the attachment", () => checkAttachment(page));
    }
  }
  return { stopped: null, results, diagnostics: firstFailure };
}
