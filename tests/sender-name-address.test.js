import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";

const run = (name, address, options) =>
  analyzeMessage(
    { sender: { name, address }, links: [], text: "Please see the note below.", attachments: [] },
    options,
  );
const finding = (result) => result.findings.find(({ code }) => code === "sender-name-address");

test("a display name carrying another organisation's address is caught for any company", () => {
  for (const name of [
    "ceo@northwind-traders.example",
    "CEO (ceo@northwind-traders.example)",
    '"ceo@northwind-traders.example"',
    "<ceo@northwind-traders.example>",
    "Anna Berg anna.berg@northwind-traders.example",
  ]) {
    const result = run(name, "someone@elsewhere.example");
    const found = finding(result);
    assert.ok(found, name);
    assert.equal(found.points, 25);
    assert.match(found.details[0], /northwind-traders\.example/u);
    assert.match(found.details[0], /elsewhere\.example/u);
    assert.equal(result.label, "Suspicious", name);
  }
});

test("confusable letters and zero-width characters in the name's address are still read", () => {
  assert.ok(finding(run("ceo@nоrthwind.example", "x@elsewhere.example")));
  assert.ok(finding(run("ceo@north​wind.example", "x@elsewhere.example")));
});

test("the same organisation, a subdomain, or a name without an address is not flagged", () => {
  assert.equal(finding(run("anna@northwind.example", "anna@northwind.example")), undefined);
  assert.equal(finding(run("anna@northwind.example", "noreply@mail.northwind.example")), undefined);
  assert.equal(finding(run("Anna Berg", "anna@northwind.example")), undefined);
  assert.equal(finding(run("Support@Home", "help@supportathome.example")), undefined);
  assert.equal(finding(run("@northwind on social", "news@northwind.example")), undefined);
  assert.equal(run("Anna Berg (anna@northwind.example)", "anna@northwind.example").score, 0);
});

test("mailing lists and help-desk tools that write the author's address with 'via' stay below Suspicious", () => {
  for (const [name, address] of [
    ["'anna@northwind.example' via Hiking Club", "hiking-club@googlegroups.com"],
    ["anna@northwind.example via dev-list", "dev-list@lists.fabrikam.example"],
    ["Anna Berg (anna@northwind.example) via Helpdesk", "support@fabrikam.zendesk.com"],
  ]) {
    const result = run(name, address);
    const found = finding(result);
    assert.ok(found, name);
    assert.equal(found.points, 8);
    assert.match(found.details[0], /via/u);
    assert.equal(result.label, "Safe", name);
    assert.equal(run(name, address, { sensitivity: "high" }).label, "Safe", name);
  }
});

test("the user's own address in the name stays one finding (sender-own-address)", () => {
  const result = run("me@acme-corp.com", "x@evil-relay.example", { ownAddress: "me@acme-corp.com" });
  assert.deepEqual(
    result.findings.map(({ code }) => code).filter((code) => code.startsWith("sender-")),
    ["sender-own-address"],
  );
});

test("a very long display name full of @ signs is read quickly", () => {
  const name = "a@".repeat(20000) + "b".repeat(20000);
  // Fastest of three runs, so a busy machine does not fail the test.
  let ms = Infinity;
  for (let attempt = 0; attempt < 3; attempt++) {
    const start = performance.now();
    run(name, "x@elsewhere.example");
    ms = Math.min(ms, performance.now() - start);
  }
  assert.ok(ms < 250, `took ${ms.toFixed(0)} ms`);
});
