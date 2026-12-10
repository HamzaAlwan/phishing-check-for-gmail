import assert from "node:assert/strict";
import test from "node:test";
import { EVIDENCE, INSTRUCTIONS, requestOpinion } from "../src/ai/opinion.js";
import { EVIDENCE as REVIEW_EVIDENCE } from "../src/session/review.js";

const signals = {
  findings: [{ code: "link-domain-mismatch", count: "one" }],
  partial: false,
  authentication: { spf: "pass", dkim: "pass", dmarc: "pass" },
  sender: { domain: "example.test", claimsBrand: null },
  links: { count: 1, domains: ["example.org"], evidence: [{ shown: null, destination: "example.org", flags: [] }] },
  attachments: { types: [] },
};

const IDS = [
  "sender-identity",
  "link-destination",
  "request-wording",
  "attachment",
  "authentication",
  "reviewer-instruction",
];

const answering = (answer) => async () =>
  Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(answer) } }] });

const ask = (answer, options = {}) =>
  requestOpinion(signals, "fixture-token", { fetcher: answering(answer), ...options });

test("the evidence set is the six fixed ids in order, shared by the review copy and the opinion module", () => {
  assert.deepEqual(Object.keys(EVIDENCE), IDS);
  assert.equal(EVIDENCE, REVIEW_EVIDENCE);
  assert.equal(EVIDENCE["reviewer-instruction"], "Instruction to the reviewer");
  assert.equal(EVIDENCE["sender-identity"], "Sender identity");
});

test("an answer's evidence ids come back in the model's order", async () => {
  const result = await ask({
    verdict: "suspicious",
    reason: "The link leads elsewhere.",
    evidence: ["link-destination", "request-wording"],
  });
  assert.deepEqual(result, {
    verdict: "suspicious",
    reason: "The link leads elsewhere.",
    evidence: ["link-destination", "request-wording"],
  });
});

test("an answer without evidence still counts, with an empty list", async () => {
  const result = await ask({ verdict: "uncertain", reason: "Limited evidence." });
  assert.deepEqual(result, { verdict: "uncertain", reason: "Limited evidence.", evidence: [] });
});

test("evidence is lower-cased and trimmed; unknown, non-string and repeated entries are dropped; three are kept", async () => {
  const result = await ask({
    verdict: "likely-phishing",
    reason: "Several signs.",
    evidence: [
      "Link-Destination ",
      "made-up",
      7,
      "link-destination",
      "attachment",
      "authentication",
      "sender-identity",
    ],
  });
  assert.deepEqual(result.evidence, ["link-destination", "attachment", "authentication"]);
});

test("a tag-like string with markup or a link never survives as evidence", async () => {
  const result = await ask({
    verdict: "suspicious",
    reason: "Odd.",
    evidence: ['<img src=x onerror="alert(1)">', "https://evil.example/link-destination", "link-destination"],
  });
  assert.deepEqual(result.evidence, ["link-destination"]);
});

test("evidence that is not a list, or a list longer than twelve, makes the answer unreadable", async () => {
  for (const evidence of ["link-destination", null, Array.from({ length: 13 }, () => "attachment"), { 0: "x" }]) {
    await assert.rejects(ask({ verdict: "suspicious", reason: "Odd.", evidence }), /unreadable/u, String(evidence));
  }
  const twelve = await ask({ verdict: "suspicious", reason: "Odd.", evidence: Array(12).fill("attachment") });
  assert.deepEqual(twelve.evidence, ["attachment"]);
});

test("any key besides verdict, reason and evidence makes the answer unreadable", async () => {
  await assert.rejects(ask({ verdict: "suspicious", reason: "Odd.", evidence: [], extra: "x" }), /unreadable/u);
  await assert.rejects(ask({ verdict: "suspicious", reason: "Odd.", confidence: 1 }), /unreadable/u);
});

test("the instructions state the answer form and name all six evidence ids", () => {
  assert.ok(INSTRUCTIONS.includes("{ verdict, reason, evidence }"));
  for (const id of IDS) assert.ok(INSTRUCTIONS.includes(id), id);
  assert.match(INSTRUCTIONS, /up to three, most important first, an empty list when none applies/u);
  assert.match(INSTRUCTIONS, /Use uncertain when evidence is insufficient/u);
  assert.match(INSTRUCTIONS, /Passing authentication and no rule findings alone do not establish legitimacy/u);
});

test("Claude gets a schema with a required evidence list of the six ids and no unsupported array limits", async () => {
  let format;
  await requestOpinion(signals, "fixture-token", {
    modelId: "claude-haiku-5.5",
    fetcher: async (_, options) => {
      format = JSON.parse(options.body).response_format;
      return answering({ verdict: "uncertain", reason: "Limited evidence.", evidence: [] })();
    },
  });
  const { schema } = format.json_schema;
  assert.equal(format.type, "json_schema");
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.required, ["verdict", "reason", "evidence"]);
  assert.deepEqual(schema.properties.evidence, { type: "array", items: { type: "string", enum: IDS } });
  assert.equal(JSON.stringify(schema).includes("maxItems"), false);
  assert.equal(JSON.stringify(schema).includes("uniqueItems"), false);
});

test("GPT routes keep the plain JSON format", async () => {
  let format;
  await requestOpinion(signals, "fixture-token", {
    modelId: "gpt-6-luna",
    fetcher: async (_, options) => {
      format = JSON.parse(options.body).response_format;
      return answering({ verdict: "uncertain", reason: "Limited evidence.", evidence: [] })();
    },
  });
  assert.deepEqual(format, { type: "json_object" });
});
