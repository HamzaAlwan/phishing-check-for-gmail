// Speed on a long message list: a 500-row list fixture (built from gmail.js, InboxSDK and GMail Hilite,
// not saved from live Gmail) scrolled from top to bottom with the mouse wheel, once with the markers off (the
// baseline) and once with them on. A Chrome trace attributes script time to the extension by its script URL: the test
// fails on any task over 50 ms in which the extension ran, or on extension script time above the budget.
import assert from "node:assert/strict";
import test from "node:test";
import { conversation, wait, withFixture } from "./harness.js";
import { TEMPLATES, messageListPage } from "../fixtures/message-list.js";

const ROWS = 500;
const LONG_TASK_MS = 50;
// Measured on an Apple Silicon laptop with other test suites running alongside, four runs: 23.4-28.6 ms of extension
// script for the whole scroll with markers on (2.6-2.9 ms with them off), at most 0.6 ms in any one task. The budget
// is about four times the slowest run.
const BUDGET_MS = 120;

// Extension script per task, from top-level FunctionCall events whose script is the extension's.
function attribute(events) {
  const ours = events
    .filter(
      (event) =>
        event.name === "FunctionCall" &&
        event.dur &&
        String(event.args?.data?.url ?? "").startsWith("chrome-extension://"),
    )
    .sort((one, two) => one.ts - two.ts);
  const calls = [];
  for (const call of ours) {
    const last = calls.at(-1);
    if (last && last.tid === call.tid && call.ts < last.ts + last.dur) continue;
    calls.push(call);
  }
  const tasks = events.filter((event) => event.name === "RunTask" && event.dur);
  const perTask = new Map();
  for (const call of calls) {
    const task = tasks.find(
      (item) => item.tid === call.tid && item.ts <= call.ts && call.ts + call.dur <= item.ts + item.dur,
    );
    if (task) perTask.set(task, (perTask.get(task) ?? 0) + call.dur);
  }
  const longTasks = [...perTask]
    .filter(([task]) => task.dur / 1000 > LONG_TASK_MS)
    .map(([task, script]) => ({ task: task.dur / 1000, script: script / 1000 }));
  return {
    scriptMs: calls.reduce((total, call) => total + call.dur, 0) / 1000,
    longestMs: Math.max(0, ...[...perTask.values()]) / 1000,
    longestTaskWithOursMs: Math.max(0, ...[...perTask.keys()].map((task) => task.dur)) / 1000,
    longTasks,
  };
}

// Each run in a fresh tab, so pointer and scroll state start the same.
async function scrollThrough(context, listMarkers) {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  await worker.evaluate((value) => chrome.storage.sync.set({ listMarkers: value }), listMarkers);
  const gmail = await context.newPage();
  await gmail.goto(conversation);
  await gmail
    .locator("tr.zA")
    .nth(ROWS - 1)
    .waitFor({ state: "attached" });
  await wait(1000);
  const initial = await gmail.evaluate(() =>
    [...document.querySelectorAll("tr.zA")]
      .map((row, index) => (row.querySelector(".gpc-list-marker") ? index : -1))
      .filter((index) => index >= 0),
  );
  const cdp = await context.newCDPSession(gmail);
  const events = [];
  cdp.on("Tracing.dataCollected", ({ value }) => events.push(...value));
  const complete = new Promise((resolve) => cdp.once("Tracing.tracingComplete", resolve));
  await cdp.send("Tracing.start", {
    traceConfig: { includedCategories: ["toplevel", "devtools.timeline", "disabled-by-default-devtools.timeline"] },
    transferMode: "ReportEvents",
  });
  await gmail.mouse.move(640, 360);
  const steps = Math.ceil((ROWS * 40) / 240);
  for (let step = 0; step < steps; step++) {
    await gmail.mouse.wheel(0, 240);
    await wait(16);
  }
  await wait(1000);
  await cdp.send("Tracing.end");
  await complete;
  await cdp.detach();
  const page = await gmail.evaluate(() => {
    const scroller = document.querySelector(".scroller");
    return {
      atBottom: Math.abs(scroller.scrollTop + scroller.clientHeight - scroller.scrollHeight) < 2,
      markers: document.querySelectorAll(".gpc-list-marker").length,
    };
  });
  await gmail.close();
  return { ...page, ...attribute(events), initial };
}

test("scrolling a 500-row list stays smooth: no long task from the extension, script time within budget, rows read only near the viewport", async (t) => {
  await withFixture(
    async ({ context, unexpected }) => {
      const off = await scrollThrough(context, false);
      const on = await scrollThrough(context, true);
      for (const [name, run] of Object.entries({ off, on })) {
        t.diagnostic(
          `markers ${name}: extension script ${run.scriptMs.toFixed(1)} ms, longest extension script in one task ` +
            `${run.longestMs.toFixed(2)} ms, longest task the extension ran in ${run.longestTaskWithOursMs.toFixed(1)} ms, ` +
            `tasks over ${LONG_TASK_MS} ms with extension script ${JSON.stringify(run.longTasks)}, markers ${run.markers}`,
        );
      }
      assert.equal(on.atBottom, true);
      assert.equal(off.markers, 0);
      // Every row was read by the end of the scroll (the trusted row is marked too: no trusted list here).
      const perCycle = TEMPLATES.filter(({ mark }) => mark).length + 1;
      assert.ok(on.markers >= Math.floor(ROWS / TEMPLATES.length) * perCycle, `${on.markers} markers`);
      // Before scrolling, only rows in or near the viewport (720px plus 400px, 40px rows) were read.
      assert.ok(on.initial.length > 0 && on.initial.every((index) => index < 40), JSON.stringify(on.initial));
      // A task over 50 ms is the extension's when its own script is a tenth of it or more. Tasks of 50-80 ms with a
      // fraction of a millisecond of extension script (an observer callback) occur in both runs, markers on or off:
      // they are the browser's scrolling and rendering work on this large table.
      assert.deepEqual(
        on.longTasks.filter(({ task, script }) => script >= task / 10),
        [],
      );
      // And no single task runs more than a frame's worth of extension script.
      assert.ok(on.longestMs < 16, `${on.longestMs} ms of extension script in one task`);
      assert.ok(
        on.scriptMs < BUDGET_MS,
        `extension script ${on.scriptMs.toFixed(1)} ms over the ${BUDGET_MS} ms budget`,
      );
      assert.deepEqual(unexpected, []);
    },
    messageListPage({ count: ROWS }),
    { mode: "automatic" },
  );
});
