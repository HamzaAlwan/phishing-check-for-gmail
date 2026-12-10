// The details name "Authentication" once: a Reply-To finding belongs to the sender, and failed checks share one
// section with the SPF, DKIM and DMARC results.
import assert from "node:assert/strict";
import test from "node:test";
import { withFixture } from "./harness.js";

const original = (results, replyTo) =>
  [
    "Received: from relay.shop.example by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
    `Authentication-Results: mx.google.com; ${results} header.from=shop.example`,
    "From: help@shop.example",
    ...(replyTo ? ["Reply-To: " + replyTo] : []),
    "",
    "Email body",
  ].join("\n");

async function openDetails({ gmail, context }, source) {
  await context.route(
    (url) => url.searchParams.get("view") === "om",
    (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: "<pre>" + source + "</pre>" }),
  );
  await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
  const banner = gmail.locator(".gpc-banner");
  await banner.getByRole("button", { name: "Check headers", exact: true }).click();
  await banner.getByRole("button", { name: "Headers retrieved", exact: true }).waitFor();
  const toggle = banner.locator(".gpc-details-toggle");
  if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
  await gmail.waitForFunction(
    () => document.getAnimations().length === 0 && !document.querySelector(".gpc-banner[data-motion]"),
  );
  return banner;
}

test("a Reply-To finding sits under Sender, and Authentication is named once, lined up with the other sections", async () => {
  await withFixture(async (fixture) => {
    const banner = await openDetails(fixture, original("spf=pass; dkim=pass; dmarc=pass", "desk@other.example"));
    const details = banner.locator(".gpc-details");
    assert.equal(await details.getByText("Authentication", { exact: true }).count(), 1);
    const block = details.locator(".gpc-group-block", { hasText: "The Reply-To address differs" });
    assert.equal(await block.locator(".gpc-group").textContent(), "Sender");
    assert.deepEqual(await details.locator(".gpc-auth-methods dt").allTextContents(), ["SPF", "DKIM", "DMARC"]);
    // On a wide banner the results start in the same column as the findings above them.
    const lefts = await details.evaluate((node) => ({
      findings: node.querySelector(".gpc-findings").getBoundingClientRect().left,
      source: node.querySelector(".gpc-auth-source").getBoundingClientRect().left,
      heading: node.querySelector(".gpc-group").getBoundingClientRect().left,
      title: node.querySelector(".gpc-auth > strong").getBoundingClientRect().left,
      width: node.getBoundingClientRect().width,
    }));
    assert.ok(lefts.width >= 680, "the fixture banner is wide: " + lefts.width);
    assert.ok(Math.abs(lefts.findings - lefts.source) <= 1, JSON.stringify(lefts));
    assert.ok(Math.abs(lefts.heading - lefts.title) <= 1, JSON.stringify(lefts));
  });
});

test("failed checks and the SPF, DKIM and DMARC results share one Authentication section", async () => {
  await withFixture(async (fixture) => {
    const banner = await openDetails(fixture, original("spf=fail; dkim=pass; dmarc=fail"));
    const details = banner.locator(".gpc-details");
    assert.equal(await details.getByText("Authentication", { exact: true }).count(), 1);
    const block = details.locator(".gpc-group-block", {
      has: fixture.gmail.locator(".gpc-group", { hasText: "Authentication" }),
    });
    assert.equal((await block.locator(".gpc-finding").count()) >= 1, true);
    assert.deepEqual(await block.locator(".gpc-auth-methods dt").allTextContents(), ["SPF", "DKIM", "DMARC"]);
    assert.equal(await details.locator(".gpc-auth").count(), 1);
    // The results sit below the findings, in the findings' column, with no rule or second title between them.
    const box = await block.evaluate((node) => {
      const list = node.querySelector(".gpc-findings").getBoundingClientRect();
      const auth = node.querySelector(".gpc-auth");
      const rect = auth.getBoundingClientRect();
      return {
        listLeft: list.left,
        listBottom: list.bottom,
        left: rect.left,
        top: rect.top,
        border: getComputedStyle(auth).borderTopWidth,
        title: auth.querySelector(":scope > strong") !== null,
      };
    });
    assert.ok(Math.abs(box.listLeft - box.left) <= 1 && box.top >= box.listBottom, JSON.stringify(box));
    assert.deepEqual({ border: box.border, title: box.title }, { border: "0px", title: false });
  });
});
