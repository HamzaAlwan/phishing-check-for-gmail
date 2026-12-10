import assert from "node:assert/strict";
import test from "node:test";
import { withFixture } from "./harness.js";

// Chrome for Testing sometimes crashes on its own right after launch on macOS (crash reports of 2026-11-25 show it
// dying inside the system's accessibility code). A dead browser is not a test result, so the harness starts again.
test("a browser that dies on its own is started again, once, and the test body runs afresh", async (t) => {
  let attempts = 0;
  await withFixture(
    async ({ gmail, context }) => {
      attempts++;
      if (attempts === 1) {
        const session = await context.newCDPSession(gmail);
        const gone = new Promise((resolve) => context.once("close", resolve));
        await session.send("Browser.close").catch(() => {});
        await gone;
        await context.newPage();
        assert.fail("the crashed browser still opened a page");
      }
      assert.equal(await gmail.locator(".gpc-banner").count(), 1);
    },
    undefined,
    { onRelaunch: (note) => t.diagnostic(note) },
  );
  assert.equal(attempts, 2);
});

test("a second crash in the same test fails it", async () => {
  let attempts = 0;
  await assert.rejects(
    withFixture(async ({ gmail, context }) => {
      attempts++;
      const session = await context.newCDPSession(gmail);
      const gone = new Promise((resolve) => context.once("close", resolve));
      await session.send("Browser.close").catch(() => {});
      await gone;
      await context.newPage();
    }),
  );
  assert.equal(attempts, 2);
});

test("a failing assertion in a live browser is never retried", async () => {
  let attempts = 0;
  await assert.rejects(
    withFixture(async () => {
      attempts++;
      assert.fail("an ordinary failure");
    }),
    /an ordinary failure/u,
  );
  assert.equal(attempts, 1);
});
