import assert from "node:assert/strict";
import test from "node:test";
import { forgetAllSenders, openExtensionPage, thread, withFixture } from "./harness.js";

// Gmail keeps the original address in href and its own redirect in data-saferedirecturl.
const page = thread.replace(
  '<p>Read the guide at <a href="https://support.shop.example/help">shop.example</a>.</p>',
  '<p>Your account is on hold. <a id="bad" href="https://evil-site.example/login" target="_blank" rel="noopener" data-saferedirecturl="https://www.google.com/url?q=https://evil-site.example/login&amp;source=gmail">paypal.com</a></p>' +
    '<p>Read the guide at <a id="good" href="https://support.shop.example/help" target="_blank" rel="noopener">shop.example</a>.</p>',
);
const modifier = process.platform === "darwin" ? "Meta" : "Control";

// Destinations answer with a blank page so an opened tab keeps its address.
function serveDestinations(context) {
  return context.route(/^https:\/\/(?:evil-site|support\.shop)\.example\//u, (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>destination</title>" }),
  );
}

async function noNewPage(context, action) {
  const before = context.pages().length;
  await action();
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(context.pages().length, before, "a tab opened");
}

test("a flagged link is marked and interrupted for mouse, keyboard, middle and modifier clicks; selecting the address opens it once", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      await serveDestinations(context);
      const bad = gmail.locator("#bad");
      await gmail.locator('#bad[data-gpc-flag="mismatch"]').waitFor({ state: "attached" });
      assert.equal(await gmail.locator("#good").getAttribute("data-gpc-flag"), null);
      const dialog = gmail.getByRole("alertdialog");

      await noNewPage(context, () => bad.click());
      await dialog.waitFor();
      assert.match(await dialog.innerText(), /Check this link before opening it/u);
      assert.match(await dialog.innerText(), /paypal\.com/u);
      assert.match(await dialog.innerText(), /evil-site\.example/u);
      assert.match(await dialog.innerText(), /To continue, select the address\./u);
      assert.equal(await dialog.getByRole("button").count(), 2);
      assert.equal(await dialog.getByRole("button", { name: "Open anyway" }).count(), 0);
      assert.equal(await gmail.evaluate(() => document.activeElement.textContent), "Cancel");
      await gmail.keyboard.press("Tab");
      assert.equal(await gmail.evaluate(() => document.activeElement.textContent), "evil-site.example");
      assert.equal(
        await gmail.evaluate(() => document.activeElement.getAttribute("aria-label")),
        "Open evil-site.example in a new tab",
      );
      await gmail.keyboard.press("Tab");
      assert.equal(await gmail.evaluate(() => document.activeElement.textContent), "Cancel");
      await gmail.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
      assert.equal(await gmail.evaluate(() => document.activeElement.id), "bad");

      await noNewPage(context, () => gmail.keyboard.press("Enter"));
      await dialog.waitFor();
      await gmail.keyboard.press("Enter");
      await dialog.waitFor({ state: "detached" });

      await noNewPage(context, () => bad.click({ button: "middle" }));
      await dialog.waitFor();
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await noNewPage(context, () => bad.click({ modifiers: [modifier] }));
      await dialog.waitFor();

      // A click on the dialog's own text keeps the keyboard inside it.
      await dialog.getByText("Check this link before opening it").click();
      await gmail.keyboard.press("Tab");
      assert.equal(await gmail.evaluate(() => document.activeElement.textContent), "Cancel");
      await dialog.getByText("To continue, select the address.").click();
      await gmail.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
      await noNewPage(context, () => bad.click({ modifiers: [modifier] }));
      await dialog.waitFor();

      // A page script cannot click through the warning.
      await noNewPage(context, () => gmail.evaluate(() => document.querySelector(".gpc-link-address").click()));
      assert.equal(await dialog.count(), 1);

      const opened = context.waitForEvent("page");
      await dialog.getByRole("button", { name: "Open evil-site.example in a new tab" }).click();
      const tab = await opened;
      assert.equal(tab.url(), "https://evil-site.example/login");
      assert.equal(await tab.evaluate(() => window.opener), null);
      await dialog.waitFor({ state: "detached" });
      await new Promise((resolve) => setTimeout(resolve, 300));
      assert.equal(context.pages().length, 2);

      // Enter and Space on the address open it too.
      await gmail.bringToFront();
      for (const key of ["Enter", "Space"]) {
        await noNewPage(context, () => bad.click());
        await gmail.keyboard.press("Tab");
        const next = context.waitForEvent("page");
        await gmail.keyboard.press(key);
        assert.equal((await next).url(), "https://evil-site.example/login");
        await dialog.waitFor({ state: "detached" });
        await gmail.bringToFront();
      }
    },
    page,
    { mode: "automatic" },
  );
});

test("an unflagged link opens normally and a flagged one shows its destination on hover and focus", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      await serveDestinations(context);
      await gmail.locator('#bad[data-gpc-flag="mismatch"]').waitFor({ state: "attached" });
      const opened = context.waitForEvent("page");
      await gmail.locator("#good").click();
      assert.equal((await opened).url(), "https://support.shop.example/help");
      assert.equal(await gmail.getByRole("alertdialog").count(), 0);

      const tip = gmail.getByRole("tooltip");
      await gmail.locator("#bad").hover();
      await tip.waitFor();
      assert.equal(await tip.textContent(), "Goes to evil-site.example");
      await gmail.mouse.move(0, 0);
      await tip.waitFor({ state: "hidden" });
      await gmail.locator("#bad").focus();
      await tip.waitFor();
      assert.equal(await gmail.locator("#bad").getAttribute("aria-describedby"), "gpc-link-tip");
    },
    page,
    { mode: "automatic" },
  );
});

test("no tip while the warning is open", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      await serveDestinations(context);
      const bad = gmail.locator("#bad");
      await gmail.locator('#bad[data-gpc-flag="mismatch"]').waitFor({ state: "attached" });
      const dialog = gmail.getByRole("alertdialog");
      await noNewPage(context, () => bad.click());
      await dialog.waitFor();
      await gmail.mouse.move(0, 0);
      await bad.hover();
      await new Promise((resolve) => setTimeout(resolve, 200));
      assert.equal(await gmail.locator("#gpc-link-tip").isVisible(), false, "the tip stays hidden");
      assert.equal(await bad.getAttribute("aria-describedby"), null);
      assert.equal(await dialog.count(), 1, "the warning is still open");
    },
    page,
    { mode: "automatic" },
  );
});

// Gmail can replace a message's links while one is hovered or its warning is open. The tip and the warning go with
// the link they belong to at the next refresh, here caused by a settings change.
test("the tip and the warning go when Gmail replaces their link", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      await serveDestinations(context);
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
      const replaceBad = () =>
        gmail.evaluate(() => {
          const old = document.querySelector("#bad");
          const copy = old.cloneNode(true);
          copy.removeAttribute("data-gpc-flag");
          copy.removeAttribute("aria-describedby");
          old.replaceWith(copy);
        });
      const tip = gmail.locator("#gpc-link-tip");
      await gmail.locator('#bad[data-gpc-flag="mismatch"]').waitFor({ state: "attached" });
      await gmail.locator("#bad").hover();
      await tip.waitFor();
      await replaceBad();
      await worker.evaluate(() => chrome.storage.sync.set({ allowlist: ["other.example"] }));
      await gmail.locator('#bad[data-gpc-flag="mismatch"]').waitFor({ state: "attached" });
      // The pointer still rests where the old link was, so the tip may open again for the new link under it (Chrome
      // sends a mouse move when the element under the pointer changes). What must not remain is a tip that belongs to
      // the replaced link: the tip is hidden, or the link now in the page is the one it describes.
      await gmail.waitForFunction(() => {
        const shown = document.querySelector("#gpc-link-tip");
        return (
          !shown ||
          shown.hidden ||
          document.querySelector("#bad").getAttribute("aria-describedby")?.split(" ").includes("gpc-link-tip")
        );
      });

      const dialog = gmail.getByRole("alertdialog");
      await noNewPage(context, () => gmail.locator("#bad").click());
      await dialog.waitFor();
      await replaceBad();
      await worker.evaluate(() => chrome.storage.sync.set({ allowlist: ["another.example"] }));
      await dialog.waitFor({ state: "detached" });
    },
    page,
    { mode: "automatic" },
  );
});

test("in Manual mode an unchecked message is never interrupted; after a check it is", async () => {
  await withFixture(async ({ gmail, context }) => {
    await serveDestinations(context);
    await gmail.getByText("Not checked", { exact: true }).waitFor();
    assert.equal(await gmail.locator("#bad").getAttribute("data-gpc-flag"), null);
    const opened = context.waitForEvent("page");
    await gmail.locator("#bad").click();
    await (await opened).close();
    await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    await gmail.locator('#bad[data-gpc-flag="mismatch"]').waitFor({ state: "attached" });
    await noNewPage(context, () => gmail.locator("#bad").click());
    await gmail.getByRole("alertdialog").waitFor();
  }, page);
});

test("turning off Warn before opening flagged links removes marks and interruptions", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      await serveDestinations(context);
      await gmail.locator('#bad[data-gpc-flag="mismatch"]').waitFor({ state: "attached" });
      const options = await openExtensionPage(context, gmail, "options.html");
      const toggle = options.getByLabel("Warn before opening flagged links");
      assert.equal(await toggle.isChecked(), true);
      await toggle.uncheck();
      await options.getByText("Settings saved.", { exact: true }).waitFor();
      assert.equal((await options.evaluate(() => chrome.storage.sync.get("warnLinks"))).warnLinks, false);
      await gmail.bringToFront();
      await gmail.locator("#bad:not([data-gpc-flag])").waitFor({ state: "attached" });
      const opened = context.waitForEvent("page");
      await gmail.locator("#bad").click();
      assert.equal((await opened).url(), "https://evil-site.example/login");
      assert.equal(await gmail.getByRole("alertdialog").count(), 0);
    },
    page,
    { mode: "automatic" },
  );
});

// The link to another site is what makes the message one that can't be vouched for.
const newSenderPage = thread
  .replace('email="help@shop.example"', 'email="ann@acme-billing.example"')
  .replace(
    '<p>Read the guide at <a href="https://support.shop.example/help">shop.example</a>.</p>',
    '<p><a id="signin" href="https://acme-billing.example/account" target="_blank" rel="noopener">Sign in</a></p>' +
      '<p><a id="plain" href="https://acme-billing.example/unsubscribe" target="_blank" rel="noopener">Unsubscribe</a></p>' +
      '<p><a href="https://notes.example/story">Our notes</a></p>',
  );

test("a new sender's action link asks before opening, and a plain link in the same message does not", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      await context.route(/^https:\/\/acme-billing\.example\//u, (route) =>
        route.fulfill({ contentType: "text/html", body: "<title>destination</title>" }),
      );
      await forgetAllSenders(gmail, context);
      await gmail.locator('#signin[data-gpc-flag="new-sender"]').waitFor({ state: "attached" });
      assert.equal(await gmail.locator("#plain").getAttribute("data-gpc-flag"), null);
      const note = gmail.locator(".gpc-banner .gpc-flagged-note");
      await note.waitFor();
      assert.equal(await note.textContent(), "1 link asks before opening");
      assert.equal(await gmail.locator(".gpc-label").textContent(), "Can’t vouch for this sender");

      await gmail.locator("#signin").hover();
      await gmail.getByRole("tooltip").waitFor();
      assert.equal(await gmail.getByRole("tooltip").textContent(), "Goes to acme-billing.example");

      // The tip lies over the next line until the pointer leaves.
      await gmail.mouse.move(0, 0);
      await gmail.getByRole("tooltip").waitFor({ state: "hidden" });

      const unsubscribed = context.waitForEvent("page");
      await gmail.locator("#plain").click();
      await (await unsubscribed).close();
      assert.equal(await gmail.getByRole("alertdialog").count(), 0);

      const dialog = gmail.getByRole("alertdialog");
      await noNewPage(context, () => gmail.locator("#signin").click());
      await dialog.waitFor();
      assert.match(await dialog.innerText(), /This is the first message from acme-billing\.example/u);
      const opened = context.waitForEvent("page");
      await dialog.getByRole("button", { name: "Open acme-billing.example in a new tab" }).click();
      assert.equal((await opened).url(), "https://acme-billing.example/account");

      const options = await openExtensionPage(context, gmail, "options.html");
      await options.getByLabel("Warn before opening flagged links").uncheck();
      await options.getByText("Settings saved.", { exact: true }).waitFor();
      await gmail.bringToFront();
      await gmail.locator("#signin:not([data-gpc-flag])").waitFor({ state: "attached" });
      await note.waitFor({ state: "detached" });
    },
    newSenderPage,
    { mode: "automatic", settings: { autoHeaders: false } },
  );
});
