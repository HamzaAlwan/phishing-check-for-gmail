import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { findingCodes } from "../src/ai/signals.js";
import { groupOf, whyFor } from "../src/ui/guidance.js";

// Codes the AI deliberately does not receive, each with its reason.
const KEPT_FROM_AI = new Map([
  [
    "sender-first-contact-address",
    "it says who has written to the reader before, and the AI payload was left as it is",
  ],
]);

async function emittedCodes() {
  const folder = new URL("../src/detection/", import.meta.url);
  const codes = new Set(["header-spf", "header-dkim", "header-dmarc"]);
  for (const name of await readdir(folder)) {
    const source = await readFile(new URL(name, folder), "utf8");
    for (const [, code] of source.matchAll(
      /["']((?:sender|link|content|attachment|header|gmail|combo)-[a-z]+(?:-[a-z]+)*)["']/gu,
    ))
      codes.add(code);
  }
  return codes;
}

test("E2: every finding code has an explanation, a display group, and an AI routing decision", async () => {
  const codes = await emittedCodes();
  assert.ok(codes.size > 30);
  const fallback = whyFor("no-such-code");
  for (const code of codes) {
    assert.notEqual(whyFor(code), fallback, `${code} has no WHY entry`);
    assert.ok(groupOf(code), `${code} has no display group`);
    assert.ok(
      findingCodes.has(code) || KEPT_FROM_AI.has(code),
      `${code} is neither sent to the AI nor listed as kept from it`,
    );
  }
  for (const code of findingCodes) assert.ok(codes.has(code), `${code} is sent to the AI but no rule emits it`);
});
