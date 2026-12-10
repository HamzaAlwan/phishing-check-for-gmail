import assert from "node:assert/strict";
import test from "node:test";
import { createReviewSlots } from "../src/session/review-slots.js";

test("one message runs one review at a time", () => {
  const slots = createReviewSlots();
  assert.ok(slots.begin("1/m", "q1") instanceof AbortController);
  assert.equal(slots.begin("1/m", "q2"), null);
  assert.ok(slots.begin("1/other", "q3"));
});

test("cancel needs the matching request and frees the message at once", () => {
  const slots = createReviewSlots();
  const first = slots.begin("1/m", "q1");
  assert.equal(slots.cancel("1/m", "wrong"), false);
  assert.equal(first.signal.aborted, false);
  assert.equal(slots.begin("1/m", "q2"), null);
  assert.equal(slots.cancel("1/m", "q1"), true);
  assert.equal(first.signal.aborted, true);
  assert.equal(first.signal.reason, "canceled");
  assert.ok(slots.begin("1/m", "q2"));
  assert.equal(slots.cancel("1/none", "q1"), false);
});

test("a canceled review that finishes late leaves the next review's slot in place", () => {
  const slots = createReviewSlots();
  const first = slots.begin("1/m", "q1");
  slots.cancel("1/m", "q1");
  const second = slots.begin("1/m", "q2");
  slots.finish("1/m", first);
  assert.equal(slots.begin("1/m", "q3"), null);
  assert.equal(slots.cancel("1/m", "q2"), true);
  assert.equal(second.signal.reason, "canceled");
  slots.finish("1/m", second);
  assert.equal(slots.size(), 0);
});

test("abortAll reaches running reviews with the connection-changed reason", () => {
  const slots = createReviewSlots();
  const first = slots.begin("1/a", "q1");
  const second = slots.begin("1/b", "q2");
  slots.abortAll();
  assert.equal(first.signal.reason, "connection-changed");
  assert.equal(second.signal.reason, "connection-changed");
});

test("nothing accumulates: a finished or canceled review is dropped", () => {
  const slots = createReviewSlots();
  const finished = slots.begin("1/a", "q1");
  slots.finish("1/a", finished);
  assert.equal(slots.size(), 0);
  const canceled = slots.begin("1/a", "q3");
  slots.cancel("1/a", "q3");
  assert.equal(slots.size(), 0);
  slots.finish("1/a", canceled);
  assert.equal(slots.size(), 0);
});
