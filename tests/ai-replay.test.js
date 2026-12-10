// Replays every recorded AI answer in tests/fixtures/ai-recordings/ through today's parser, with no network.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { evalItems, replayEval } from "../scripts/eval-ai.mjs";

const folder = new URL("./fixtures/ai-recordings/", import.meta.url);
const files = (await readdir(folder)).filter((name) => name.endsWith(".json")).sort();

const RECORDING_KEYS = ["format", "recordedAt", "provider", "model", "promptHash", "entries"];
const ENTRY_KEYS = ["id", "variant", "payloadHash", "status", "body", "parsed"];
const BODY_KEYS = ["model", "choices", "error"];
const CHOICE_KEYS = ["finish_reason", "message", "error"];
const ERROR_KEYS = ["code", "type"];

const within = (object, allowed, where) => {
  for (const key of Object.keys(object)) assert.ok(allowed.includes(key), `${where} holds ${key}`);
};

function assertTrimmed(entry, where) {
  within(entry, ENTRY_KEYS, where);
  const { body } = entry;
  if (body === null) return;
  within(body, BODY_KEYS, where + " body");
  if (body.error) within(body.error, ERROR_KEYS, where + " body.error");
  for (const choice of body.choices ?? []) {
    within(choice, CHOICE_KEYS, where + " choice");
    if (choice.message) within(choice.message, ["content"], where + " message");
    if (choice.error) within(choice.error, ERROR_KEYS, where + " choice.error");
  }
}

test("no AI recording is committed yet, so there is nothing to replay", { skip: files.length > 0 }, (t) => {
  t.diagnostic("Record one with npm run eval:ai -- --provider <id> --model <id> --record (billed).");
});

for (const file of files) {
  test(`the recorded answers in ${file} replay with no network and parse as recorded`, async (t) => {
    const original = globalThis.fetch;
    globalThis.fetch = async () => assert.fail("a replay reached the network");
    t.after(() => {
      globalThis.fetch = original;
    });
    const recording = JSON.parse(await readFile(new URL(file, folder), "utf8"));
    assert.equal(recording.format, 1);
    assert.deepEqual(Object.keys(recording).sort(), [...RECORDING_KEYS].sort());
    recording.entries.forEach((entry, index) => assertTrimmed(entry, `${file} entry ${index}`));
    const { changed, stale, missing } = await replayEval(evalItems(), recording);
    t.diagnostic(`recorded ${recording.recordedAt}; stale ${stale}, missing ${missing}`);
    assert.deepEqual(changed, []);
  });
}
