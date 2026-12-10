import assert from "node:assert/strict";
import test from "node:test";
import { thread, withFixture } from "./harness.js";

const message = (id, name, address, body) =>
  [
    `<article class="adn ads" data-message-id="${id}">`,
    `<header class="gE"><span class="gD" name="${name}" email="${address}">${name}</span></header>`,
    `<div class="ii gt"><div class="a3s aiL"><p>${body}</p></div></div>`,
    "</article>",
  ].join("");

// A genuine supplier, a genuine second company, then a reply from a domain one letter away from the supplier.
const conversation = thread.replace(
  /<article[\s\S]*<\/article>/u,
  [
    message("t1", "Anna Berg", "anna@northwind.com", "Here is invoice 4471 for March."),
    message("t2", "Ops Desk", "ops@fabrikam.com", "Approved on our side."),
    message("t3", "Anna Berg", "anna@northwlnd.com", "Thanks, please see the corrected statement."),
  ].join(""),
);

test("a look-alike reply in a three-message thread is flagged and a genuine second domain is not", async () => {
  await withFixture(
    async ({ gmail, unexpected }) => {
      const banners = gmail.locator(".gpc-banner");
      await banners.nth(2).locator(".gpc-label").getByText("Suspicious", { exact: true }).waitFor();
      assert.match(
        await banners.nth(2).textContent(),
        /northwlnd\.com resembles northwind\.com, which an earlier message in this conversation came from/u,
      );
      assert.equal(await banners.nth(0).locator(".gpc-label").textContent(), "Low risk in available checks");
      assert.equal(await banners.nth(1).locator(".gpc-label").textContent(), "Low risk in available checks");
      assert.doesNotMatch(await banners.nth(1).textContent(), /resembles/u);
      assert.deepEqual(unexpected, []);
    },
    conversation,
    { mode: "automatic" },
  );
});

test("a message is rescored when an earlier participant appears in the thread", async () => {
  await withFixture(
    async ({ gmail }) => {
      const banners = gmail.locator(".gpc-banner");
      await banners.nth(0).locator(".gpc-label").getByText("Low risk in available checks", { exact: true }).waitFor();
      await gmail.evaluate(
        (html) => document.querySelector("article").insertAdjacentHTML("beforebegin", html),
        message("t0", "Anna Berg", "anna@northwind.com", "Here is invoice 4471 for March."),
      );
      await banners.nth(1).locator(".gpc-label").getByText("Suspicious", { exact: true }).waitFor();
      assert.equal(await banners.nth(0).locator(".gpc-label").textContent(), "Low risk in available checks");
    },
    thread.replace(
      /<article[\s\S]*<\/article>/u,
      message("t3", "Anna Berg", "anna@northwlnd.com", "Thanks, please see the corrected statement."),
    ),
    { mode: "automatic" },
  );
});
