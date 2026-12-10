import assert from "node:assert/strict";
import test from "node:test";
import { conversation, openExtensionPage, thread, withFixture } from "./harness.js";

const phishing = thread
  .replace(
    'name="Example Support" email="help@shop.example">Example Support',
    'name="PayPal Support" email="alerts@mail-secure.example">PayPal Support',
  )
  .replace(
    /<div class="a3s aiL">.*<\/div>/u,
    '<div class="a3s aiL"><p>Your account will be suspended. Act within 24 hours. Please verify your password now. <a href="https://signin.other.example/login">Sign in to PayPal</a></p></div>',
  );

const view = (control, body, arg) =>
  control.evaluate(
    `(() => { const doc = chrome.extension.getViews({ type: "popup" })[0].document; return (${body})(doc, ${JSON.stringify(arg ?? null)}); })()`,
  );

async function openPopup(context, gmail, label) {
  await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
  const control = await openExtensionPage(context, gmail, "popup.html");
  await gmail.bringToFront();
  await control.evaluate(() => chrome.action.openPopup());
  await control.waitForFunction(
    (expected) =>
      chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector(".gpc-label")?.textContent === expected,
    label,
  );
  return control;
}

const openMore = (control) =>
  view(control, (doc) => {
    doc.querySelector("#more-actions").open = true;
  });
const click = (control, id) => view(control, (doc, selector) => doc.querySelector(selector).click(), id);
const status = (control) => view(control, (doc) => doc.querySelector("#decision-status").textContent);

test("a likely-phishing result offers no trust button", async () => {
  await withFixture(async ({ gmail, context }) => {
    const control = await openPopup(context, gmail, "Likely phishing");
    await openMore(control);
    assert.deepEqual(
      await view(control, (doc) => ({
        trustHidden: doc.querySelector("#trust-sender").hidden,
        note: doc.querySelector("#note-miss").textContent,
      })),
      { trustHidden: true, note: "False alarm" },
    );
  }, phishing);
});

test("trust can be undone from the popup", async () => {
  await withFixture(async ({ gmail, context }) => {
    const control = await openPopup(context, gmail, "Low risk in available checks");
    await openMore(control);
    await click(control, "#trust-sender");
    await control.waitForFunction(
      () =>
        chrome.extension.getViews({ type: "popup" })[0].document.querySelector("#decision-status").textContent ===
        "Trusted on this device. Weak signals can drop. Warnings stay.",
    );
    assert.equal(await view(control, (doc) => doc.querySelector("#undo-trust").hidden), false);
    const read = () => control.evaluate(() => chrome.runtime.sendMessage({ type: "read-settings" }));
    assert.ok(JSON.stringify(await read()).includes("help@shop.example"));
    await click(control, "#undo-trust");
    await control.waitForFunction(
      () =>
        chrome.extension.getViews({ type: "popup" })[0].document.querySelector("#decision-status").textContent ===
        "Removed from trusted senders.",
    );
    assert.ok(!JSON.stringify(await read()).includes("help@shop.example"));
    assert.equal(await view(control, (doc) => doc.querySelector("#undo-trust").hidden), true);
  });
});

test("a double click on Trust keeps Undo available", async () => {
  await withFixture(async ({ gmail, context }) => {
    const control = await openPopup(context, gmail, "Low risk in available checks");
    await openMore(control);
    await view(control, (doc) => {
      const button = doc.querySelector("#trust-sender");
      button.click();
      button.click();
    });
    await control.waitForFunction(
      () => !chrome.extension.getViews({ type: "popup" })[0].document.querySelector("#undo-trust").hidden,
    );
    // Give a second request, if one was sent, time to answer.
    await control.waitForTimeout(800);
    assert.deepEqual(
      await view(control, (doc) => ({
        undo: doc.querySelector("#undo-trust").hidden,
        status: doc.querySelector("#decision-status").textContent,
      })),
      { undo: false, status: "Trusted on this device. Weak signals can drop. Warnings stay." },
    );
  });
});

test("feedback is stored with its verdict", async () => {
  await withFixture(async ({ gmail, context }) => {
    const control = await openPopup(context, gmail, "Low risk in available checks");
    await openMore(control);
    assert.equal(await view(control, (doc) => doc.querySelector("#note-miss").textContent), "Missed phishing");
    await click(control, "#note-miss");
    await control.waitForFunction(
      () =>
        chrome.extension.getViews({ type: "popup" })[0].document.querySelector("#decision-status").textContent ===
        "Saved on this device. Only the verdict, rule codes and scores were stored.",
    );
    const notes = await control.evaluate(
      async () => (await chrome.storage.local.get("falsePositiveNotes")).falsePositiveNotes,
    );
    assert.equal(notes.at(-1).verdict, "missed");
  });
});

test("the action bar stays reachable", async () => {
  await withFixture(async ({ gmail, context }) => {
    const control = await openPopup(context, gmail, "Likely phishing");
    assert.deepEqual(
      await view(control, (doc) => {
        const bar = doc.querySelector("#popup-actions");
        return {
          position: doc.defaultView.getComputedStyle(bar).position,
          inside: bar.contains(doc.querySelector("#check-headers")),
          after: doc.querySelector("#result").nextElementSibling === bar,
        };
      }),
      { position: "sticky", inside: true, after: true },
    );
  }, phishing);
});

test("the brand icon follows dark mode", async () => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "popup.html");
    await page.emulateMedia({ colorScheme: "dark" });
    assert.equal(
      await page.evaluate(() => getComputedStyle(document.querySelector(".brand-icon")).backgroundColor),
      "rgb(34, 37, 33)",
    );
  });
});

test("Undo replaces Stop trusting after a trust", async () => {
  await withFixture(async ({ gmail, context }) => {
    const control = await openPopup(context, gmail, "Low risk in available checks");
    await openMore(control);
    await click(control, "#trust-sender");
    await control.waitForFunction(() =>
      chrome.extension.getViews({ type: "popup" })[0].document.querySelector(".gpc-trust"),
    );
    assert.deepEqual(
      await view(control, (doc) => ({
        trust: doc.querySelector("#trust-sender").hidden,
        undo: doc.querySelector("#undo-trust").hidden,
        focused: doc.activeElement?.id,
      })),
      { trust: true, undo: false, focused: "undo-trust" },
    );
    await click(control, "#undo-trust");
    await control.waitForFunction(
      () => !chrome.extension.getViews({ type: "popup" })[0].document.querySelector(".gpc-trust"),
    );
    assert.deepEqual(
      await view(control, (doc) => ({
        trust: doc.querySelector("#trust-sender").hidden,
        text: doc.querySelector("#trust-sender").textContent,
        undo: doc.querySelector("#undo-trust").hidden,
      })),
      { trust: false, text: "Trust this sender", undo: true },
    );
  });
});

// A Gmail tab with no open message, as on the inbox.
const inboxOnly =
  '<!doctype html><html><head><title>Inbox - me@example.com - Gmail</title></head><body><div role="main"></div></body></html>';

async function openPopupOn(context, gmail) {
  // The control page is Settings, so the only popup that asks the worker is the real one.
  const control = await openExtensionPage(context, gmail, "options.html");
  await gmail.bringToFront();
  await control.evaluate(() => chrome.action.openPopup());
  await control.waitForFunction(() => chrome.extension.getViews({ type: "popup" })[0]?.document.body.dataset.state);
  return control;
}

// The worker records the popup's GMAIL_AVAILABLE and FOCUS_GMAIL requests and the tab it brings to the front.
async function recordGmailRequests(context) {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  await worker.evaluate(() => {
    globalThis.gmailRequests = [];
    globalThis.focused = [];
    chrome.runtime.onMessage.addListener((request) => {
      if (request?.type === "gmail-available" || request?.type === "focus-gmail") gmailRequests.push(request);
    });
    const update = chrome.tabs.update.bind(chrome.tabs);
    chrome.tabs.update = (tabId, properties) => {
      focused.push(tabId);
      return update(tabId, properties);
    };
  });
  return worker;
}

test("on the only Gmail tab, with no message open, the popup does not offer to show the Gmail tab", async () => {
  await withFixture(async ({ gmail, context }) => {
    const worker = await recordGmailRequests(context);
    const control = await openPopupOn(context, gmail);
    await control.waitForFunction(
      () => chrome.extension.getViews({ type: "popup" })[0]?.document.body.dataset.state === "empty",
    );
    // The worker pings the Gmail tab (up to 750 ms) before it answers.
    await gmail.waitForTimeout(1500);
    assert.ok((await worker.evaluate(() => gmailRequests.length)) > 0, "the popup asked");
    assert.equal(await view(control, (doc) => doc.querySelector("#open-gmail").hidden), true);
  }, inboxOnly);
});

test("with a second Gmail tab, the popup offers it and Show the Gmail tab brings that one forward", async () => {
  await withFixture(async ({ gmail, context }) => {
    const worker = await recordGmailRequests(context);
    const other = await context.newPage();
    await other.goto(conversation);
    // Both tabs register with the worker.
    await worker.evaluate(async () => {
      for (let tries = 0; tries < 100; tries++) {
        const { gmailTabs = [] } = await chrome.storage.session.get("gmailTabs");
        if (gmailTabs.length >= 2) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error("the second Gmail tab never registered");
    });
    const control = await openPopupOn(context, gmail);
    await control.waitForFunction(
      () => chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector("#open-gmail").hidden === false,
    );
    await view(control, (doc) => doc.querySelector("#open-gmail").click());
    await worker.evaluate(async () => {
      for (let tries = 0; tries < 100 && focused.length === 0; tries++)
        await new Promise((resolve) => setTimeout(resolve, 50));
    });
    const { requests, focusedTabs, tabs } = await worker.evaluate(async () => ({
      requests: gmailRequests,
      focusedTabs: focused,
      tabs: (await chrome.storage.session.get("gmailTabs")).gmailTabs,
    }));
    const except = requests.find(({ type }) => type === "focus-gmail")?.except;
    assert.ok(Number.isInteger(except), "the popup names its own tab: " + JSON.stringify(requests));
    assert.equal(focusedTabs.length, 1);
    assert.notEqual(focusedTabs[0], except, "the other Gmail tab is brought forward");
    assert.ok(tabs.includes(focusedTabs[0]) && tabs.includes(except), JSON.stringify({ tabs, focusedTabs, except }));
  }, inboxOnly);
});
