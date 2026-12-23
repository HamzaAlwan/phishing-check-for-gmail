// The thread summary line is the extension's own (font, ink, theme), says whose it is, and leads to the messages.
import assert from "node:assert/strict";
import test from "node:test";
import { MESSAGES, article, installContrast, paintGmailTheme, withArticles } from "./contrast.js";
import { assertSilent, forgetAllSenders, wait, withFixture } from "./harness.js";

test("the thread summary names itself, uses the design tokens, and each count leads to its first message", async (t) => {
  await withFixture(
    async ({ gmail }) => {
      await gmail.setViewportSize({ width: 1280, height: 900 });
      const rollup = gmail.locator(".gpc-rollup");
      await rollup.getByRole("button", { name: "1 likely phishing" }).waitFor();
      assert.equal(await rollup.textContent(), "Phishing check · 3 messages: 1 likely phishing 1 suspicious");
      await assertSilent(gmail.locator(".gpc-banner").first());
      const style = await rollup.evaluate((node) => ({
        font: getComputedStyle(node).fontFamily,
        size: getComputedStyle(node).fontSize,
        height: node.getBoundingClientRect().height,
        worst: node.querySelector(".gpc-rollup-count").dataset.risk,
        icon: Boolean(node.querySelector(".gpc-rollup-count .gpc-rollup-icon")),
        others: [...node.querySelectorAll(".gpc-rollup-count")].slice(1).map((button) => button.dataset.risk ?? ""),
      }));
      assert.match(style.font, /^Outfit/u);
      assert.equal(style.size, "13px");
      assert.ok(style.height <= 30, "one line");
      // The line starts on the same column as the notice card (.gpc-health) and Gmail's back arrow, not flush left.
      const start = await rollup.evaluate((node) => ({
        margin: getComputedStyle(node).marginInlineStart,
        inset: node.getBoundingClientRect().left - node.parentElement.getBoundingClientRect().left,
        parentPadding: parseFloat(getComputedStyle(node.parentElement).paddingInlineStart),
      }));
      assert.equal(start.margin, "17px");
      assert.equal(Math.round(start.inset - start.parentPadding), 17);
      assert.deepEqual([style.worst, style.icon, style.others], ["likely-phishing", true, [""]]);
      await rollup.getByRole("button", { name: "1 suspicious" }).click();
      const focused = await gmail.evaluate(() => {
        const banner = document.activeElement.closest(".gpc-banner");
        return { summary: document.activeElement.classList.contains("gpc-summary"), risk: banner?.dataset.risk };
      });
      assert.deepEqual(focused, { summary: true, risk: "suspicious" });

      await installContrast(gmail);
      for (const dark of [false, true]) {
        await paintGmailTheme(gmail, dark);
        await gmail.waitForFunction(
          (tone) => document.querySelector(".gpc-rollup").dataset.gpcTheme === tone,
          dark ? "dark" : "light",
        );
        await gmail.waitForFunction(() => document.getAnimations().length === 0);
        const ratios = await gmail.evaluate(() => ({
          title: window.gpcContrast.text(document.querySelector(".gpc-rollup-title")),
          worst: window.gpcContrast.text(document.querySelector(".gpc-rollup-count")),
          plain: window.gpcContrast.text(document.querySelectorAll(".gpc-rollup-count")[1]),
        }));
        t.diagnostic(JSON.stringify({ dark, ...ratios }));
        for (const [name, ratio] of Object.entries(ratios)) assert.ok(ratio >= 4.5, `${name} ${ratio}:1`);
      }
    },
    withArticles(MESSAGES.low, MESSAGES.suspicious, MESSAGES.likely),
    { mode: "automatic" },
  );
});

// Evaluates `expression` in the content script's isolated world of the Gmail tab and returns its value.
async function inContentScript(context, gmail, expression) {
  const cdp = await context.newCDPSession(gmail);
  const contexts = [];
  cdp.on("Runtime.executionContextCreated", ({ context: created }) => contexts.push(created));
  await cdp.send("Runtime.enable");
  const deadline = Date.now() + 5000;
  let world;
  while (
    !(world = contexts.find(
      ({ origin, auxData }) => auxData?.type === "isolated" && origin.startsWith("chrome-extension://"),
    ))
  ) {
    assert.ok(Date.now() < deadline, "the content script world was not found");
    await gmail.waitForTimeout(50);
  }
  const { result, exceptionDetails } = await cdp.send("Runtime.evaluate", {
    contextId: world.id,
    returnByValue: true,
    expression,
  });
  await cdp.detach();
  assert.equal(exceptionDetails, undefined, JSON.stringify(exceptionDetails));
  return result.value;
}

// No mail input makes the detector throw any more, so the throw is injected: in the content script's world only,
// String.prototype.normalize (which the detector calls on the sender name, outside any try of its own) throws for a
// string holding THROW_MARKER and works as usual for every other string.
const THROW_MARKER = "Zq7Throw";
const breakNormalize = `(() => {
  const original = String.prototype.normalize;
  globalThis.gpcTestRestoreNormalize = () => {
    String.prototype.normalize = original;
    delete globalThis.gpcTestRestoreNormalize;
  };
  String.prototype.normalize = function (...args) {
    if (String(this).includes(${JSON.stringify(THROW_MARKER)})) throw new Error("injected check failure");
    return original.apply(this, args);
  };
  return true;
})()`;
const restoreNormalize = "globalThis.gpcTestRestoreNormalize?.(); String.prototype.normalize.name";

// D2: a message whose check throws reads "Unable to check"; the message after it in the same pass is still checked,
// the thread summary counts both, and Copy diagnostics reports the one failed check (failedChecks). Without the guard
// in analyzeSafely the throw ends the page's pass, so the second message gets no banner and no summary appears.
test("a check that throws for one message shows Unable to check there, leaves the other messages checked and the summary shown, and is counted in Copy diagnostics", async () => {
  // The marker is in the sender name and in the body, so the check keeps failing once the sender is made unreadable.
  const failing = article(
    "Lee Park " + THROW_MARKER,
    "lee@contoso.example",
    "<p>Hi, the agenda is below. Ref " + THROW_MARKER + ".</p>",
    "3010",
  );
  await withFixture(
    async ({ gmail, context, unexpected }) => {
      // The thread opens empty; the messages arrive once the throw is in place, as when Gmail renders a thread.
      assert.equal(await inContentScript(context, gmail, breakNormalize), true);
      await gmail.evaluate(
        (html) => document.querySelector("main").insertAdjacentHTML("beforeend", html),
        failing + MESSAGES.low,
      );
      const rollup = gmail.locator(".gpc-rollup");
      await rollup.waitFor();
      await gmail.waitForFunction(() => document.querySelectorAll(".gpc-banner .gpc-label").length === 2);
      const labels = await gmail.locator(".gpc-banner .gpc-label").allTextContents();
      assert.deepEqual(labels, ["Unable to check", "No strong warning signs"]);
      assert.equal(await rollup.textContent(), "Phishing check · 2 messages: 1 unable to check");
      await assertSilent(gmail.locator(".gpc-banner").nth(1));

      // Copy diagnostics is offered once two threads in a row cannot be read (session/health.js), so the sender is
      // made unreadable and two thread routes are opened, the first after the load grace. Each route checks the
      // failing message again; it still counts once (recordCheckOutcome).
      await gmail.evaluate(() => {
        for (const sender of document.querySelectorAll(".gD")) sender.className = "gX";
        location.hash = "#inbox/FMfcgz" + "A".repeat(26);
      });
      await wait(11_000);
      await gmail.evaluate(() => {
        location.hash = "#inbox/FMfcgz" + "B".repeat(26);
      });
      const notice = gmail.locator(".gpc-health");
      await notice.getByText("Checks are not running", { exact: true }).waitFor({ timeout: 10_000 });
      await notice.getByRole("button", { name: "Copy diagnostics" }).click();
      const report = JSON.parse(await notice.locator("pre").textContent());
      assert.equal(report.failedChecks, 1, JSON.stringify(report));
      // The total since the page loaded: the same message, checked again on each route, is one failure.
      assert.equal(report.failedChecksSinceLoad, 1, JSON.stringify(report));
      assert.equal(await inContentScript(context, gmail, restoreNormalize), "normalize");
      assert.deepEqual(unexpected, []);
    },
    withArticles(),
    { mode: "automatic", settings: { autoHeaders: false } },
  );
});

// A failing message checked before Gmail sets its id is keyed by its banner's id; when the id appears its banner is
// released and the message is checked again under the Gmail id. Release forgets the first key, so it counts once.
test("a failing message that gains its Gmail id is counted once in Copy diagnostics", async () => {
  const failing = article(
    "Lee Park " + THROW_MARKER,
    "lee@contoso.example",
    "<p>Hi, the agenda is below. Ref " + THROW_MARKER + ".</p>",
    "3012",
  ).replace(' data-message-id="#msg-f:3012"', "");
  assert.ok(!failing.includes("data-message-id"));
  await withFixture(
    async ({ gmail, context, unexpected }) => {
      assert.equal(await inContentScript(context, gmail, breakNormalize), true);
      await gmail.evaluate(
        (html) => document.querySelector("main").insertAdjacentHTML("beforeend", html),
        failing + MESSAGES.low,
      );
      await gmail.waitForFunction(() => document.querySelectorAll(".gpc-banner .gpc-label").length === 2);
      assert.deepEqual(await gmail.locator(".gpc-banner .gpc-label").allTextContents(), [
        "Unable to check",
        "No strong warning signs",
      ]);
      // Gmail sets the id: the banner is replaced and the message checked again, still failing.
      const first = await gmail.locator(".gpc-banner").first().elementHandle();
      await gmail.evaluate(() =>
        document.querySelector("main .ii.gt:not([data-message-id])").setAttribute("data-message-id", "#msg-f:3012"),
      );
      await gmail.waitForFunction((old) => !old.isConnected, first);
      await gmail.waitForFunction(
        () =>
          Array.from(document.querySelectorAll(".gpc-banner .gpc-label"), (label) => label.textContent).join("|") ===
          "Unable to check|No strong warning signs",
      );
      await gmail.evaluate(() => {
        for (const sender of document.querySelectorAll(".gD")) sender.className = "gX";
        location.hash = "#inbox/FMfcgz" + "A".repeat(26);
      });
      await wait(11_000);
      await gmail.evaluate(() => {
        location.hash = "#inbox/FMfcgz" + "B".repeat(26);
      });
      const notice = gmail.locator(".gpc-health");
      await notice.getByText("Checks are not running", { exact: true }).waitFor({ timeout: 10_000 });
      await notice.getByRole("button", { name: "Copy diagnostics" }).click();
      const report = JSON.parse(await notice.locator("pre").textContent());
      assert.equal(report.failedChecks, 1, JSON.stringify(report));
      assert.equal(await inContentScript(context, gmail, restoreNormalize), "normalize");
      assert.deepEqual(unexpected, []);
    },
    withArticles(),
    { mode: "automatic", settings: { autoHeaders: false } },
  );
});

// An invalid punycode host as the first SENDER: it is the earlier address of the next message's thread look-alike
// check, so before the skeleton guard (D1) both messages stayed unscored.
test("a sender with invalid punycode leaves both messages of the thread scored and the summary shown", async () => {
  const first = article("X", "x@xn--0.com", "<p>Hi, the agenda is below.</p>", "3011");
  await withFixture(
    async ({ gmail }) => {
      await gmail.locator(".gpc-rollup").waitFor();
      await gmail.waitForFunction(() => document.querySelectorAll(".gpc-banner .gpc-label").length === 2);
      const settled = await gmail
        .waitForFunction(
          () =>
            [...document.querySelectorAll(".gpc-banner .gpc-label")].every(
              (label) => !/^(?:Not checked|Unable to check)$/u.test(label.textContent.trim()),
            ),
          null,
          { timeout: 5000 },
        )
        .then(
          () => true,
          () => false,
        );
      const labels = await gmail.locator(".gpc-banner .gpc-label").allTextContents();
      assert.ok(settled, `both banners are scored: ${JSON.stringify(labels)}`);
      for (const label of labels) assert.ok(!["Not checked", "Unable to check"].includes(label.trim()), label);
      assert.equal(await gmail.locator(".gpc-rollup").textContent(), "Phishing check · 2 messages: 1 suspicious");
    },
    // A warning second, so there is a summary line to show.
    withArticles(first, MESSAGES.suspicious),
    { mode: "automatic" },
  );
});

// The sender history answers after the first score, so the summary has to follow a result that changes later.
test("the thread summary counts a new sender once the sender history has answered", async () => {
  const fresh = article(
    "Tess Varga",
    "tess@fernlow.example",
    '<p>A short proposal.</p><p><a href="https://fernlow.example/documents/spring">View document</a></p>',
    "3009",
  );
  await withFixture(
    async ({ gmail, context }) => {
      await forgetAllSenders(gmail, context);
      const rollup = gmail.locator(".gpc-rollup");
      await rollup.getByRole("button", { name: "1 new sender" }).waitFor();
      assert.equal(await rollup.textContent(), "Phishing check · 2 messages: 1 suspicious 1 new sender");
    },
    withArticles(fresh, MESSAGES.suspicious),
    { mode: "automatic", settings: { autoHeaders: false } },
  );
});
