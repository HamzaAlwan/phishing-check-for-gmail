import assert from "node:assert/strict";
import test from "node:test";
import { openExtensionPage, thread, wait, withFixture } from "./harness.js";

// Gmail renames the sender class: messages still appear, but none can be read.
const broken = thread.replace('class="gD"', 'class="gX"');
const route = (id) => "#inbox/FMfcgz" + id.repeat(26);

test("repeatedly unreadable threads show that checks are not running, with diagnostics that hold no message content", async () => {
  await withFixture(
    async ({ gmail, context, unexpected }) => {
      await gmail.evaluate((hash) => {
        location.hash = hash;
      }, route("A"));
      // The first thread fails only after the load grace and never alone raises the notice.
      await wait(11_000);
      assert.equal(await gmail.locator(".gpc-health").count(), 0);
      await gmail.evaluate((hash) => {
        location.hash = hash;
      }, route("B"));
      const notice = gmail.locator(".gpc-health");
      await notice.getByText("Checks are not running", { exact: true }).waitFor({ timeout: 10_000 });
      assert.match(await notice.innerText(), /can’t read Gmail’s current page/u);
      // No low-risk result sits under the notice; the message reads as not fully checked, with no score.
      const banner = gmail.locator(".gpc-banner").first();
      assert.equal(await banner.locator(".gpc-label").textContent(), "Not fully checked");
      assert.equal(await banner.getAttribute("data-risk"), "not-checked");
      assert.equal(await banner.getByText(/\d+ \/ 100/u).count(), 0);
      assert.equal(await gmail.getByText("No strong warning signs").count(), 0);

      await notice.getByRole("button", { name: "Copy diagnostics" }).click();
      const report = await notice.locator("pre").textContent();
      const parsed = JSON.parse(report);
      assert.equal(parsed.version, "1.0.0");
      assert.equal(parsed.selectors["SENDER .gD[email]"], 0);
      assert.equal(parsed.selectors["MESSAGE .adn"], 1);
      for (const secret of [
        "help@shop.example",
        "Example Support",
        "Fixture conversation",
        "Read the guide",
        "FMfcgz",
      ]) {
        assert.equal(report.includes(secret), false, secret);
      }

      const popup = await openExtensionPage(context, gmail, "popup.html");
      await gmail.bringToFront();
      await popup.evaluate(() => chrome.action.openPopup());
      await popup.waitForFunction(() => {
        const doc = chrome.extension.getViews({ type: "popup" })[0]?.document;
        return (
          doc &&
          !doc.querySelector("#health").hidden &&
          /can’t read Gmail’s current page/u.test(doc.querySelector("#health-text").textContent)
        );
      });
      const popupLabels = await popup.evaluate(() => {
        const doc = chrome.extension.getViews({ type: "popup" })[0].document;
        return {
          label: doc.querySelector("#result .gpc-label")?.textContent,
          text: doc.querySelector("#result").textContent,
        };
      });
      assert.equal(popupLabels.label, "Not fully checked");
      assert.doesNotMatch(popupLabels.text, /No strong warning signs|\d+ \/ 100/u);

      // Once a thread can be read again, the notice goes away.
      await gmail.evaluate(() => {
        document.querySelector(".gX").className = "gD";
      });
      await gmail.evaluate((hash) => {
        location.hash = hash;
      }, route("C"));
      await notice.waitFor({ state: "detached" });
      assert.deepEqual(unexpected, []);
    },
    broken,
    { mode: "automatic", settings: { autoHeaders: false } },
  );
});

test("a readable thread on a real thread route never shows the notice", async () => {
  await withFixture(
    async ({ gmail }) => {
      await gmail.evaluate((hash) => {
        location.hash = hash;
      }, route("D"));
      await gmail.getByText("No strong warning signs", { exact: true }).waitFor({ state: "attached" });
      await wait(11_000);
      await gmail.evaluate((hash) => {
        location.hash = hash;
      }, route("E"));
      await wait(6_000);
      assert.equal(await gmail.locator(".gpc-health").count(), 0);
    },
    thread,
    { mode: "automatic" },
  );
});

// Gmail answers the request for a message's original with a page that holds no headers.
const answersWithoutHeaders = (context) =>
  context.route(
    (url) => url.searchParams.get("view") === "om",
    (request) => request.fulfill({ contentType: "text/html; charset=utf-8", body: "<p>Nothing to see</p>" }),
  );

// Opens a conversation with a message of its own, as Gmail does.
const openConversation = (gmail, letter, index) =>
  gmail.evaluate(
    ([hash, id]) => {
      const article = document.querySelector("article");
      const next = article.cloneNode(true);
      next.querySelectorAll(".gpc-banner").forEach((node) => node.remove());
      next.querySelector("[data-message-id]").setAttribute("data-message-id", id);
      article.replaceWith(next);
      location.hash = hash;
    },
    [route(letter), "#msg-f:900" + index],
  );

test("header checks that keep failing show one notice, with a report that holds no message content", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      await answersWithoutHeaders(context);
      const notice = gmail.locator(".gpc-health");
      for (const [index, letter] of [..."ABC"].entries()) {
        assert.equal(await notice.count(), 0, `before conversation ${letter}`);
        const answered = gmail.waitForResponse((response) => response.url().includes("view=om"));
        await openConversation(gmail, letter, index);
        await answered;
        await wait(400);
      }
      await notice.getByText("Sender authentication can’t be checked", { exact: true }).waitFor();
      // The other checks go on: the message keeps its own result.
      assert.equal(await gmail.locator(".gpc-label").textContent(), "No strong warning signs");
      if (process.env.HEALTH_SCREENSHOTS)
        await gmail.screenshot({ path: process.env.HEALTH_SCREENSHOTS + "/headers-notice.png" });

      const popup = await openExtensionPage(context, gmail, "popup.html");
      await gmail.bringToFront();
      await popup.evaluate(() => chrome.action.openPopup());
      await popup.waitForFunction(() => {
        const doc = chrome.extension.getViews({ type: "popup" })[0]?.document;
        return doc?.querySelector("#health-title").textContent === "Sender authentication can’t be checked";
      });
      await popup.close();

      let opened;
      await context.route("https://github.com/**", (request) => {
        opened = request.request().url();
        return request.fulfill({ contentType: "text/html", body: "<p>GitHub</p>" });
      });
      const page = context.waitForEvent("page");
      await notice.getByRole("button", { name: "Report on GitHub" }).click();
      await (await page).waitForLoadState();
      const body = new URL(opened).searchParams.get("body");
      assert.match(body, /"failed":3/u);
      for (const secret of ["help@shop.example", "Example Support", "Fixture conversation", "Read the guide", "FMfcgz"])
        assert.equal(decodeURIComponent(opened).includes(secret), false, secret);

      await gmail.bringToFront();
      await notice.getByRole("button", { name: "Dismiss" }).click();
      await notice.waitFor({ state: "detached" });
      await openConversation(gmail, "D", 9);
      await wait(800);
      assert.equal(await notice.count(), 0, "dismissed");
    },
    thread,
    { mode: "automatic" },
  );
});
