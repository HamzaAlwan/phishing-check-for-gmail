// Gmail's own alert box (`.bzp`) on the saved Gmail page. The markup follows a real Gmail page saved on 2026-11-25:
// inside the message, after the header and before the body container, Gmail renders its notice with a heading
// (`h2.bzu`) and a sentence (`p.bzD`). That page showed the spam notice; the danger notices are built with the same
// structure and Google's documented wording.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { withArticles } from "./contrast.js";
import { askForCheck, assertSilent, withFixture } from "./harness.js";

const reader = await readFile(new URL("../../src/providers/gmail.js", import.meta.url), "utf8");

const box = (heading, sentence, variant = "bzx") =>
  `<div class="qQVYZb"><div class="bzp ${variant} bzQ"><div class="bzs">` +
  `<h2 class="bzu">${heading} </h2><p class="bzD">${sentence}</p>` +
  `<div><button class="bzq bzr IdsTHf">Report not spam</button></div></div>` +
  `<div class="a2l"><div class="a2k a2g" role="img" tabindex="0" aria-haspopup="true"></div>` +
  `<div class="a2m a2r"><div class="a2E">Security alerts in Gmail</div>` +
  `<div class="a2n">To help protect your personal information, Gmail alerts you when an email seems like spam. ` +
  `<a class="a2o" role="link">Learn more about this alert</a></div></div></div></div></div>`;

const SPAM = box(
  "Why is this message in spam?",
  "This message is similar to messages that were identified as spam in the past.",
);
const SCAM = box("This message could be a scam", "Don’t reply or click any links.", "bzy");

let serial = 7000;
const message = (alert, body, { name = "Acme Shop", address = "news@acme-shop.example" } = {}) =>
  `<article class="adn ads"><header class="gE"><span class="gD" name="${name}" email="${address}">${name}</span></header>` +
  alert +
  `<div class="ii gt" data-message-id="#msg-f:${++serial}"><div class="a3s aiL">${body}</div></div></article>`;
const PLAIN = "<p>Our autumn sale starts on Friday. See you there.</p>";

async function readAlerts(page) {
  let alerts;
  await withFixture(
    async ({ gmail, context }) => {
      await context.route("https://mail.google.com/__reader__.js", (route) =>
        route.fulfill({ contentType: "text/javascript", body: reader }),
      );
      alerts = await gmail.evaluate(async () => {
        const { openMessages, readMessage } = await import("/__reader__.js");
        return openMessages(document.querySelector("main")).map((item) => readMessage(item).gmailAlert);
      });
    },
    page,
    { mode: null },
  );
  return alerts;
}

test("reader: the spam notice gives Gmail's heading and sentence, trimmed", async () => {
  assert.deepEqual(await readAlerts(withArticles(message(SPAM, PLAIN))), [
    {
      heading: "Why is this message in spam?",
      sentence: "This message is similar to messages that were identified as spam in the past.",
    },
  ]);
});

test("reader: a danger notice in the same structure is read the same way, whatever its variant class", async () => {
  assert.deepEqual(await readAlerts(withArticles(message(SCAM, PLAIN))), [
    { heading: "This message could be a scam", sentence: "Don’t reply or click any links." },
  ]);
});

test("reader: no box means no alert, never an error", async () => {
  assert.deepEqual(await readAlerts(withArticles(message("", PLAIN))), [null]);
});

test("reader: an imitation inside the body is never read, even with Gmail's classes and words", async () => {
  assert.deepEqual(await readAlerts(withArticles(message("", SCAM + PLAIN))), [null]);
  // A real spam notice outside and an imitated danger notice inside: only the real one counts.
  assert.deepEqual(await readAlerts(withArticles(message(SPAM, SCAM + PLAIN))), [
    {
      heading: "Why is this message in spam?",
      sentence: "This message is similar to messages that were identified as spam in the past.",
    },
  ]);
});

test("reader: each message in a thread gets its own box", async () => {
  const alerts = await readAlerts(
    withArticles(message(SPAM, PLAIN), message("", PLAIN), message(SCAM, PLAIN, { address: "ceo@other.example" })),
  );
  assert.deepEqual(
    alerts.map((alert) => alert?.heading ?? null),
    ["Why is this message in spam?", null, "This message could be a scam"],
  );
});

test("reader: an over-long heading and sentence are capped", async () => {
  const [alert] = await readAlerts(withArticles(message(box("H".repeat(900), "S ".repeat(900)), PLAIN)));
  assert.ok(alert.heading.length <= 200);
  assert.ok(alert.sentence.length <= 300);
});

async function banner(gmail) {
  const node = gmail.locator(".gpc-banner");
  await node.locator(".gpc-label").waitFor();
  const score = node.getByText(/^\d+ \/ 100$/u);
  const toggle = node.locator(".gpc-details-toggle");
  if ((await toggle.isVisible()) && (await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
  return {
    label: await node.locator(".gpc-label").textContent(),
    score: (await score.count()) ? await score.textContent() : null,
    text: await node.locator(".gpc-details").innerText(),
  };
}

const run = (page, check) => withFixture(check, page, { mode: "automatic", settings: { autoHeaders: false } });

// A quiet message draws no banner until the reader asks for the check.
async function askedBanner(gmail, context) {
  await assertSilent(gmail.locator(".gpc-banner"));
  await askForCheck(context);
  return banner(gmail);
}

test("the spam notice gives a note under Sender and stays unflagged, with no score", async () => {
  await run(withArticles(message(SPAM, PLAIN)), async ({ gmail, context, unexpected }) => {
    const { label, score, text } = await askedBanner(gmail, context);
    assert.equal(label, "No strong warning signs");
    assert.equal(score, null);
    assert.match(text, /Gmail shows its own notice on this message: “Why is this message in spam\?”\./u);
    assert.match(text, /A message in Spam is not always phishing\./u);
    assert.deepEqual(unexpected, []);
  });
});

test("Google's danger wording makes the message Suspicious and quotes Gmail's sentence", async () => {
  await run(withArticles(message(SCAM, PLAIN)), async ({ gmail }) => {
    const { label, score, text } = await banner(gmail);
    assert.equal(label, "Suspicious");
    assert.equal(score, "25 / 100");
    assert.match(text, /Gmail itself warns about this message: “Don’t reply or click any links\.”\./u);
  });
});

test("an imitation of the box inside the body gives nothing", async () => {
  await run(withArticles(message("", SCAM + PLAIN)), async ({ gmail, context }) => {
    const { label, score, text } = await askedBanner(gmail, context);
    assert.equal(label, "No strong warning signs");
    assert.equal(score, null);
    assert.doesNotMatch(text, /Gmail shows its own notice|Gmail itself warns/u);
  });
});
