// Speed budget, reader side: how long the Gmail reader takes on a large HTML message, and how much
// of that is the scan for text hidden by styling. The reader module is loaded into the saved page directly so it can
// be timed in a real browser.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { withFixture } from "./harness.js";

const reader = await readFile(new URL("../../src/providers/gmail.js", import.meta.url), "utf8");
const LIMIT_MS = 50;

test("the reader, including the hidden-text scan, stays fast on a large styled message", async (t) => {
  await withFixture(
    async ({ gmail, context }) => {
      await context.route("https://mail.google.com/__reader__.js", (route) =>
        route.fulfill({ contentType: "text/javascript", body: reader }),
      );
      const timings = await gmail.evaluate(async () => {
        const { openMessages, readMessage } = await import("/__reader__.js");
        const paragraph =
          "Our quarterly newsletter covers office news, parking, the canteen menu and the summer party. ";
        const shapes = {
          plain: () => `<p>${paragraph.repeat(400)}</p>`.repeat(20),
          // Thousands of styled elements, as marketing mail has: only the first 400 are examined.
          "5,000 styled spans": () =>
            Array.from(
              { length: 5000 },
              (_, index) =>
                `<span style="color:#${(index % 9) + 1}${(index % 9) + 1}${(index % 9) + 1};font-size:14px">${paragraph}</span>`,
            ).join(""),
          // The costly path: deeply nested elements that each set their own colour and hold all the text below them.
          "400 nested coloured divs": () =>
            '<div style="color:#222;background:#fff">'.repeat(400) + paragraph.repeat(800) + "</div>".repeat(400),
          "hidden text and 2,000 coloured cells": () =>
            `<table>${Array.from(
              { length: 2000 },
              () => `<tr><td style="color:#ffffff;background:#ffffff">${paragraph}</td></tr>`,
            ).join("")}</table>`,
        };
        const results = {};
        const time = (html) => {
          document.querySelector(".a3s").innerHTML = html;
          const [message] = openMessages(document.querySelector("main"));
          readMessage(message);
          let fastest = Infinity;
          let hiddenText;
          for (let run = 0; run < 3; run++) {
            const start = performance.now();
            hiddenText = readMessage(message).hiddenText;
            fastest = Math.min(fastest, performance.now() - start);
          }
          return { fastest, hiddenText };
        };
        for (const [name, html] of Object.entries(shapes)) {
          const styled = time(html());
          // The same message without style attributes isolates the cost of the hidden-text scan.
          const plain = time(html().replace(/ style="[^"]*"/gu, ""));
          results[name] = { total: styled.fastest, withoutStyles: plain.fastest, hiddenText: styled.hiddenText };
        }
        return results;
      });
      for (const [name, { total, withoutStyles, hiddenText }] of Object.entries(timings)) {
        t.diagnostic(
          `${name}: ${total.toFixed(1)} ms (without styles ${withoutStyles.toFixed(1)} ms, hidden text ${hiddenText})`,
        );
        assert.ok(total < LIMIT_MS, `${name} took ${total.toFixed(0)} ms`);
      }
      assert.equal(timings["hidden text and 2,000 coloured cells"].hiddenText, true);
      assert.equal(timings.plain.hiddenText, false);
    },
    undefined,
    { mode: "manual" },
  );
});
