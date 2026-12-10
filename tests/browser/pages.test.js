import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { openExtensionPage, withFixture } from "./harness.js";

test("feedback notes can be reviewed, exported and cleared", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    await options.evaluate(() =>
      chrome.storage.local.set({
        falsePositiveNotes: [{ codes: ["brand-mismatch"], band: "Safe", verdict: "missed", at: Date.UTC(2026, 0, 2) }],
      }),
    );
    await options.reload();
    const panel = options.locator("#feedback-notes");
    await panel.getByText("Missed phishing", { exact: true }).waitFor();
    assert.match(await panel.innerText(), /1 note on this device\./u);
    const [download] = await Promise.all([
      options.waitForEvent("download"),
      panel.getByRole("button", { name: "Export notes" }).click(),
    ]);
    assert.match(download.suggestedFilename(), /^phishing-check-notes-\d{4}-\d{2}-\d{2}\.json$/u);
    const exported = JSON.parse(await readFile(await download.path(), "utf8"));
    assert.equal(exported.format, "gmail-phishing-check-notes");
    assert.deepEqual(exported.notes, [
      { codes: ["brand-mismatch"], band: "Safe", verdict: "missed", at: Date.UTC(2026, 0, 2) },
    ]);
    await panel.getByRole("button", { name: "Clear notes" }).click();
    await panel.getByRole("button", { name: "Confirm clear" }).click();
    await panel.getByText("No notes yet.", { exact: true }).waitFor();
  });
});

test("a lost import explains the next step", async () => {
  await withFixture(async ({ gmail, context }) => {
    const page = await openExtensionPage(context, gmail, "headers.html#1/00000000-0000-4000-8000-000000000000");
    const notice = page.locator(".notice");
    await notice.getByText("Return to the message in Gmail", { exact: false }).waitFor();
    await notice.getByRole("button", { name: "Close this tab" }).waitFor();
  });
});

test("settings headings are proportionate", async () => {
  await withFixture(async ({ gmail, context }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    assert.equal(await options.locator("h1").evaluate((h) => getComputedStyle(h).fontSize), "28px");
  });
});

test("extension pages load the bundled Outfit font", async () => {
  await withFixture(async ({ gmail, context }) => {
    for (const path of ["popup.html", "options.html", "headers.html"]) {
      const page = await openExtensionPage(context, gmail, path);
      const loaded = await page.evaluate(async () => {
        await Promise.allSettled([...document.fonts].map((face) => face.load()));
        return [...document.fonts]
          .filter((face) => face.family.replace(/"/gu, "") === "Outfit")
          .every((face) => face.status === "loaded");
      });
      assert.equal(loaded, true, path);
      await page.close();
    }
  });
});
