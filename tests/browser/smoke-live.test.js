// Every check of `npm run smoke:live` (scripts/smoke-checks.mjs) run against the saved Gmail page: each passes on
// pages that satisfy it and fails, with a readable message, when its condition is broken. The navigation step is the
// only part that differs from live Gmail: here each subject is served as its own saved page.
import assert from "node:assert/strict";
import test from "node:test";
import { inbox, thread, withFixture } from "./harness.js";
import { OWN_ADDRESS, messageListPage } from "../fixtures/message-list.js";
import { bannerStyles, formatResults, runSmoke } from "../../scripts/smoke-checks.mjs";

const styles = await bannerStyles();
const ORIGINAL = [
  "Received: from relay.shop.example by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
  "Authentication-Results: mx.google.com; spf=pass smtp.mailfrom=shop.example; dkim=pass header.d=shop.example; dmarc=pass header.from=shop.example",
  "From: help@shop.example",
  "",
  "Body",
].join("\n");

const BODY =
  '<div class="a3s aiL"><p>Read the guide at <a href="https://support.shop.example/help">shop.example</a>.</p></div>';
function message(body, { attachment = "", style = "" } = {}) {
  assert.ok(thread.includes(BODY));
  return thread
    .replace("<title>Synthetic Gmail thread</title>", `<title>Message - ${OWN_ADDRESS} - Gmail</title>${style}`)
    .replace(BODY, `<div class="a3s aiL">${body}</div>`)
    .replace(
      "</article>",
      attachment ? `<div class="hq"><span class="aV3">${attachment}</span></div></article>` : "</article>",
    );
}

const PAGES = {
  inbox: messageListPage({ count: 5 }),
  "GPC smoke plain": message("<p>Hello, this is the plain smoke-test message.</p>"),
  "GPC smoke mismatch": message(
    '<p>Please see <a href="https://example.net" target="_blank" rel="noopener">example.com</a>.</p>',
  ),
  "GPC smoke attachment": message("<p>Here is the file.</p>", { attachment: "notes.txt" }),
};

// Serves the inbox or one subject's page in place of Gmail, and the original message for Check headers.
async function fixtureOpen({ gmail, context }, pages) {
  let current = pages.inbox;
  await context.route(
    (url) => url.href.split("#")[0] === inbox,
    (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: current }),
  );
  await context.route(
    (url) => url.searchParams.get("view") === "om",
    (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: "<pre>" + ORIGINAL + "</pre>" }),
  );
  const show = async (html, hash) => {
    current = html;
    await gmail.goto("about:blank");
    await gmail.goto(inbox + hash);
  };
  return {
    inbox: () => show(pages.inbox, "#inbox"),
    message: async (subject) => {
      if (!pages[subject]) return false;
      await show(pages[subject], "#inbox/FMfcgzSmoke" + subject.replaceAll(" ", ""));
      return true;
    },
  };
}

async function smoke(pages, { account = OWN_ADDRESS, mode } = {}) {
  let outcome;
  await withFixture(
    async (fixture) => {
      const open = await fixtureOpen(fixture, pages);
      outcome = await runSmoke({ page: fixture.gmail, context: fixture.context, account, open, styles });
    },
    thread,
    mode ? { mode } : {},
  );
  // The table goes to the run's output, so a saved run shows the real numbers.
  console.log(outcome.stopped ?? formatResults(outcome.results));
  return outcome;
}

const byName = (results, name) => {
  const found = results.find((item) => item.name === name);
  assert.ok(found, "no result named " + name + " in " + results.map((item) => item.name).join(", "));
  return found;
};

test("on pages that satisfy them, every check passes, in Manual mode too", async () => {
  const { stopped, results, diagnostics } = await smoke(PAGES);
  assert.equal(stopped, null);
  assert.deepEqual(
    results.map(({ name, status }) => [name, status]),
    [
      ["Inbox: the list reader finds rows", "pass"],
      ["Inbox: no “Checks are not running” notice", "pass"],
      ["Inbox: Gmail's styles move no banner part", "skip"],
      ["Mismatch: the message is checked", "pass"],
      ["Mismatch: label", "pass"],
      ["Mismatch: Details lists the link mismatch", "pass"],
      ["Mismatch: the link is marked", "pass"],
      ["Mismatch: a click asks, Cancel stays", "pass"],
      ["Mismatch: headers retrieved and read", "pass"],
      ["Mismatch message: no “Checks are not running” notice", "pass"],
      ["Mismatch message: Gmail's styles move no banner part", "pass"],
      ["Plain: the message is checked", "pass"],
      ["Plain: label", "pass"],
      ["Plain: no banner on screen", "pass"],
      ["Attachment: the message is checked", "pass"],
      ["Attachment: named in Details when a rule uses it", "pass"],
    ],
  );
  assert.equal(byName(results, "Inbox: the list reader finds rows").note, "5 rows, 5 senders");
  assert.equal(byName(results, "Mismatch: headers retrieved and read").note, "SPF pass, DKIM pass, DMARC pass");
  assert.match(
    byName(results, "Mismatch message: Gmail's styles move no banner part").note,
    /^1 banner\(s\), [1-9]\d* list part/u,
  );
  assert.match(
    byName(results, "Attachment: named in Details when a rule uses it").note,
    /^no rule uses the attachment/u,
  );
  assert.equal(diagnostics, null);
});

test("an attachment a rule uses must be named in Details, and is", async () => {
  const pages = {
    ...PAGES,
    "GPC smoke attachment": message("<p>Here is the report.</p>", { attachment: "report.docm" }),
  };
  const { results } = await smoke(pages, { mode: "automatic" });
  assert.equal(byName(results, "Attachment: named in Details when a rule uses it").note, "Details names report.docm");
  assert.ok(results.every(({ status }) => status !== "fail"));
});

test("a renamed Gmail sender class fails the header check and the plain label, and prints what was on screen and the diagnostics", async () => {
  const pages = {
    ...PAGES,
    "GPC smoke plain": PAGES["GPC smoke plain"].replace('class="gD"', 'class="gX"'),
    "GPC smoke mismatch": PAGES["GPC smoke mismatch"].replace('class="gD"', 'class="gX"'),
  };
  const { results, diagnostics } = await smoke(pages, { mode: "automatic" });
  const headers = byName(results, "Mismatch: headers retrieved and read");
  assert.equal(headers.status, "fail");
  assert.equal(headers.expected, "Headers retrieved, and SPF, DKIM and DMARC each read (none Unavailable)");
  assert.match(headers.found, /^the header button reads "Check headers"; The sender address is unavailable\./u);
  const label = byName(results, "Plain: label");
  assert.equal(label.status, "fail");
  assert.equal(label.expected, "No strong warning signs");
  assert.equal(label.found, "Unable to check");
  assert.match(label.notes, /^At failure: .*Unable to check/u);
  assert.match(
    formatResults(results),
    /FAILED: Plain: label\n {2}Expected: No strong warning signs\n {2}Found: Unable to check\n {2}At failure: /u,
  );

  const parsed = JSON.parse(diagnostics);
  assert.equal(parsed.extension, "Phishing Check for Gmail");
  assert.equal(parsed.version, "1.0.0");
  assert.equal(parsed.selectors["SENDER .gD[email]"], 0);
  assert.equal(parsed.selectors["MESSAGE .adn"], 1);
  for (const secret of ["help@shop.example", "Example Support", "example.net", "GPC smoke", OWN_ADDRESS])
    assert.equal(diagnostics.includes(secret), false, secret);
});

test("a renamed Gmail body class fails the banner check and skips that message's other checks", async () => {
  const pages = {
    ...PAGES,
    "GPC smoke mismatch": PAGES["GPC smoke mismatch"]
      .replace('class="ii gt"', 'class="ii zz"')
      .replace('class="a3s aiL"', 'class="zz9"'),
  };
  const { results, diagnostics } = await smoke(pages, { mode: "automatic" });
  const banner = byName(results, "Mismatch: the message is checked");
  assert.equal(banner.status, "fail");
  assert.equal(banner.expected, "a checked result in the banner");
  assert.match(
    banner.found,
    /^the banner still reads “Not checked”; the extension's body selector \(\.a3s, \.ii\.gt, \.adP\) matches 0 element/u,
  );
  assert.match(banner.notes, /^At failure: .*Not checked/u);
  assert.deepEqual(byName(results, "Mismatch: other checks"), {
    name: "Mismatch: other checks",
    status: "skip",
    note: "not run: no checked banner",
  });
  assert.equal(byName(results, "Plain: label").status, "pass");
  assert.equal(JSON.parse(diagnostics).selectors["BODY .a3s"], 0);
});

test("a Gmail list style that indents the banner's list items, or a style that pushes a part outside, fails the layout check", async () => {
  const { "GPC smoke plain": _plain, ...rest } = PAGES;
  const pages = {
    ...rest,
    "GPC smoke mismatch": message(
      '<p>Please see <a href="https://example.net" target="_blank" rel="noopener">example.com</a>.</p>',
      // A rule stronger than the banner's own guard, because the banner resists an ordinary list rule, as it must on
      // live Gmail.
      {
        style:
          "<style>html body .gpc-banner li { margin-left: 15px !important } .gpc-banner-actions { margin-right: -300px }</style>",
      },
    ),
  };
  const { results } = await smoke(pages, { mode: "automatic" });
  const layout = byName(results, "Mismatch message: Gmail's styles move no banner part");
  assert.equal(layout.status, "fail");
  assert.match(layout.found, /li\.gpc-finding marginLeft 15px \(the extension's styles give 0px\)/u);
  assert.match(layout.found, /div\.gpc-banner-actions spans -?\d+ to \d+ px, the banner -?\d+ to \d+ px/u);
  assert.match(layout.notes, /^At failure: /u);
  assert.equal(byName(results, "Mismatch: label").status, "pass");
  assert.equal(byName(results, "Plain: message found").status, "skip");
});

test("a signed-in address that differs from --account stops the run before any check", async () => {
  const { stopped, results } = await smoke(PAGES, { account: "smoke.test@gmail.com" });
  assert.equal(
    stopped,
    `Stopped before any check: this browser is signed in to ${OWN_ADDRESS}, not smoke.test@gmail.com. The smoke test runs only on the account named by --account.`,
  );
  assert.deepEqual(results, []);
});

test("a missing required message fails and says what to send; a missing optional one is skipped", async () => {
  const { "GPC smoke mismatch": _mismatch, "GPC smoke attachment": _attachment, ...pages } = PAGES;
  const { results } = await smoke(pages, { mode: "automatic" });
  const missing = byName(results, "Mismatch: message found");
  assert.equal(missing.status, "fail");
  assert.equal(missing.expected, "a message with the subject “GPC smoke mismatch” in the test account");
  assert.match(
    missing.found,
    /^none; send the test account an email with that subject: Rich text whose words example\.com are a link to https:\/\/example\.net/u,
  );
  const optional = byName(results, "Attachment: message found");
  assert.equal(optional.status, "skip");
  assert.match(optional.note, /^optional; to check it, send “GPC smoke attachment”/u);
  assert.equal(byName(results, "Plain: label").status, "pass");
});
