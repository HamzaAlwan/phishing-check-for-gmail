// A quiet message from a new sender: "Can’t vouch for this sender", one neutral line. Any other quiet message draws
// no banner.
import assert from "node:assert/strict";
import test from "node:test";
import { contactKey } from "../../src/privacy/history.js";
import { askForCheck, assertSilent, openExtensionPage, QUIET_LABEL as QUIET, thread, withFixture } from "./harness.js";

const DAY = 86400000;
const SALT = "fixture-salt";
const UNVOUCHED = "Can’t vouch for this sender";
const LONG_SITE = "a-very-long-name-for-a-payment-portal-of-an-unknown-company.example";

const mailFrom = (address, site = "pay-portal.example") =>
  thread
    .replace('email="help@shop.example"', `email="${address}"`)
    .replace(
      '<a href="https://support.shop.example/help">shop.example</a>',
      `<a href="https://${site}/notes">the notes</a>`,
    );

const history = (fields) => ({
  version: 1,
  salt: SALT,
  startedAt: Date.now() - 30 * DAY,
  addressesSince: Date.now() - 30 * DAY,
  entries: {},
  ...fields,
});

const seen = async (text) => ({
  [await contactKey(SALT, text)]: { first: await contactKey(SALT, "msg:an-earlier-message"), seen: Date.now() - DAY },
});

// Opens the message in a browser whose sender history is `stored`, once the extension has recorded the message.
async function withHistory(stored, html, run) {
  await withFixture(
    async ({ gmail, context, unexpected }) => {
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
      await worker.evaluate((senderHistory) => chrome.storage.local.set({ senderHistory }), stored);
      await gmail.reload();
      await gmail.locator(".gpc-label").waitFor({ state: "attached" });
      await worker.evaluate(async (before) => {
        for (let attempt = 0; attempt < 250; attempt++) {
          const { senderHistory } = await chrome.storage.local.get("senderHistory");
          if (JSON.stringify(senderHistory) !== before) return;
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        throw new Error("the message was never recorded");
      }, JSON.stringify(stored));
      await gmail.waitForTimeout(200);
      await run({ gmail, context, worker });
      assert.deepEqual(unexpected, []);
    },
    html,
    { mode: "automatic", settings: { autoHeaders: false } },
  );
}

const labelOf = (gmail) => gmail.locator(".gpc-label").textContent();
const assertQuiet = (gmail) => assertSilent(gmail.locator(".gpc-banner"));

test("a new sender with a link elsewhere gets the middle result, without any sign of a warning", async () => {
  await withHistory(history(), mailFrom("ann@acme-billing.example"), async ({ gmail, context, worker }) => {
    const banner = gmail.locator(".gpc-banner");
    assert.equal(await labelOf(gmail), UNVOUCHED);
    assert.equal(await banner.getAttribute("data-risk"), "unvouched");
    assert.equal(await banner.getAttribute("data-collapsed"), "true");
    const note = "First message from acme-billing.example, with a link to pay-portal.example.";
    assert.equal(await banner.locator(".gpc-unvouched-note").textContent(), note);
    assert.equal(await banner.locator(".gpc-unvouched-note").isVisible(), true);
    assert.equal(await banner.locator(".gpc-label-icon").count(), 0, "no warning shape");
    const tabId = await worker.evaluate(async () => (await chrome.tabs.query({}))[0].id);
    assert.equal(await worker.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), tabId), "");

    await banner.getByRole("button", { name: "Details", exact: true }).click();
    const advice = banner.locator(".gpc-extra > :first-child");
    assert.match(await advice.textContent(), /^First message from .* confirm it through a site or phone number/u);
    assert.equal(await banner.locator(".gpc-unvouched-note").isVisible(), false, "the sentence is shown once");

    const control = await openExtensionPage(context, gmail, "options.html");
    await gmail.bringToFront();
    await control.evaluate(() => chrome.action.openPopup());
    await control.waitForFunction(
      (label) =>
        chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector(".gpc-label")?.textContent === label,
      UNVOUCHED,
    );
  });
});

test("a sender seen before, on a domain or a free mail address, gets the quiet result", async () => {
  await withHistory(history({ entries: await seen("acme.example") }), mailFrom("ann@acme.example"), async ({ gmail }) =>
    assertQuiet(gmail),
  );
  const known = history({ entries: await seen("gmail.com"), addresses: await seen("addr:ann.lee@gmail.com") });
  await withHistory(known, mailFrom("Ann.Lee@gmail.com"), async ({ gmail }) => assertQuiet(gmail));
});

test("a new Gmail address is named in full, and not on an install that only just began to count addresses", async () => {
  const html = mailFrom("ann.lee@gmail.com");
  await withHistory(history({ entries: await seen("gmail.com") }), html, async ({ gmail }) => {
    assert.equal(await labelOf(gmail), UNVOUCHED);
    assert.match(await gmail.locator(".gpc-unvouched-note").textContent(), /^First message from ann\.lee@gmail\.com,/u);
  });
  const { addressesSince: _counted, ...older } = history({ entries: await seen("gmail.com") });
  await withHistory(older, html, async ({ gmail, worker }) => {
    await assertQuiet(gmail);
    const { senderHistory } = await worker.evaluate(() => chrome.storage.local.get("senderHistory"));
    assert.ok(Date.now() - senderHistory.addressesSince < DAY);
    assert.ok(!JSON.stringify(senderHistory).includes("ann.lee"));
  });
});

test("a history of an unknown form gives the quiet result", async () => {
  await withHistory({ version: 99 }, mailFrom("ann@acme-billing.example"), async ({ gmail }) => assertQuiet(gmail));
});

// Puts one message in place of the open one, as Gmail does when it moves to another message or redraws it.
const show = (gmail, id, address) =>
  gmail.evaluate(
    ([html, messageId]) => {
      const page = new DOMParser().parseFromString(html, "text/html");
      const article = page.querySelector("article");
      article.querySelector("[data-message-id]").setAttribute("data-message-id", messageId);
      document.querySelector("article").replaceWith(document.importNode(article, true));
    },
    [mailFrom(address), id],
  );
const knownSender = async () => history({ entries: await seen("known.example") });

test("a message Gmail redraws while its sender is looked up still gets the middle result", async () => {
  await withHistory(await knownSender(), mailFrom("ann@known.example"), async ({ gmail, worker }) => {
    // The lookup waits for the worker's reply, so a busy worker holds it open.
    const busy = worker.evaluate(() => {
      const until = Date.now() + 1500;
      while (Date.now() < until);
    });
    await show(gmail, "#msg-f:77", "ann@acme-billing.example");
    await assertQuiet(gmail);
    await gmail.waitForTimeout(200);
    await show(gmail, "#msg-f:77", "ann@acme-billing.example");
    await busy;
    await gmail.locator(".gpc-label").getByText(UNVOUCHED, { exact: true }).waitFor();
  });
});

test("a failing history store gives the quiet result", async () => {
  await withHistory(await knownSender(), mailFrom("ann@known.example"), async ({ gmail, worker }) => {
    await worker.evaluate(() => {
      const get = chrome.storage.local.get.bind(chrome.storage.local);
      chrome.storage.local.get = (key, ...rest) =>
        key === "senderHistory" ? Promise.reject(new Error("storage failed")) : get(key, ...rest);
    });
    await show(gmail, "#msg-f:78", "ann@acme-billing.example");
    await gmail.locator(".gpc-label").waitFor({ state: "attached" });
    await gmail.waitForTimeout(500);
    await assertQuiet(gmail);
  });
});

test("a new sender on the trusted list gets the quiet result", async () => {
  await withHistory(await knownSender(), mailFrom("ann@known.example"), async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await options.getByLabel("Trusted senders and domains").fill("acme-billing.example");
    await options.getByRole("button", { name: "Save trusted senders" }).click();
    await options.locator("#trusted-status").getByText("Settings saved.", { exact: true }).waitFor();
    await gmail.bringToFront();
    await show(gmail, "#msg-f:79", "ann@acme-billing.example");
    await gmail.locator(".gpc-label").waitFor({ state: "attached" });
    await gmail.waitForTimeout(500);
    await assertQuiet(gmail);
    await show(gmail, "#msg-f:80", "bob@other-company.example");
    await gmail.locator(".gpc-label").getByText(UNVOUCHED, { exact: true }).waitFor();
  });
});

// Where the message text starts, frame by frame, from the moment `address`'s message replaces the open one.
const textPositions = (gmail, address) =>
  gmail.evaluate(
    ([html]) =>
      new Promise((resolve) => {
        const article = new DOMParser().parseFromString(html, "text/html").querySelector("article");
        article.querySelector("[data-message-id]").setAttribute("data-message-id", "#msg-f:81");
        const next = document.importNode(article, true);
        document.querySelector("article").replaceWith(next);
        const positions = [];
        const start = performance.now();
        const tick = () => {
          const top = Math.round(next.querySelector(".a3s").getBoundingClientRect().top);
          if (top !== positions.at(-1)) positions.push(top);
          if (performance.now() - start < 1500) requestAnimationFrame(tick);
          else resolve(positions);
        };
        requestAnimationFrame(tick);
      }),
    [mailFrom(address, LONG_SITE)],
  );

test("a new sender's banner moves the message text at most once, also with long names", async (t) => {
  for (const width of [1280, 700]) {
    await withHistory(await knownSender(), mailFrom("ann@known.example"), async ({ gmail }) => {
      await gmail.setViewportSize({ width, height: 800 });
      const positions = await textPositions(gmail, "ann@acme-billing.example");
      t.diagnostic(JSON.stringify({ width, positions }));
      assert.equal(await labelOf(gmail), UNVOUCHED);
      assert.equal(await gmail.locator(".gpc-banner").isVisible(), true);
      assert.ok(positions.length <= 2, positions.join(" -> "));
      assert.ok(positions.at(-1) >= positions[0], "the text only ever moves down, to make room");
    });
  }
});

for (const [theme, page] of [
  ["light", "rgb(255, 255, 255)"],
  ["dark", "rgb(31, 31, 31)"],
]) {
  test(`neither result without a warning is green, amber or red, on a ${theme} Gmail page`, async () => {
    for (const [label, stored] of [
      [UNVOUCHED, history()],
      [QUIET, history({ entries: await seen("acme-billing.example") })],
    ]) {
      await withHistory(stored, mailFrom("ann@acme-billing.example"), async ({ gmail, context }) => {
        // The quiet result is on screen only once the reader asks for the check.
        if (label === QUIET) {
          await assertQuiet(gmail);
          await askForCheck(context);
          await gmail.locator(".gpc-label").waitFor();
        }
        await gmail.evaluate((color) => {
          for (const node of [document.body, document.querySelector("[role=main]")]) node.style.background = color;
        }, page);
        await gmail.waitForFunction(
          (expected) => document.querySelector(".gpc-banner")?.dataset.gpcTheme === expected,
          theme,
        );
        assert.equal(await labelOf(gmail), label);
        const [red, green, blue] = await gmail.locator(".gpc-label").evaluate((node) =>
          getComputedStyle(node)
            .color.match(/[\d.]+/gu)
            .map(Number),
        );
        assert.ok(blue >= red && blue >= green, `${label}: rgb(${red}, ${green}, ${blue})`);
        if (process.env.UNVOUCHED_SCREENSHOTS)
          await gmail.screenshot({
            path: `${process.env.UNVOUCHED_SCREENSHOTS}/${label === QUIET ? "quiet" : "unvouched"}-${theme}.png`,
            clip: { x: 0, y: 0, width: 1100, height: 210 },
          });
      });
    }
  });
}
