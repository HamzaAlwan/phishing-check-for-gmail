import assert from "node:assert/strict";
import test from "node:test";
import { ROUTE_COPY, routeFacts } from "../src/ai/route-copy.js";
import { TRANSPORTS } from "../src/ai/address.js";

const LOCAL_ADDRESS = "http://127.0.0.1:11434";
const OWN_HTTPS_ADDRESS = "https://models.example.com/v1";
const OWN_THIS_COMPUTER_ADDRESS = "http://127.0.0.2:8080";
const OWN_HTTP_ADDRESS = "http://192.168.1.20:8080";
const MODEL = "qwen3:0.6b";
const CLOUD_MODEL = "gpt-oss:120b-cloud";

const facts = (input, isInGmail) => routeFacts(input, { isInGmail });

test("Local model: the To row names the address only outside Gmail", () => {
  const input = { provider: "local", model: MODEL, address: LOCAL_ADDRESS, transport: TRANSPORTS.thisComputer };
  const inGmail = facts(input, true);
  assert.equal(inGmail.route, "An app on this computer (qwen3:0.6b)");
  assert.ok(!inGmail.route.includes("127.0.0.1"));
  assert.equal(facts(input, false).route, "An app on this computer at http://127.0.0.1:11434 (qwen3:0.6b)");
  for (const result of [inGmail, facts(input, false)]) {
    assert.equal(result.account, "");
    assert.equal(result.modelLabel, MODEL);
    assert.equal(result.providerName, "Local model");
    assert.equal(result.privacy, "Sent only to an app on this computer.");
    assert.deepEqual(result.warnings, []);
  }
});

test("Own server over https: the host shows outside Gmail, never in Gmail", () => {
  const input = { provider: "own", model: MODEL, address: OWN_HTTPS_ADDRESS, transport: TRANSPORTS.https };
  const inGmail = facts(input, true);
  assert.equal(inGmail.route, "Your own server (qwen3:0.6b), over https");
  assert.ok(!inGmail.route.includes("models.example.com"));
  const inPages = facts(input, false);
  assert.equal(inPages.route, "Your own server at models.example.com (qwen3:0.6b), over https");
  assert.equal(inPages.privacy, "The email is sent over https to models.example.com.");
  assert.equal(inPages.providerName, "Own server");
  assert.deepEqual(inPages.warnings, []);
});

test("Own server over plain http: the route says so and the warning is added", () => {
  const input = { provider: "own", model: MODEL, address: OWN_HTTP_ADDRESS, transport: TRANSPORTS.plainHttp };
  const warning = "Plain http: the email travels unencrypted on your network.";
  const inGmail = facts(input, true);
  assert.equal(inGmail.route, "Your own server (qwen3:0.6b), over plain http");
  assert.ok(!inGmail.route.includes("192.168.1.20"));
  assert.deepEqual(inGmail.warnings, [warning]);
  const inPages = facts(input, false);
  assert.equal(inPages.route, "Your own server at 192.168.1.20:8080 (qwen3:0.6b), over plain http");
  assert.equal(inPages.privacy, warning);
  assert.deepEqual(inPages.warnings, [warning]);
});

test("Own server on this computer: worded as this computer, no https, no warning, no host in Gmail", () => {
  const input = {
    provider: "own",
    model: MODEL,
    address: OWN_THIS_COMPUTER_ADDRESS,
    transport: TRANSPORTS.thisComputer,
  };
  const inGmail = facts(input, true);
  assert.equal(inGmail.route, "Your own server on this computer (qwen3:0.6b)");
  assert.equal(inGmail.privacy, ROUTE_COPY.localPrivacy);
  assert.deepEqual(inGmail.warnings, []);
  assert.ok(!JSON.stringify(inGmail).includes("127.0.0.2"));
  const inPages = facts(input, false);
  assert.equal(inPages.route, "Your own server on this computer at 127.0.0.2:8080 (qwen3:0.6b)");
  assert.equal(inPages.privacy, ROUTE_COPY.localPrivacy);
  assert.deepEqual(inPages.warnings, []);
  assert.equal(facts({ ...input, address: "" }, false).route, "Your own server on this computer (qwen3:0.6b)");
});

test("a model ending in cloud adds the cloud note on every address route", () => {
  const note = "This model runs on ollama.com, so the email leaves this computer.";
  const cases = [
    { provider: "local", address: LOCAL_ADDRESS, transport: TRANSPORTS.thisComputer },
    { provider: "own", address: OWN_HTTPS_ADDRESS, transport: TRANSPORTS.https },
    { provider: "own", address: OWN_HTTP_ADDRESS, transport: TRANSPORTS.plainHttp },
  ];
  for (const input of cases)
    for (const isInGmail of [true, false]) {
      assert.ok(facts({ ...input, model: CLOUD_MODEL }, isInGmail).warnings.includes(note), input.provider);
      assert.ok(!facts({ ...input, model: MODEL }, isInGmail).warnings.includes(note), input.provider);
    }
  assert.equal(ROUTE_COPY.cloudModelNote, note);
  assert.equal(
    ROUTE_COPY.qualityNote,
    "Small local models judge phishing less reliably than the cloud models. Treat the answer as a hint.",
  );
});

test("cloud routes keep today's wording", () => {
  assert.deepEqual(facts({ provider: "openai", model: "gpt-6-luna" }, true), {
    route: "OpenAI (GPT-6 Luna)",
    account: "OpenAI",
    modelLabel: "GPT-6 Luna",
    providerName: "OpenAI",
    privacy: "The request disables optional response storage. OpenAI’s API retention terms apply.",
    warnings: [],
  });
  const routed = facts({ provider: "openrouter", model: "claude-sonnet-5.5" }, false);
  assert.equal(routed.route, "OpenRouter → Amazon Bedrock or Google Vertex (Anthropic Claude Sonnet 5.5)");
  assert.equal(routed.account, "OpenRouter");
});

test("in Gmail no field of the facts holds an address or host, on any transport", () => {
  const cases = [
    { provider: "local", address: LOCAL_ADDRESS, transport: TRANSPORTS.thisComputer },
    { provider: "own", address: OWN_HTTPS_ADDRESS, transport: TRANSPORTS.https },
    { provider: "own", address: OWN_HTTP_ADDRESS, transport: TRANSPORTS.plainHttp },
  ];
  for (const input of cases) {
    const result = facts({ ...input, model: CLOUD_MODEL }, true);
    const strings = [
      result.route,
      result.account,
      result.modelLabel,
      result.providerName,
      result.privacy,
      ...result.warnings,
    ];
    for (const text of strings)
      for (const secret of ["127.0.0.1", "models.example.com", "192.168.1.20"])
        assert.ok(!text.includes(secret), `${input.transport}: ${text}`);
  }
});

test("a model ending in :cloud adds the cloud note too", () => {
  const input = { provider: "local", model: "qwen3:cloud", address: LOCAL_ADDRESS, transport: TRANSPORTS.thisComputer };
  assert.deepEqual(facts(input, false).warnings, [ROUTE_COPY.cloudModelNote]);
});

test("a missing or invalid address on an own route gives host-free wording instead of throwing", () => {
  for (const address of [undefined, "", "not a url"]) {
    const input = { provider: "own", model: MODEL, address, transport: TRANSPORTS.https };
    assert.equal(facts(input, false).route, "Your own server (qwen3:0.6b), over https");
    assert.equal(facts(input, false).privacy, "");
  }
});
