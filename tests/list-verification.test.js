import assert from "node:assert/strict";
import test from "node:test";
import { defaultCatalog } from "../src/detection/catalog.js";
import { findTracker } from "../src/detection/trackers.js";

// F1 (November 2026): entries checked against public sources. See the roadmap progress report for the sources.
test("verified shorteners stay listed", () => {
  for (const host of ["ow.ly", "buff.ly", "tiny.cc", "v.gd", "t.ly", "s.id", "bit.do", "qrco.de"]) {
    assert.ok(defaultCatalog.shorteners.has(host), host);
  }
});

test("verified trackers stay listed and an unconfirmed one is gone", () => {
  for (const host of ["x.mlsend2.com", "x.lt.acemlna.com", "x.acemlnc.com"])
    assert.ok(findTracker(new URL("https://" + host + "/a")), host);
  // No public source showed acemlnd.com as a click tracker, so its links are judged by their own destination.
  assert.equal(findTracker(new URL("https://x.acemlnd.com/a")), null);
});
