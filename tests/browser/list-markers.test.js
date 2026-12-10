// Message-list markers on a list fixture built from gmail.js, InboxSDK and GMail Hilite, not saved from
// live Gmail (tests/fixtures/message-list.js).
import assert from "node:assert/strict";
import test from "node:test";
import { article, installContrast } from "./contrast.js";
import { thread, wait, withFixture } from "./harness.js";
import { TEMPLATES, TRUSTED, liveListPage, messageListPage } from "../fixtures/message-list.js";

const MARKED = TEMPLATES.map((template, index) => [index, template.mark]).filter(([, mark]) => mark);

async function setPreferences(context, gmail, values) {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  await worker.evaluate((next) => chrome.storage.sync.set(next), values);
  if (gmail) await gmail.reload();
}

// Waits for `count` markers and then a little longer, so a late extra marker would still be caught.
async function settledMarkers(gmail, count) {
  await gmail.waitForFunction((expected) => document.querySelectorAll(".gpc-list-marker").length === expected, count);
  await wait(400);
  return gmail.evaluate(() =>
    [...document.querySelectorAll("tr.zA")].map((row) => {
      const marker = row.querySelector(".gpc-list-marker");
      return marker
        ? {
            code: marker.dataset.code,
            label: marker.getAttribute("aria-label"),
            // The long sentence is for assistive technology and the extension's own tip; no native title.
            tooltip: marker.getAttribute("aria-description"),
            title: marker.getAttribute("title"),
            role: marker.getAttribute("role"),
          }
        : null;
    }),
  );
}

const layout = (gmail) =>
  gmail.evaluate(() =>
    [...document.querySelectorAll("tr.zA")].map((row) => {
      const box = (node) => {
        const rect = node.getBoundingClientRect();
        return [rect.x, rect.y, rect.width, rect.height].map((value) => Math.round(value * 10) / 10).join(",");
      };
      return [box(row), ...[...row.cells].map(box), box(row.querySelector(".y6") ?? row)].join(" ");
    }),
  );

test("rows are marked only for a look-alike sender or a brand name on free mail, with the reason and what to do", async () => {
  await withFixture(
    async ({ gmail, context, unexpected }) => {
      await setPreferences(context, gmail, { allowlist: [TRUSTED] });
      const rows = await settledMarkers(gmail, MARKED.length);
      TEMPLATES.forEach((template, index) => {
        assert.equal(rows[index]?.code ?? null, template.mark, `${template.why} (row ${index + 1})`);
      });
      assert.deepEqual(rows[1], {
        code: "sender-lookalike",
        role: "img",
        title: null,
        label: "Suspicious sender: the address looks like PayPal but isn’t one of its domains",
        tooltip:
          "Sender check only: the address is on paypal-account-review.com, which looks like PayPal but isn’t one of PayPal’s domains. Open the message to see the full check.",
      });
      assert.deepEqual(rows[9], {
        code: "sender-brand-mismatch",
        role: "img",
        title: null,
        label: "Suspicious sender: the name says PayPal, but the address is a free email address",
        tooltip:
          "Sender check only: the name says PayPal, but the address is a free gmail.com address. Open the message to see the full check.",
      });
      assert.equal(
        rows[12].tooltip,
        "Sender check only, for one sender in this conversation (PayPal): the address is on paypal-account-review.com, which looks like PayPal but isn’t one of PayPal’s domains. Open the message to see the full check.",
      );
      assert.match(rows[14].label, /looks like Wells Fargo/u);
      // The accessible name and the shape: a triangle icon, not colour alone; no row says "checked" or "low risk".
      assert.equal(
        await gmail
          .getByRole("img", {
            name: "Suspicious sender: the name says PayPal, but the address is a free email address",
          })
          .count(),
        1,
      );
      assert.equal(await gmail.locator(".gpc-list-marker svg path").count(), MARKED.length * 3);
      assert.doesNotMatch(await gmail.locator("[role=main]").innerText(), /checked|low risk|safe/iu);
      // Nothing stored beyond the preferences, nothing sent, nothing in the badge.
      const local = await context.serviceWorkers()[0].evaluate(() => chrome.storage.local.get(null));
      // The sender history is not updated from list rows, and no list key is added.
      assert.deepEqual(
        Object.keys(local).filter((key) => key === "senderHistory" || /list|marker/iu.test(key)),
        [],
      );
      assert.deepEqual(unexpected, []);
    },
    messageListPage({ count: TEMPLATES.length }),
    { mode: "automatic" },
  );
});

test("markers do not move the row, change its height or cover Gmail's controls", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      await setPreferences(context, gmail, { listMarkers: false });
      await wait(600);
      const before = await layout(gmail);
      await setPreferences(context, null, { listMarkers: true });
      await settledMarkers(gmail, MARKED.length + 1);
      assert.deepEqual(await layout(gmail), before);
      // The marker sits inside the sender cell, clear of the checkbox, star and importance cells and of the subject,
      // in the visible sender line just before the first name.
      const overlaps = await gmail.evaluate(() =>
        [...document.querySelectorAll(".gpc-list-marker")].map((marker) => {
          const mark = marker.getBoundingClientRect();
          const cell = marker.closest("td").getBoundingClientRect();
          const name = marker.closest(".yW")?.querySelector("[email]").getBoundingClientRect();
          const gap = name ? name.left - mark.right : NaN;
          return {
            inside:
              mark.left >= cell.left && mark.right <= cell.right && mark.top >= cell.top && mark.bottom <= cell.bottom,
            beforeName: gap >= 4 && gap <= 8,
            size: [mark.width, mark.height],
          };
        }),
      );
      for (const overlap of overlaps) assert.deepEqual(overlap, { inside: true, beforeName: true, size: [16, 16] });
    },
    messageListPage({ count: TEMPLATES.length }),
    { mode: "automatic" },
  );
});

const LONG_NAME = "Dropbox " + "Support ".repeat(24);

// Where the marker sits against the visible sender name (the one in `div.yW`, not the screen-reader copy in `.afn`).
const markerGeometry = (gmail) =>
  gmail.evaluate(() =>
    [...document.querySelectorAll("tr.zA")].map((row) => {
      const box = (node) => node.getBoundingClientRect();
      const marker = row.querySelector(".gpc-list-marker");
      const name = box(row.querySelector(".yW [email]"));
      const cell = box(row.querySelector("td.yX"));
      const mark = box(marker);
      return {
        markers: row.querySelectorAll(".gpc-list-marker").length,
        inLine: marker.parentElement?.matches(".yW") === true && marker.parentElement.firstChild === marker,
        inScreenReaderCopy: Boolean(marker.closest(".afn")),
        gap: name.left - mark.right,
        centreOffset: Math.abs(mark.top + mark.height / 2 - (name.top + name.height / 2)),
        inside:
          mark.left >= cell.left && mark.right <= cell.right && mark.top >= cell.top && mark.bottom <= cell.bottom,
        size: [mark.width, mark.height],
      };
    }),
  );

// Live Gmail's CSS for the sender cell is not known: the same measurements hold for a block line, a flex line, and a
// flex cell.
const LAYOUTS = {
  "block line": "",
  "flex line": ".yW { display: flex; align-items: center; }",
  "flex cell": "td.yX { display: flex; align-items: center; block-size: 40px; } .yW { min-inline-size: 0; }",
};

for (const [layoutName, style] of Object.entries(LAYOUTS)) {
  test(`on a row built like live Gmail's (${layoutName}), the marker comes just before the visible sender name, centred on it, and a long name never cuts it`, async () => {
    await withFixture(
      async ({ gmail, context }) => {
        await setPreferences(context, gmail, { listMarkers: false });
        await wait(600);
        const before = await layout(gmail);
        await setPreferences(context, null, { listMarkers: true });
        await settledMarkers(gmail, 2);
        // The row keeps its height and the subject does not move.
        assert.deepEqual(await layout(gmail), before);
        const [short, long] = await markerGeometry(gmail);
        console.log(`live row marker, ${layoutName}: ` + JSON.stringify({ short, long }));
        for (const row of [short, long]) {
          assert.equal(row.markers, 1);
          assert.equal(row.inLine, true);
          assert.equal(row.inScreenReaderCopy, false);
          assert.ok(row.gap >= 4 && row.gap <= 8, "gap before the name: " + row.gap);
          assert.ok(row.centreOffset <= 1.5, "vertical centre off by " + row.centreOffset);
          assert.equal(row.inside, true, JSON.stringify(row));
          assert.deepEqual(row.size, [16, 16]);
        }
        // Gmail redraws the line by replacing its children: the marker goes with them and is drawn again, once.
        await gmail.evaluate(() => {
          const line = document.querySelector("tr.zA .yW");
          const copy = line.querySelector(".bA4").cloneNode(true);
          copy.querySelector("[email]").textContent = "Dropbox Team";
          line.replaceChildren(copy);
        });
        await gmail.locator("tr.zA").first().locator(".yW > .gpc-list-marker").waitFor();
        const drawn = await gmail.evaluate(() => {
          window.redrawn = document.querySelector("tr.zA .gpc-list-marker");
          return Boolean(window.redrawn);
        });
        assert.equal(drawn, true);
        await wait(500);
        assert.equal(
          await gmail.evaluate(() => window.redrawn.isConnected),
          true,
          "the marker was drawn again and again",
        );
        const [redrawn] = await markerGeometry(gmail);
        assert.ok(redrawn.gap >= 4 && redrawn.gap <= 8, "gap before the redrawn name: " + redrawn.gap);
        assert.equal(redrawn.inLine, true);
        // A row whose sender sits in the cell with no line of its own (the older structure) keeps today's place: the
        // end of the cell.
        await gmail.evaluate(() => {
          const line = document.querySelectorAll("tr.zA")[1].querySelector(".yW");
          line.replaceWith(line.querySelector("[email]"));
        });
        await gmail.waitForFunction(() => {
          const marker = document.querySelectorAll("tr.zA")[1].querySelector(".gpc-list-marker");
          return marker && !marker.dataset.place && marker.parentElement.matches("td.yX");
        });
        const fallback = await gmail.evaluate(() => {
          const marker = document.querySelectorAll("tr.zA")[1].querySelector(".gpc-list-marker");
          const cell = marker.parentElement.getBoundingClientRect();
          return {
            position: getComputedStyle(marker).position,
            endGap: cell.right - marker.getBoundingClientRect().right,
          };
        });
        assert.deepEqual(fallback, { position: "absolute", endGap: 4 });
        await settledMarkers(gmail, 2);
      },
      liveListPage([{}, { name: LONG_NAME }], { style }),
      { mode: "automatic" },
    );
  });
}

const DROPBOX_TIP =
  "Sender check only: the name says Dropbox, but the address is a free gmail.com address. Open the message to see the full check.";

// The tip's state, read in the page.
const tipState = (gmail) =>
  gmail.evaluate(() => {
    const tip = document.querySelector(".gpc-list-tip");
    if (!tip || tip.hidden) return { shown: false };
    const box = tip.getBoundingClientRect();
    const mark = document.querySelector(".gpc-list-marker").getBoundingClientRect();
    return {
      shown: true,
      text: tip.textContent,
      tips: document.querySelectorAll(".gpc-list-tip").length,
      pointerEvents: getComputedStyle(tip).pointerEvents,
      below: box.top - mark.bottom,
      leftAligned: Math.abs(box.left - mark.left),
      inViewport: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
    };
  });

// Moves the pointer onto the first marker's centre and resolves how long, in the page, the tip took to show.
async function hoverMarker(gmail) {
  const centre = await gmail.evaluate(() => {
    const box = document.querySelector(".gpc-list-marker").getBoundingClientRect();
    window.hoverAt = null;
    window.shownAt = null;
    addEventListener("mousemove", () => (window.hoverAt ??= performance.now()), { capture: true, once: true });
    const seen = () => {
      const tip = document.querySelector(".gpc-list-tip");
      if (tip && !tip.hidden) window.shownAt = performance.now();
      else requestAnimationFrame(seen);
    };
    requestAnimationFrame(seen);
    return [box.left + box.width / 2, box.top + box.height / 2];
  });
  await gmail.mouse.move(...centre);
  await gmail.waitForFunction(() => window.shownAt !== null);
  return gmail.evaluate(() => window.shownAt - window.hoverAt);
}

test("resting the pointer on a marker shows the extension's own tip under it at once; leaving, scrolling and Escape close it", async () => {
  await withFixture(
    async ({ gmail }) => {
      await gmail.mouse.move(1, 1);
      await settledMarkers(gmail, 1);
      const marker = gmail.locator(".gpc-list-marker");
      assert.equal(await marker.getAttribute("title"), null);
      assert.equal(await marker.getAttribute("aria-description"), DROPBOX_TIP);
      const delay = await hoverMarker(gmail);
      console.log("list tip shown after " + Math.round(delay) + " ms");
      assert.ok(delay < 400, "shown after " + delay + " ms");
      const shown = await tipState(gmail);
      assert.deepEqual(
        { ...shown, below: shown.below >= 4 && shown.below <= 10, leftAligned: shown.leftAligned <= 1 },
        {
          shown: true,
          text: DROPBOX_TIP,
          tips: 1,
          pointerEvents: "none",
          below: true,
          leftAligned: true,
          inViewport: true,
        },
      );
      // Leaving the marker closes it at once.
      const toolbar = await gmail.evaluate(() => {
        const box = document.querySelector("td.bq4").getBoundingClientRect();
        return [box.left + box.width / 2, box.top + box.height / 2];
      });
      await gmail.mouse.move(...toolbar);
      assert.deepEqual(await tipState(gmail), { shown: false });
      // Resting on the row's own hover actions elsewhere in the row opens nothing.
      await wait(400);
      assert.deepEqual(await tipState(gmail), { shown: false });
      // Escape closes it, and it stays closed until the pointer leaves the marker.
      await hoverMarker(gmail);
      await gmail.keyboard.press("Escape");
      assert.deepEqual(await tipState(gmail), { shown: false });
      await gmail.mouse.move(toolbar[0], toolbar[1] - 1);
      await wait(300);
      assert.deepEqual(await tipState(gmail), { shown: false });
      // Scrolling the list closes it.
      await gmail.mouse.move(...toolbar);
      await hoverMarker(gmail);
      await gmail.evaluate(() => document.querySelector(".scroller").dispatchEvent(new Event("scroll")));
      assert.deepEqual(await tipState(gmail), { shown: false });
    },
    liveListPage([{}]),
    { mode: "automatic" },
  );
});

test("the tip opens from the pointer's place even when another element lies over the marker", async () => {
  await withFixture(
    async ({ gmail }) => {
      await gmail.mouse.move(1, 1);
      await settledMarkers(gmail, 1);
      // A transparent layer over the whole row, as an overlay in Gmail would be: it takes every hover event.
      await gmail.evaluate(() => {
        const box = document.querySelector("tr.zA").getBoundingClientRect();
        const cover = document.createElement("div");
        cover.className = "cover";
        Object.assign(cover.style, {
          position: "fixed",
          left: box.left + "px",
          top: box.top + "px",
          width: box.width + "px",
          height: box.height + "px",
          zIndex: 100,
          background: "transparent",
        });
        document.body.append(cover);
      });
      const delay = await hoverMarker(gmail);
      assert.ok(delay < 400, "shown after " + delay + " ms");
      assert.equal(
        await gmail.evaluate(() => {
          const box = document.querySelector(".gpc-list-marker").getBoundingClientRect();
          return document.elementFromPoint(box.left + 8, box.top + 8).className;
        }),
        "cover",
      );
      assert.equal((await tipState(gmail)).text, DROPBOX_TIP);
      await gmail.mouse.move(1, 1);
      assert.deepEqual(await tipState(gmail), { shown: false });
    },
    liveListPage([{}]),
    { mode: "automatic" },
  );
});

test("the switch removes every marker at once and brings them back; manual mode does not turn them off", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      // The trusted row is marked here (no trusted list), the other four as usual.
      await settledMarkers(gmail, MARKED.length + 1);
      const worker = context.serviceWorkers()[0];
      // Count markers on every frame from the moment the switch changes: they go in one step, not row by row.
      await gmail.evaluate(() => {
        window.seen = [];
        const sample = () => {
          window.seen.push(document.querySelectorAll(".gpc-list-marker").length);
          if (window.seen.length < 40) requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      await worker.evaluate(() => chrome.storage.sync.set({ listMarkers: false }));
      await gmail.waitForFunction(() => document.querySelectorAll(".gpc-list-marker").length === 0);
      await gmail.waitForFunction(() => window.seen.length >= 40);
      const seen = await gmail.evaluate(() => window.seen);
      assert.ok(
        seen.every((count) => count === 0 || count === 5),
        seen.join(","),
      );
      // Off stops the work: a new look-alike row stays unmarked.
      await gmail.evaluate(() => {
        const span = document.querySelectorAll("tr.zA")[0].querySelector("[email]");
        span.setAttribute("email", "service@paypal-account-review.com");
        span.setAttribute("name", "PayPal");
      });
      await wait(600);
      assert.equal(await gmail.locator(".gpc-list-marker").count(), 0);
      await worker.evaluate(() => chrome.storage.sync.set({ listMarkers: true }));
      await settledMarkers(gmail, MARKED.length + 2);
    },
    messageListPage({ count: TEMPLATES.length }),
    { mode: "manual" },
  );
});

test("a row Gmail re-renders for another sender loses its marker before the next paint, and a new look-alike gets one", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      await setPreferences(context, gmail, { allowlist: [TRUSTED] });
      await settledMarkers(gmail, MARKED.length);
      // Attributes changed in place (InboxSDK: a row's contents are replaced while the <tr> stays).
      const sameFrame = await gmail.evaluate(async () => {
        const span = document.querySelectorAll("tr.zA")[1].querySelector("[email]");
        span.setAttribute("email", "petra.novak@company.example");
        span.setAttribute("name", "Petra Novak");
        await Promise.resolve();
        return document.querySelectorAll("tr.zA")[1].querySelector(".gpc-list-marker");
      });
      assert.equal(sameFrame, null);
      // The whole sender cell rewritten, as a re-render does: the marker follows the new sender.
      const rewritten = await gmail.evaluate(async () => {
        const row = document.querySelectorAll("tr.zA")[9];
        row.cells[4].innerHTML =
          '<div class="afn">x</div><div class="yW"><span class="yP" email="news@mail.localbakery.example" name="Local Bakery">Local Bakery</span></div>';
        await Promise.resolve();
        return row.querySelector(".gpc-list-marker");
      });
      assert.equal(rewritten, null);
      await gmail.evaluate(() => {
        const span = document.querySelectorAll("tr.zA")[0].querySelector("[email]");
        span.setAttribute("email", "service@paypal-account-review.com");
        span.setAttribute("name", "PayPal");
      });
      await gmail.locator("tr.zA").nth(0).locator(".gpc-list-marker").waitFor();
      // A row replaced by a new <tr> (Gmail adding rows on a new page of the list).
      await gmail.evaluate(() => {
        const row = document.querySelectorAll("tr.zA")[13];
        row.outerHTML = row.outerHTML
          .replace("petra.novak@company.example", "paypal.help.desk@gmail.com")
          .replace('name="Petra Novak"', 'name="PayPal Service"');
      });
      await gmail.locator("tr.zA").nth(13).locator('.gpc-list-marker[data-code="sender-brand-mismatch"]').waitFor();
      const markers = await settledMarkers(gmail, MARKED.length);
      assert.deepEqual(
        markers.map((marker, index) => marker && index).filter((value) => value !== null),
        [0, 12, 13, 14],
      );
    },
    messageListPage({ count: TEMPLATES.length }),
    { mode: "automatic" },
  );
});

test("the marker keeps 3:1 against the row in light and dark, read, unread, hovered and selected", async () => {
  for (const theme of ["light", "dark"]) {
    await withFixture(
      async ({ gmail, context }) => {
        await gmail.emulateMedia({ colorScheme: theme });
        await setPreferences(context, gmail, { allowlist: [TRUSTED] });
        await settledMarkers(gmail, MARKED.length);
        await installContrast(gmail);
        assert.equal(await gmail.locator(".gpc-list-marker").first().getAttribute("data-gpc-theme"), theme);
        const measure = () =>
          gmail.evaluate(() =>
            [...document.querySelectorAll(".gpc-list-marker")].map((marker) =>
              window.gpcContrast.text(marker.querySelector("svg"), "color"),
            ),
          );
        const ratios = { plain: await measure() };
        await gmail.locator("tr.zA").nth(1).hover();
        ratios.hover = await measure();
        await gmail.evaluate(() => document.querySelectorAll("tr.zA").forEach((row) => row.classList.add("x7")));
        ratios.selected = await measure();
        for (const [state, values] of Object.entries(ratios)) {
          console.log(`list marker contrast ${theme} ${state}: ${Math.min(...values)} – ${Math.max(...values)}`);
          for (const value of values) assert.ok(value >= 3, `${theme} ${state}: ${value}`);
        }
      },
      messageListPage({ count: TEMPLATES.length, theme }),
      { mode: "automatic" },
    );
  }
});

test("a list the reader cannot read shows no markers and never reports that checks are not running", async () => {
  // Gmail renames the row class and drops the sender attributes: nothing matches.
  const unreadable = messageListPage({ count: TEMPLATES.length })
    .replace(/class="zA /gu, 'class="zQ ')
    .replace(/ email="/gu, ' data-e="');
  await withFixture(
    async ({ gmail, unexpected }) => {
      await gmail.evaluate(() => {
        location.hash = "#inbox";
      });
      await wait(3_000);
      assert.equal(await gmail.locator(".gpc-list-marker").count(), 0);
      assert.equal(await gmail.locator(".gpc-health").count(), 0);
      assert.deepEqual(unexpected, []);
    },
    unreadable,
    { mode: "automatic" },
  );
});

const listArticle = (name, email) =>
  article(name, email, "<p>Hello, please see the update on your account.</p>", "4001");

for (const [index, mark] of MARKED.filter(([index]) => index === 1 || index === 9)) {
  const sender = TEMPLATES[index].senders.at(-1);
  test(`a row marked for ${mark} opens to a Suspicious banner with the same finding`, async () => {
    await withFixture(
      async ({ gmail }) => {
        const banner = gmail.locator(".gpc-banner").first();
        await banner.locator(".gpc-label").getByText("Suspicious", { exact: true }).waitFor();
        const text = await banner.textContent();
        if (mark === "sender-lookalike")
          assert.match(text, /paypal-account-review\.com uses the name PayPal but isn’t one of PayPal’s domains/u);
        else assert.match(text, /The sender name claims PayPal, but the sender address uses gmail\.com/u);
      },
      thread.replace(/<article[\s\S]*<\/article>/u, listArticle(sender.name, sender.address)),
      { mode: "automatic" },
    );
  });
}

// Gmail keeps the list and the open conversation as two panes and moves role="main" to the one in view. A tab loaded
// on a conversation builds the list in a pane that is not "main" yet; going back to the list only changes the role.
test("rows built before their pane became the main area are marked when it does", async () => {
  await withFixture(
    async ({ gmail, context }) => {
      // The same trusted sender as the first test, so the same rows are expected to be marked.
      await setPreferences(context, gmail, { allowlist: [TRUSTED] });
      await wait(600);
      assert.equal(
        await gmail.locator(".gpc-list-marker").count(),
        0,
        "a pane that is not the main area is left alone",
      );
      await gmail.evaluate(() => {
        document.querySelector("#thread-pane").removeAttribute("role");
        document.querySelector("#list-pane").setAttribute("role", "main");
      });
      const markers = await settledMarkers(gmail, MARKED.length);
      assert.deepEqual(
        markers.map((marker, index) => (marker ? index : null)).filter((index) => index !== null),
        MARKED.map(([index]) => index),
      );
    },
    messageListPage({ count: TEMPLATES.length }).replace(
      '<div role="main">',
      '<div id="thread-pane" role="main"></div><div id="list-pane">',
    ),
    { mode: "automatic" },
  );
});

// Gmail redraws rows when the list comes back into view: it replaces a sender line's children, or the whole row. The
// marker must be back before the next paint, not after an idle period, or it visibly blinks.
test("a marker comes back before the next paint when Gmail redraws its line or its row", async () => {
  await withFixture(
    async ({ gmail }) => {
      await settledMarkers(gmail, 1);
      const afterLineRedraw = await gmail.evaluate(async () => {
        const line = document.querySelector("tr.zA .yW");
        const fresh = [...line.children]
          .filter((node) => !node.matches(".gpc-list-marker"))
          .map((node) => node.cloneNode(true));
        line.replaceChildren(...fresh);
        // Mutation observers run before this continues; no timer and no frame has passed.
        await Promise.resolve();
        await Promise.resolve();
        return document.querySelectorAll("tr.zA .yW > .gpc-list-marker:first-child").length;
      });
      assert.equal(afterLineRedraw, 1, "the marker is redrawn in the same turn as the line");
      const afterRowRedraw = await gmail.evaluate(async () => {
        const row = document.querySelector("tr.zA");
        const fresh = row.cloneNode(true);
        fresh.querySelector(".gpc-list-marker").remove();
        row.replaceWith(fresh);
        await Promise.resolve();
        await Promise.resolve();
        return document.querySelectorAll("tr.zA .yW > .gpc-list-marker:first-child").length;
      });
      assert.equal(afterRowRedraw, 1, "a new row for the same sender is marked in the same turn");
      await settledMarkers(gmail, 1);
    },
    liveListPage([{}]),
    { mode: "automatic" },
  );
});
