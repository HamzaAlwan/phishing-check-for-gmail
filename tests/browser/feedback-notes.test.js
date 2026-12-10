// A false alarm or a miss can be reported from the banner's open details, with the note the popup
// saves, and the note can be undone in the banner and in the popup.
import assert from "node:assert/strict";
import test from "node:test";
import { MESSAGES, withArticles } from "./contrast.js";
import { openExtensionPage, withFixture } from "./harness.js";

async function storedNotes(context, gmail) {
  const page = await openExtensionPage(context, gmail, "options.html");
  const value = await page.evaluate(
    async () => (await chrome.storage.local.get("falsePositiveNotes")).falsePositiveNotes ?? [],
  );
  await page.close();
  await gmail.bringToFront();
  return value;
}

// Holds every note write in the background for a moment, so a second click lands while the first request is still
// in flight, as it can on a slow device, and counts the note requests the background receives. Returns a function
// that reads the counts. Two overlapping writes both read the list before either writes it, so the stored list
// alone cannot show a second request.
async function slowNoteWrites(context) {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  await worker.evaluate(() => {
    const set = chrome.storage.local.set.bind(chrome.storage.local);
    chrome.storage.local.set = (items) =>
      "falsePositiveNotes" in items
        ? new Promise((resolve) => setTimeout(resolve, 400)).then(() => set(items))
        : set(items);
    globalThis.noteRequests = { "note-miss": 0, "note-undo": 0 };
    chrome.runtime.onMessage.addListener((request) => {
      if (request?.type in globalThis.noteRequests) globalThis.noteRequests[request.type] += 1;
    });
  });
  return () => worker.evaluate(() => globalThis.noteRequests);
}

test("a warning banner saves a false alarm note from its details, and Undo removes it", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      const banner = gmail.locator(".gpc-banner");
      await banner.locator(".gpc-label", { hasText: "Suspicious" }).waitFor();
      const action = banner.getByRole("button", { name: "Not phishing? Mark as false alarm" });
      assert.equal(await action.isVisible(), true, "at the bottom of the open details");
      await action.click();
      await banner
        .getByText("Saved on this device. Only the verdict, rule codes and scores were stored.", { exact: true })
        .waitFor();
      const undo = banner.getByRole("button", { name: "Undo", exact: true });
      assert.equal(await gmail.evaluate(() => document.activeElement.textContent), "Undo");
      let stored = await storedNotes(context, gmail);
      assert.equal(stored.length, 1);
      assert.deepEqual(
        [stored[0].verdict, stored[0].band, stored[0].codes],
        ["false-alarm", "Suspicious", ["link-domain-mismatch"]],
      );
      await undo.click();
      await banner.getByText("Note removed.", { exact: true }).waitFor();
      stored = await storedNotes(context, gmail);
      assert.equal(stored.length, 0);
      assert.equal(await action.isVisible(), true);
    },
    withArticles(MESSAGES.suspicious),
    { mode: "automatic" },
  );
});

test("a double click on the banner's note action saves exactly one note", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      const banner = gmail.locator(".gpc-banner");
      await banner.locator(".gpc-label", { hasText: "Suspicious" }).waitFor();
      const requests = await slowNoteWrites(context);
      await banner.getByRole("button", { name: "Not phishing? Mark as false alarm" }).dblclick();
      await banner
        .getByText("Saved on this device. Only the verdict, rule codes and scores were stored.", { exact: true })
        .waitFor();
      // Give a second request, if one was sent, time to land.
      await gmail.waitForTimeout(800);
      assert.equal((await requests())["note-miss"], 1, "one save request");
      assert.equal((await storedNotes(context, gmail)).length, 1);
    },
    withArticles(MESSAGES.suspicious),
    { mode: "automatic" },
  );
});

test("a double click on the banner's Undo ends with the note removed", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      const banner = gmail.locator(".gpc-banner");
      await banner.locator(".gpc-label", { hasText: "Suspicious" }).waitFor();
      const action = banner.getByRole("button", { name: "Not phishing? Mark as false alarm" });
      await action.click();
      const undo = banner.getByRole("button", { name: "Undo", exact: true });
      await undo.waitFor();
      const requests = await slowNoteWrites(context);
      await undo.dblclick();
      await banner.getByText("Note removed.", { exact: true }).waitFor();
      await gmail.waitForTimeout(800);
      assert.equal((await requests())["note-undo"], 1, "one undo request");
      assert.equal(await banner.locator(".gpc-note-status").textContent(), "Note removed.");
      assert.equal(await undo.isVisible(), false);
      assert.equal(await action.isVisible(), true);
      assert.equal((await storedNotes(context, gmail)).length, 0);
    },
    withArticles(MESSAGES.suspicious),
    { mode: "automatic" },
  );
});

test("a low-risk banner with details offers Report a miss", async () => {
  await withFixture(
    async ({ gmail }) => {
      const banner = gmail.locator(".gpc-banner");
      await banner.locator(".gpc-label", { hasText: "Low risk in available checks" }).waitFor();
      await banner.getByRole("button", { name: "Details", exact: true }).click();
      await banner.getByRole("button", { name: "Missed something? Report a miss" }).waitFor();
    },
    withArticles(MESSAGES.low.replace("Hi,", "Dear customer,")),
    { mode: "automatic" },
  );
});

test("the popup offers Undo after a feedback note", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      await gmail.locator(".gpc-banner .gpc-label", { hasText: "Suspicious" }).waitFor();
      const control = await openExtensionPage(context, gmail, "popup.html");
      await gmail.bringToFront();
      await control.evaluate(() => chrome.action.openPopup());
      const inPopup = (fn) => control.evaluate(`(${fn})(chrome.extension.getViews({ type: "popup" })[0].document)`);
      await control.waitForFunction(
        () =>
          chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector(".gpc-label")?.textContent ===
          "Suspicious",
      );
      await inPopup((doc) => {
        doc.querySelector("#more-actions").open = true;
        doc.querySelector("#note-miss").click();
      });
      await control.waitForFunction(
        () => !chrome.extension.getViews({ type: "popup" })[0].document.querySelector("#undo-note").hidden,
      );
      assert.equal(
        await control.evaluate(
          async () => (await chrome.storage.local.get("falsePositiveNotes")).falsePositiveNotes.length,
        ),
        1,
      );
      assert.equal(
        await inPopup((doc) => doc.querySelector("#note-miss").hidden),
        true,
        "a second click cannot save another note",
      );
      await inPopup((doc) => doc.querySelector("#undo-note").click());
      await control.waitForFunction(
        () =>
          chrome.extension.getViews({ type: "popup" })[0].document.querySelector("#decision-status").textContent ===
          "Note removed.",
      );
      assert.equal(
        await control.evaluate(
          async () => (await chrome.storage.local.get("falsePositiveNotes")).falsePositiveNotes.length,
        ),
        0,
      );
    },
    withArticles(MESSAGES.suspicious),
    { mode: "automatic" },
  );
});

test("a double click on the popup's note button sends one request", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      await gmail.locator(".gpc-banner .gpc-label", { hasText: "Suspicious" }).waitFor();
      const requests = await slowNoteWrites(context);
      const control = await openExtensionPage(context, gmail, "popup.html");
      await gmail.bringToFront();
      await control.evaluate(() => chrome.action.openPopup());
      const inPopup = (fn) => control.evaluate(`(${fn})(chrome.extension.getViews({ type: "popup" })[0].document)`);
      await control.waitForFunction(
        () =>
          chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector(".gpc-label")?.textContent ===
          "Suspicious",
      );
      const busy = await inPopup((doc) => {
        doc.querySelector("#more-actions").open = true;
        const button = doc.querySelector("#note-miss");
        button.click();
        const state = button.getAttribute("aria-disabled");
        button.click();
        return state;
      });
      await control.waitForFunction(
        () => !chrome.extension.getViews({ type: "popup" })[0].document.querySelector("#undo-note").hidden,
      );
      // Give a second request, if one was sent, time to land.
      await control.waitForTimeout(800);
      assert.equal((await requests())["note-miss"], 1, "one save request");
      assert.equal(busy, "true", "the note button is marked busy while its request is in flight");
      assert.equal(await inPopup((doc) => doc.querySelector("#note-miss").hasAttribute("aria-disabled")), false);
    },
    withArticles(MESSAGES.suspicious),
    { mode: "automatic" },
  );
});

test("two notes sent at the same moment are both saved", async () => {
  await withFixture(async ({ gmail, context }) => {
    const popup = await openExtensionPage(context, gmail, "popup.html");
    const replies = await popup.evaluate(() => {
      const note = (verdict) => ({ type: "note-miss", codes: ["link-domain-mismatch"], band: "Suspicious", verdict });
      return Promise.all([chrome.runtime.sendMessage(note("missed")), chrome.runtime.sendMessage(note("false-alarm"))]);
    });
    assert.deepEqual(
      replies.map((reply) => reply?.saved),
      [true, true],
    );
    const stored = await popup.evaluate(
      async () => (await chrome.storage.local.get("falsePositiveNotes")).falsePositiveNotes ?? [],
    );
    assert.equal(stored.length, 2);
    assert.deepEqual(stored.map((note) => note.verdict).sort(), ["false-alarm", "missed"]);
  });
});

test("Clear notes sent while a save is in flight never brings the old notes back", async () => {
  await withFixture(async ({ gmail, context }) => {
    const settings = await openExtensionPage(context, gmail, "options.html");
    const old = { codes: ["link-domain-mismatch"], band: "Suspicious", verdict: "false-alarm", at: 1700000000000 };
    await settings.evaluate((note) => chrome.storage.local.set({ falsePositiveNotes: [note] }), old);
    await settings.locator("#notes-count", { hasText: "1 note on this device." }).waitFor();
    await slowNoteWrites(context);
    const popup = await openExtensionPage(context, gmail, "popup.html");
    // The save reads the old list now and writes it back, with the new note, 400 ms later.
    const saving = popup.evaluate(() =>
      chrome.runtime.sendMessage({
        type: "note-miss",
        codes: ["link-domain-mismatch"],
        band: "Suspicious",
        verdict: "missed",
      }),
    );
    await popup.waitForTimeout(100);
    await settings.bringToFront();
    await settings.locator("#clear-notes").click();
    await settings.locator("#confirm-clear").click();
    assert.equal((await saving)?.saved, true);
    await settings.waitForTimeout(800);
    const stored = await settings.evaluate(
      async () => (await chrome.storage.local.get("falsePositiveNotes")).falsePositiveNotes ?? [],
    );
    const verdicts = stored.map((note) => note.verdict);
    assert.ok(
      verdicts.length === 0 || (verdicts.length === 1 && verdicts[0] === "missed"),
      "empty, or only the new note: " + JSON.stringify(verdicts),
    );
  });
});
