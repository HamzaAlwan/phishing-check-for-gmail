import assert from "node:assert/strict";
import test from "node:test";
import { KEEP_ALIVE_INTERVAL_MS, withKeepAlive } from "../src/ai/keep-alive.js";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TASK_MS = 60;
const PING_MS = 5;

test("the default ping interval stays below Chrome's 30 second limit", () => {
  assert.equal(KEEP_ALIVE_INTERVAL_MS, 10000);
});

test("pings while a task runs and returns its result", async () => {
  let pings = 0;
  const result = await withKeepAlive(
    wait(TASK_MS).then(() => "answer"),
    { intervalMs: PING_MS, ping: () => pings++ },
  );
  assert.equal(result, "answer");
  assert.ok(pings >= 3, "pings: " + pings);
});

test("stops pinging once the task has resolved", async () => {
  let pings = 0;
  await withKeepAlive(wait(TASK_MS), { intervalMs: PING_MS, ping: () => pings++ });
  const after = pings;
  await wait(TASK_MS);
  assert.equal(pings, after);
});

test("rejects with the same error and stops pinging when the task fails", async () => {
  let pings = 0;
  const failure = new Error("model down");
  await assert.rejects(
    withKeepAlive(
      wait(TASK_MS).then(() => Promise.reject(failure)),
      { intervalMs: PING_MS, ping: () => pings++ },
    ),
    (error) => error === failure,
  );
  const after = pings;
  await wait(TASK_MS);
  assert.equal(pings, after);
});

test("a failing ping does not break the task", async () => {
  const result = await withKeepAlive(
    wait(TASK_MS).then(() => "ok"),
    {
      intervalMs: PING_MS,
      ping: () => Promise.reject(new Error("no api")),
    },
  );
  assert.equal(result, "ok");
});

test("pings once at the start, before the first interval has passed", async () => {
  let pings = 0;
  await withKeepAlive(wait(TASK_MS), { intervalMs: 10 * TASK_MS, ping: () => pings++ });
  assert.equal(pings, 1);
});
