import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { presentLocal } from "../src/session/present.js";

const offer = (sender, options = {}) =>
  presentLocal({ result: analyzeMessage({ sender, links: [], text: "Hi", attachments: [] }, options) }, "manual")
    .trustAction;

test("E3: no add-trust offer when the sender's identity is in question", () => {
  assert.equal(offer({ name: "Team", address: "x@paypa1.com" }), null, "look-alike");
  assert.equal(offer({ name: "PayPal", address: "x@other.example" }), null, "brand mismatch");
  assert.equal(offer({ name: "PayPal", address: "x@gmail.com" }), null, "brand on free mail");
  assert.equal(
    offer({ name: "Acme Corp IT", address: "x@gmail.com" }, { ownAddress: "me@acme-corp.com" }),
    null,
    "own organisation name",
  );
  assert.equal(
    offer({ name: "me@acme-corp.com", address: "x@evil.example" }, { ownAddress: "me@acme-corp.com" }),
    null,
    "own address",
  );
});

test("E3: ordinary senders, even with other warnings, can still be trusted, and existing trust can be removed", () => {
  assert.equal(offer({ name: "Ann", address: "ann@partner.example" }), "add");
  const warned = presentLocal(
    {
      result: analyzeMessage({
        sender: { name: "Ann", address: "ann@partner.example" },
        links: [],
        text: "Please confirm your password.",
        attachments: [],
      }),
    },
    "manual",
  );
  assert.equal(warned.trustAction, "add");
  const trusted = analyzeMessage(
    { sender: { name: "PayPal", address: "x@other.example" }, links: [], text: "Hi", attachments: [] },
    { allowlist: ["other.example"] },
  );
  assert.equal(presentLocal({ result: trusted }, "manual").trustAction, "remove");
});
