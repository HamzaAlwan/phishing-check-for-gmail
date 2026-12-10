import assert from "node:assert/strict";
import test from "node:test";
import { openExtensionPage, withFixture } from "./harness.js";

// Opens the help page from `from`'s Help link and checks it loaded cleanly: no console error, no CSP violation,
// every in-page link has a target, and the warning levels were filled in from the code.
async function openHelpFrom(context, page) {
  const [help] = await Promise.all([
    context.waitForEvent("page"),
    page.getByRole("link", { name: "Help", exact: true }).click(),
  ]);
  const errors = [];
  help.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  help.on("pageerror", (error) => errors.push(error.message));
  await help.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => console.error("CSP " + event.violatedDirective));
  });
  await help.reload();
  await help.locator("#help-levels tr").first().waitFor();
  return { help, errors };
}

async function assertHelpPage(help, errors) {
  assert.match(help.url(), /^chrome-extension:\/\/[a-p]{32}\/help\.html$/u);
  assert.equal(await help.locator("h1").count(), 1);
  const missing = await help.evaluate(() =>
    [...document.querySelectorAll('a[href^="#"]')]
      .map((link) => link.getAttribute("href").slice(1))
      .filter((id) => !document.getElementById(id)),
  );
  assert.deepEqual(missing, []);
  assert.deepEqual(
    await help.locator("#help-levels tr").evaluateAll((rows) => rows.map((row) => row.innerText.split("\t"))),
    [
      ["Standard (default)", "25", "65"],
      ["High", "15", "55"],
    ],
  );
  await help.getByRole("link", { name: "What each result means" }).click();
  assert.equal(new URL(help.url()).hash, "#help-labels");
  assert.deepEqual(errors, []);
}

test("the popup's Help link opens the bundled help page", async () => {
  await withFixture(async ({ gmail, context, unexpected }) => {
    const popup = await openExtensionPage(context, gmail, "popup.html");
    const { help, errors } = await openHelpFrom(context, popup);
    await assertHelpPage(help, errors);
    assert.deepEqual(unexpected, []);
  });
});

test("the Settings Help link opens the bundled help page, in light and dark schemes", async () => {
  await withFixture(async ({ gmail, context, unexpected }) => {
    const options = await openExtensionPage(context, gmail, "options.html");
    const { help, errors } = await openHelpFrom(context, options);
    await assertHelpPage(help, errors);
    for (const colorScheme of ["light", "dark"]) {
      await help.emulateMedia({ colorScheme });
      const [ink, page] = await help.evaluate(() => [
        getComputedStyle(document.querySelector("dd")).color,
        getComputedStyle(document.body).backgroundColor,
      ]);
      assert.notEqual(ink, page, colorScheme);
      if (process.env.HELP_SCREENSHOTS)
        await help.screenshot({ path: `${process.env.HELP_SCREENSHOTS}/help-${colorScheme}.png`, fullPage: true });
    }
    assert.deepEqual(unexpected, []);
  });
});
