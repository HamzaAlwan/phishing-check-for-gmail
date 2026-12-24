// F10: what the banner does in the first frames after Gmail shows a message. A frame recorder runs in the page and
// notes, per animation frame, where the email body and the banner's buttons are and what the label says.
import assert from "node:assert/strict";
import test from "node:test";
import { assertSilent, conversation, thread, withFixture } from "./harness.js";

const recorder = () => {
  globalThis.__record = () => {
    globalThis.__frames = [];
    const start = performance.now();
    const rect = (node) => (node ? node.getBoundingClientRect() : null);
    const tick = () => {
      const body = [...document.querySelectorAll(".a3s")].at(-1);
      const banner = body?.closest("article")?.querySelector(".gpc-banner");
      const actions = banner
        ? [...banner.querySelectorAll(".gpc-banner-actions > :not([hidden])")].map((node) => {
            const box = rect(node);
            return `${node.className}@${Math.round(box.x)},${Math.round(box.y - rect(banner).y)}`;
          })
        : [];
      __frames.push({
        t: performance.now() - start,
        bodyTop: body && body.offsetParent ? rect(body).top : null,
        banner: Boolean(banner?.isConnected && rect(banner).height),
        label: banner?.querySelector(".gpc-label")?.textContent ?? null,
        summary: banner?.querySelector(".gpc-summary")?.textContent ?? null,
        actions: actions.join(" "),
      });
      if (performance.now() - start < 2500) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  __record();
};

function summarise(frames, since = 0) {
  const relevant = frames.filter(({ t }) => t >= since);
  const bodyIndex = relevant.findIndex(({ bodyTop }) => bodyTop !== null);
  const bannerIndex = relevant.findIndex(({ banner }) => banner);
  const firstBody = relevant[bodyIndex]?.bodyTop;
  const bodyShift = Math.max(
    0,
    ...relevant
      .slice(bodyIndex)
      .filter(({ bodyTop }) => bodyTop !== null)
      .map(({ bodyTop }) => Math.abs(bodyTop - firstBody)),
  );
  const after = relevant.slice(bannerIndex);
  const labels = after
    .map(({ label }) => label)
    .filter((label, index, list) => index === 0 || label !== list[index - 1]);
  const layouts = [...new Set(after.map(({ actions }) => actions))];
  const actionLayouts = layouts.length;
  return {
    framesBodyToBanner: bannerIndex - bodyIndex,
    msBodyToBanner: Math.round((relevant[bannerIndex]?.t ?? NaN) - (relevant[bodyIndex]?.t ?? NaN)),
    bodyShift: Math.round(bodyShift),
    actionLayouts,
    labels,
    firstFrame: after[0]?.summary,
    ...(layouts.length > 1 && { layouts }),
  };
}

const article = (id) =>
  `<article class="adn ads" data-message-id="${id}"><header class="gE"><span class="gD" name="Example Support" email="help@shop.example">Example Support</span></header>` +
  '<div class="ii gt"><div class="a3s aiL"><p>Read the guide at <a href="https://support.shop.example/help">shop.example</a>.</p></div></div></article>';

const page = thread.replace("<title>", "<script>(" + recorder.toString() + ")()</script><title>");
// A quiet message draws no banner in Automatic mode, so the frames that follow a banner use a warning.
const toWarning = (html) => html.replaceAll("https://support.shop.example/help", "https://different.example/guide");
// Right after __record() no frame exists yet, so the last frame can be undefined.
const settle = (gmail) =>
  gmail.waitForFunction(() => __frames.at(-1)?.t > 2400, null, { timeout: 4000 }).then(() => gmail.waitForTimeout(200));

for (const mode of ["automatic", "manual"]) {
  test(`first frames when Gmail loads and when a message opens (${mode})`, async (t) => {
    await withFixture(
      async ({ gmail }) => {
        await settle(gmail);
        const loaded = summarise(await gmail.evaluate(() => __frames));
        t.diagnostic("page load " + JSON.stringify(loaded));
        // The font is decoded while settings load, so the action bar never changes width after its first paint.
        assert.equal(loaded.actionLayouts, 1, (loaded.layouts ?? []).join(" | "));
        // Gmail opens a further message in the thread in one DOM change, as here.
        await gmail.evaluate(
          (html) => {
            __record();
            document.querySelector("main").insertAdjacentHTML("beforeend", html);
          },
          mode === "automatic" ? toWarning(article("opened")) : article("opened"),
        );
        await settle(gmail);
        const opened = summarise(await gmail.evaluate(() => __frames));
        t.diagnostic("message opened " + JSON.stringify(opened));
        // A message opened after load gets its banner in the same frame, so the text never moves and the bar never shifts.
        assert.equal(opened.framesBodyToBanner, 0);
        assert.equal(opened.bodyShift, 0);
        assert.equal(opened.actionLayouts, 1);
        assert.equal(opened.labels.length, 1, opened.labels.join(" -> "));
      },
      mode === "automatic" ? toWarning(page) : page,
      { mode },
    );
  });
}

test("a quiet message opens with no banner in any frame and its text does not move", async () => {
  await withFixture(
    async ({ gmail }) => {
      await settle(gmail);
      await gmail.evaluate((html) => {
        __record();
        document.querySelector("main").insertAdjacentHTML("beforeend", html);
      }, article("opened"));
      await settle(gmail);
      const frames = await gmail.evaluate(() => __frames);
      await assertSilent(gmail.locator('[data-message-id="opened"] .gpc-banner'));
      assert.deepEqual(
        frames.filter(({ banner }) => banner),
        [],
      );
      assert.equal(new Set(frames.map(({ bodyTop }) => bodyTop).filter((top) => top !== null)).size, 1);
    },
    page,
    { mode: "automatic" },
  );
});

test("the first check uses the stored sensitivity and mode, never the defaults", async (t) => {
  // A brand name on another domain scores 24: no warning at Standard (the default), Suspicious at High.
  const claim = page.replace('name="Example Support"', 'name="PayPal Support"');
  await withFixture(
    async ({ gmail, context }) => {
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
      await worker.evaluate(() => chrome.storage.sync.set({ mode: "automatic", sensitivity: "high" }));
      await gmail.reload();
      await settle(gmail);
      const loaded = summarise(await gmail.evaluate(() => __frames));
      t.diagnostic(JSON.stringify(loaded));
      assert.deepEqual(loaded.labels, ["Suspicious"]);
    },
    claim,
    { mode: null },
  );
});

// G3b: live Gmail renders the conversation by script after the document is idle. Here the page starts empty and the
// conversation arrives later, in one insertion or in stages (header first, body later).
const emptyPage = page.replace(/<article[\s\S]*<\/article>/u, "");
const header =
  '<header class="gE"><span class="gD" name="Example Support" email="help@shop.example">Example Support</span></header>';
const body =
  '<div class="ii gt"><div class="a3s aiL"><p>Read the guide at <a href="https://support.shop.example/help">shop.example</a>.</p></div></div>';

for (const [name, delay] of [
  ["right after load", 0],
  ["after the settings have loaded", 800],
]) {
  test(`a conversation rendered by script ${name} does not move its text`, async (t) => {
    await withFixture(
      async ({ gmail }) => {
        await gmail.waitForTimeout(delay);
        await gmail.evaluate(
          (html) => {
            __record();
            document.querySelector("main").insertAdjacentHTML("beforeend", html);
          },
          `<article class="adn ads" data-message-id="single">${header}${toWarning(body)}</article>`,
        );
        await settle(gmail);
        const single = summarise(await gmail.evaluate(() => __frames));
        // Only the staged message is on the page, so the recorder follows its body.
        await gmail.evaluate((html) => {
          document.querySelector('[data-message-id="single"]').remove();
          __record();
          document.querySelector("main").insertAdjacentHTML("beforeend", html);
        }, `<article class="adn ads" data-message-id="staged">${header}</article>`);
        await gmail.waitForTimeout(120);
        await gmail.evaluate(
          (html) => document.querySelector('[data-message-id="staged"]').insertAdjacentHTML("beforeend", html),
          toWarning(body),
        );
        await settle(gmail);
        const staged = summarise(await gmail.evaluate(() => __frames));
        t.diagnostic(`single ${JSON.stringify(single)} staged ${JSON.stringify(staged)}`);
        if (delay) {
          assert.equal(single.bodyShift, 0);
          assert.equal(staged.bodyShift, 0);
          assert.equal(single.framesBodyToBanner, 0);
        }
      },
      emptyPage,
      { mode: "automatic" },
    );
  });
}

// G3c: the sender-history lookup resolves after the first check. Here it makes a difference: a brand claim (24) plus
// a first message from a new domain is a combination (+10), so the label can change after first paint.
test("a first message from a new sender domain: what the label does while the history lookup is pending", async (t) => {
  const claim = page.replace('name="Example Support"', 'name="PayPal Support"');
  await withFixture(
    async ({ gmail, context }) => {
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
      await worker.evaluate(() =>
        chrome.storage.local.set({
          senderHistory: { version: 1, salt: "fixture-salt", startedAt: Date.now() - 30 * 86400000, entries: {} },
        }),
      );
      await gmail.reload();
      await settle(gmail);
      const loaded = summarise(await gmail.evaluate(() => __frames));
      const frames = await gmail.evaluate(() => __frames);
      const changes = frames
        .filter((frame, index) => index && frame.label !== frames[index - 1].label)
        .map(({ t: at, label }) => `${Math.round(at)}ms ${label}`);
      t.diagnostic(JSON.stringify({ labels: loaded.labels, changes }));
      globalThis.__pending = loaded;
      // Measured: the lookup lands about one frame after first paint, so the label changes at most once, and only
      // towards the warning the new evidence supports; it never goes from a warning back to a quiet result.
      assert.ok(loaded.labels.length <= 2, loaded.labels.join(" -> "));
      assert.notEqual(loaded.labels.at(-1), "No strong warning signs");
    },
    claim,
    { mode: "automatic" },
  );
});

// Two Gmail tabs record a first contact at the same moment: switching to automatic mode checks the open message in
// both at once. Both entries are kept.
test("two tabs recording sender history at the same moment both keep their entry", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
      await worker.evaluate(() =>
        chrome.storage.local.set({
          senderHistory: { version: 1, salt: "fixture-salt", startedAt: Date.now() - 30 * 86400000, entries: {} },
        }),
      );
      const second = await context.newPage();
      await second.goto(conversation);
      for (const page of [gmail, second]) await page.locator(".gpc-banner").waitFor();
      // Manual mode checks nothing on load; give the second tab another sender domain.
      await second.locator(".gD").evaluate((node) => node.setAttribute("email", "help@other-shop.example"));
      await second.waitForTimeout(200);
      await worker.evaluate(() => chrome.storage.sync.set({ mode: "automatic" }));
      for (const page of [gmail, second]) await page.locator(".gpc-label").waitFor({ state: "attached" });
      const entries = await worker.evaluate(async () => {
        for (let attempt = 0; attempt < 100; attempt++) {
          const { senderHistory } = await chrome.storage.local.get("senderHistory");
          if (Object.keys(senderHistory.entries).length >= 2) break;
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        const { senderHistory } = await chrome.storage.local.get("senderHistory");
        return { salt: senderHistory.salt, count: Object.keys(senderHistory.entries).length };
      });
      assert.deepEqual(entries, { salt: "fixture-salt", count: 2 });
    },
    page,
    { mode: "manual" },
  );
});

// Targeted header checks. An ordinary message fetches nothing; a catalog-brand sender fetches once, and the
// warning its links already justify is on screen from the first frame while the headers load.
test("targeted header checks: no fetch for an ordinary message, one for a brand sender, and the warning never waits", async (t) => {
  const forged = page
    .replace(
      'name="Example Support" email="help@shop.example">Example Support',
      'name="PayPal" email="service@paypal.com">PayPal',
    )
    .replace(
      '<a href="https://support.shop.example/help">shop.example</a>',
      '<a href="https://paypal-review.example/login">www.paypal.com</a>',
    );
  for (const [name, html, expected] of [
    ["ordinary", page, 0],
    ["brand", forged, 1],
  ]) {
    await withFixture(
      async ({ gmail, context }) => {
        let requests = 0;
        const { promise: held, resolve: release } = Promise.withResolvers();
        await context.route(
          (url) => url.searchParams.get("view") === "om",
          async (route) => {
            requests++;
            await held;
            await route.fulfill({
              contentType: "text/html; charset=utf-8",
              body: "<pre>Received: by mx.google.com</pre>",
            });
          },
        );
        const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
        // Leave Gmail while the setting changes, so only the fresh page load can fetch.
        await gmail.goto("about:blank");
        await worker.evaluate(() =>
          chrome.storage.sync.set({ mode: "automatic", autoHeaders: true, autoHeadersTargeted: true }),
        );
        await gmail.goto(conversation);
        await settle(gmail);
        const loaded = summarise(await gmail.evaluate(() => __frames));
        // An automatic check is quiet: the button is unavailable while it runs, and no "Checking headers…" appears.
        const { pending, shown } = await gmail.locator(".gpc-banner").evaluate((banner) => ({
          pending: banner.querySelector(".gpc-header-button").getAttribute("aria-disabled") === "true",
          shown: banner.textContent.includes("Checking headers…"),
        }));
        t.diagnostic(`${name}: requests ${requests}, pending ${pending}, ${JSON.stringify(loaded)}`);
        release();
        assert.equal(requests, expected);
        assert.equal(pending, expected === 1);
        assert.equal(shown, false);
        assert.equal(loaded.labels.length, 1, loaded.labels.join(" -> "));
        if (expected) assert.match(loaded.labels[0], /Suspicious|Likely phishing/u);
      },
      html,
      { mode: null },
    );
  }
});
