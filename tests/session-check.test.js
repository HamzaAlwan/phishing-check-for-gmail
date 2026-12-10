import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeSafely,
  checkEffects,
  createCheck,
  decideImport,
  headerFetchResult,
  headerPhase,
  messageRemains,
  reduceCheck,
  rescorePlan,
  shouldLatchAutoHeader,
  stageImport,
} from "../src/session/check.js";
import {
  aiSubmitAction,
  ollamaSetupSteps,
  presentAiForm,
  presentPreferences,
  reviewAllowlist,
  settleSettings,
} from "../src/session/settings.js";
import { REVIEW_COPY, reviewGate } from "../src/session/review.js";
import { ADDRESS_COPY } from "../src/ai/address.js";
import { SERVER_CHECK_COPY } from "../src/ai/credential-check.js";
import { ROUTE_COPY } from "../src/ai/route-copy.js";
import { oneClickActive, oneClickRecord } from "../src/session/one-click.js";

const body = {};
const otherBody = {};

test("a message check scores, keeps headers, and a later clear drops the fetch but remembers the auto latch", () => {
  let check = reduceCheck(createCheck(), {
    type: "score",
    revision: "r1",
    snapshot: { sender: { address: "a@shop.example" }, text: "Hi" },
    result: { status: "checked" },
  });
  check = reduceCheck(check, { type: "header-begin", id: "fetch-1", automatic: true });
  check = reduceCheck(check, { type: "set-headers", headers: { binding: "strong" } });
  const loading = reduceCheck(check, { type: "ai-begin", connectionId: "c", requestId: "q" });
  const rescored = reduceCheck(loading, {
    type: "score",
    revision: "r2",
    snapshot: loading.snapshot,
    result: { status: "checked", score: 0 },
  });
  assert.equal(rescored.headers.binding, "strong");
  assert.equal(rescored.ai, null);
  assert.equal(checkEffects(loading, rescored, { type: "score" }).cancelAi, true);
  const begunAgain = reduceCheck(loading, { type: "ai-begin", connectionId: "c", requestId: "other" });
  assert.equal(begunAgain, loading);
  const cleared = reduceCheck({ ...rescored, autoHeaderSender: "a@shop.example" }, { type: "clear" });
  assert.equal(cleared.result, null);
  assert.equal(cleared.headers, null);
  assert.equal(cleared.autoHeaderSender, "a@shop.example");
  assert.equal(checkEffects(rescored, cleared, { type: "clear" }).abortHeaderId, "fetch-1");
});

test("header fetches and automatic retries follow the request that started them", () => {
  const check = reduceCheck(createCheck(), { type: "header-begin", id: "fetch-1", automatic: false });
  assert.equal(reduceCheck(check, { type: "header-begin", id: "fetch-2", automatic: false }), check);
  assert.equal(headerFetchResult(check, "fetch-1", null), "current");
  assert.equal(headerFetchResult({ ...check, headers: { binding: "strong" } }, "fetch-1", null), "superseded");
  assert.equal(headerFetchResult(reduceCheck(check, { type: "header-end", id: "other" }), "fetch-1", null), "current");
  const ended = reduceCheck(check, { type: "header-end", id: "fetch-1" });
  assert.equal(ended.headerRequest, null);
  assert.equal(checkEffects(check, ended, { type: "header-end" }).abortHeaderId, null);
  const latched = reduceCheck(createCheck(), { type: "latch-auto", address: "a@shop.example" });
  assert.equal(shouldLatchAutoHeader(latched, { enabled: true, address: "a@shop.example", messageId: "m1" }), false);
  assert.equal(
    shouldLatchAutoHeader(createCheck(), { enabled: true, address: "a@shop.example", messageId: "m1" }),
    true,
  );
  const automatic = reduceCheck(createCheck(), { type: "header-begin", id: "fetch-1", automatic: true });
  const released = reduceCheck({ ...automatic, autoHeaderSender: "a@shop.example" }, { type: "release-auto" });
  assert.equal(released.headerRequest, null);
  assert.equal(released.autoHeaderSender, undefined);
  assert.equal(reduceCheck(check, { type: "release-auto" }).headerRequest.id, "fetch-1");
});

test("a check that throws gives the unavailable result instead of stopping the caller", () => {
  const snapshot = { sender: { address: "x@xn--0.com" } };
  const options = { sensitivity: "standard" };
  const failed = analyzeSafely(
    () => {
      throw new RangeError("Invalid input");
    },
    snapshot,
    options,
  );
  assert.deepEqual(failed, {
    status: "unavailable",
    score: null,
    label: "Unable to check",
    coverage: [],
    findings: [],
    // A check that threw, as distinct from a message that could not be read (also "unavailable").
    failed: true,
  });
  const seen = [];
  const result = { status: "checked", score: 0, label: "Low risk", coverage: [], findings: [] };
  assert.equal(
    analyzeSafely(
      (...args) => {
        seen.push(args);
        return result;
      },
      snapshot,
      options,
    ),
    result,
  );
  assert.deepEqual(seen, [[snapshot, options]]);
});

test("a header request exists exactly while the phase is loading", () => {
  const begin = { type: "header-begin", id: "fetch-1", automatic: true };
  const success = { kind: "success", text: "Headers retrieved." };
  const failure = { kind: "error", text: "Gmail took too long." };
  const sequences = {
    "begin": [begin],
    "begin, result success": [
      begin,
      { type: "header-result", id: "fetch-1", status: success, headers: { binding: "strong" } },
    ],
    "begin, result error": [begin, { type: "header-result", id: "fetch-1", status: failure }],
    "begin, import": [begin, { type: "import-headers", headers: { binding: "strong" } }],
    "begin, clear": [begin, { type: "clear" }],
    "begin, release-auto": [begin, { type: "release-auto" }],
    "begin, end": [begin, { type: "header-end", id: "fetch-1" }],
    "begin, stale result, end": [
      begin,
      { type: "header-result", id: "other", status: success },
      { type: "header-end", id: "fetch-1" },
    ],
  };
  for (const [name, events] of Object.entries(sequences)) {
    let check = reduceCheck(createCheck(), {
      type: "score",
      revision: "r1",
      snapshot: { sender: { address: "a@shop.example" } },
      result: { status: "checked" },
    });
    assert.equal(headerPhase(check), "idle", name);
    for (const event of events) {
      check = reduceCheck(check, event);
      assert.equal(check.headerRequest !== null, headerPhase(check) === "loading", `${name}: ${event.type}`);
    }
  }
  let check = reduceCheck(createCheck(), begin);
  assert.equal(headerPhase(check), "loading");
  check = reduceCheck(check, {
    type: "header-result",
    id: "fetch-1",
    status: success,
    headers: { binding: "strong" },
  });
  assert.equal(headerPhase(check), "success");
  assert.deepEqual(check.headers, { binding: "strong" });
  assert.equal(
    headerPhase(
      reduceCheck(reduceCheck(createCheck(), begin), { type: "header-result", id: "fetch-1", status: failure }),
    ),
    "error",
  );
  // A status alone never claims a fetch is running, and never replaces the status of a running fetch.
  assert.equal(
    reduceCheck(createCheck(), { type: "header-status", status: { kind: "loading", text: "x" } }).headerStatus,
    null,
  );
  const running = reduceCheck(createCheck(), begin);
  assert.equal(reduceCheck(running, { type: "header-status", status: failure }), running);
});

test("an import during a fetch aborts it", () => {
  const previous = reduceCheck(createCheck(), { type: "header-begin", id: "fetch-1", automatic: false });
  const event = { type: "import-headers", headers: { binding: "strong" } };
  const next = reduceCheck(previous, event);
  assert.equal(checkEffects(previous, next, event).abortHeaderId, "fetch-1");
  assert.equal(headerPhase(next), "idle");
  assert.deepEqual(next.headers, { binding: "strong" });
  const done = reduceCheck(createCheck(), { type: "header-status", status: { kind: "error", text: "x" } });
  assert.equal(headerPhase(reduceCheck(done, event)), "idle");
});

test("a stale result is dropped", () => {
  const check = reduceCheck(createCheck(), { type: "header-begin", id: "fetch-1", automatic: false });
  const stale = { type: "header-result", id: "other", status: { kind: "success", text: "x" }, headers: {} };
  assert.equal(reduceCheck(check, stale), check);
  assert.equal(reduceCheck(createCheck(), stale).headerStatus, null);
  // The end of a fetch that delivered its result drops the controller; it does not abort it.
  const result = { type: "header-result", id: "fetch-1", status: { kind: "success", text: "x" } };
  const finished = reduceCheck(check, result);
  const effects = checkEffects(check, finished, result);
  assert.equal(effects.abortHeaderId, null);
  assert.equal(effects.dropHeaderId, "fetch-1");
});

test("reconcile keeps, replaces, or clears a message from the scan mode and sender", () => {
  const scored = {
    ...createCheck(),
    result: { status: "checked" },
    evidence: '{"text":"Hi"}',
    snapshot: { sender: { address: "a@shop.example" } },
  };
  const changed = {
    mode: "automatic",
    body: true,
    messageId: "m1",
    evidence: '{"text":"Edited"}',
    senderAddress: "a@shop.example",
  };
  assert.equal(rescorePlan(scored, changed), "score");
  assert.equal(rescorePlan(scored, { ...changed, senderAddress: "b@other.example" }), "replace");
  assert.equal(rescorePlan(scored, { ...changed, mode: "manual" }), "clear");
  assert.equal(rescorePlan(scored, { ...changed, evidence: scored.evidence }), "keep");
  assert.equal(messageRemains({ id: "1", legacyId: "L", body }, { id: "1", legacyId: "L", body }, true), true);
  assert.equal(
    messageRemains({ id: "1", legacyId: "L", body }, { id: "1", legacyId: "L", body: otherBody }, true),
    false,
  );
});

test("an import commits only the staged preview, and a weak match waits for confirmation", () => {
  const headers = { binding: "weak" };
  const pending = stageImport({ evidence: "e", token: "t", headers, previous: null });
  const attempt = { evidence: "e", token: "t", previous: null, confirmWeak: false };
  assert.equal(decideImport(pending, attempt).name, "hold");
  assert.equal(decideImport(pending, { ...attempt, confirmWeak: true }).name, "apply");
  assert.equal(decideImport(pending, { ...attempt, evidence: "other" }).name, "stale");
  const strong = stageImport({ evidence: "e", token: "t", headers: { binding: "strong" }, previous: headers });
  assert.equal(decideImport(strong, { evidence: "e", token: "t", previous: null, confirmWeak: false }).name, "stale");
});

test("settings and the AI review each have one phase for every visible outcome", () => {
  assert.equal(
    presentPreferences({ name: "loading", message: "", mode: "manual", suspicious: 25, likely: 65 }).fieldsDisabled,
    true,
  );
  assert.equal(
    presentPreferences({ name: "ready", message: "", mode: "automatic", suspicious: 25, likely: 65 })
      .autoHeadersDisabled,
    false,
  );
  assert.equal(
    reviewAllowlist("bad\nok.example", (line) => (line.includes(".") ? line : null)).message,
    "Enter a valid address or domain on line 1.",
  );
  const form = {
    provider: {
      credential: "OpenRouter API key",
      keyPage: "https://openrouter.ai/keys",
      route: "OpenRouter → Anthropic",
      privacy: "Kept.",
      name: "OpenRouter",
    },
    connected: true,
    active: { provider: "openrouter", model: "gpt-6.1-terra", label: "OpenRouter direct", modelLabel: "GPT-6.1 Terra" },
    selectedProviderId: "openrouter",
    token: "",
    available: true,
    saving: false,
  };
  assert.equal(presentAiForm({ ...form, selectedModelId: "claude-haiku-5.5" }).connectLabel, "Save model");
  assert.equal(presentAiForm({ ...form, selectedModelId: "gpt-6.1-terra" }).connectDisabled, true);
  // A leftover entry or permission with no usable connection still offers Disconnect, and only then.
  const disconnected = { ...form, connected: false, active: null, selectedModelId: "gpt-6.1-terra" };
  assert.equal(presentAiForm(disconnected).disconnectHidden, true);
  assert.equal(presentAiForm({ ...disconnected, leftover: true }).disconnectHidden, false);
  assert.equal(presentAiForm({ ...disconnected, leftover: true }).activeHidden, true);
  assert.equal(presentAiForm({ ...form, selectedModelId: "gpt-6.1-terra" }).disconnectHidden, false);
  assert.equal(
    presentAiForm({ ...form, selectedProviderId: "openai", selectedModelId: "gpt-6.1-terra" }).connectLabel,
    "Connect OpenRouter",
  );
  assert.equal(
    aiSubmitAction({ token: "", connectionId: "c", activeProvider: "openrouter", selectedProvider: "openrouter" }),
    "model",
  );
  assert.equal(reviewGate({ busy: true }), "busy");
  assert.equal(reviewGate({ aborted: true, revision: "c", expectedRevision: "c" }), "disconnected");
  assert.equal(reviewGate({ revision: "c", expectedRevision: "d" }), "disconnected");
  assert.equal(REVIEW_COPY.unavailable, "Encrypted storage is not available right now. Try again in a moment.");
  assert.equal(REVIEW_COPY.canceled, "The AI check was canceled.");
  assert.equal(reviewGate({ revision: "c", expectedRevision: "c" }), "open");
  assert.match(REVIEW_COPY.disconnected, /fresh preview/u);
});

test("a brief key-store error keeps the trusted list the page already has", () => {
  const good = { mode: "automatic", sensitivity: "standard", allowlist: ["a.example"] };
  const unavailable = { mode: "manual", sensitivity: "high", allowlist: [], trustedUnavailable: true };
  assert.deepEqual(settleSettings(good, unavailable), {
    mode: "manual",
    sensitivity: "high",
    allowlist: ["a.example"],
  });
  assert.equal(settleSettings(null, unavailable), unavailable);
  assert.equal(settleSettings(unavailable, unavailable), unavailable);
  assert.equal(settleSettings(good, { ...good, mode: "manual" }).mode, "manual");
  const next = { ...good, allowlist: ["b.example"] };
  assert.equal(settleSettings(good, next), next);
});

test("an import-tab error is shown when no header check runs and is not applied while one runs", () => {
  const begin = { type: "header-begin", id: "fetch-1" };
  const importError = {
    kind: "error",
    text: "Couldn’t open the import tab. Try Import Gmail headers in the extension popup.",
  };
  const success = { kind: "success", text: "Headers retrieved." };
  const failure = { kind: "error", text: "Gmail took too long." };
  const run = (...events) =>
    events.reduce((check, event) => {
      const next = reduceCheck(check, event);
      assert.equal(next.headerRequest !== null, headerPhase(next) === "loading", event.type);
      return next;
    }, createCheck());
  const error = { type: "header-error", status: importError };
  // No check running: shown at once, also after a check that failed or succeeded.
  assert.equal(run(error).headerStatus, importError);
  assert.equal(run(begin, { type: "header-result", id: "fetch-1", status: failure }, error).headerStatus, importError);
  // A running check keeps its loading status and request; the error is not applied.
  const during = run(begin);
  assert.equal(reduceCheck(during, error), during);
  // A successful check then shows its success (the import is no longer needed); a failed one shows its own error.
  assert.equal(run(begin, error, { type: "header-result", id: "fetch-1", status: success }).headerStatus, success);
  assert.equal(run(begin, error, { type: "header-result", id: "fetch-1", status: failure }).headerStatus, failure);
  // A check that ends without a status (superseded, thrown, released) leaves no error behind.
  assert.equal(run(begin, error, { type: "header-result", id: "fetch-1", status: null }).headerStatus, null);
  assert.equal(run(begin, error, { type: "header-end", id: "fetch-1" }).headerStatus, null);
  assert.equal(run({ ...begin, automatic: true }, error, { type: "release-auto" }).headerStatus, null);
  assert.equal(run(begin, error, { type: "import-headers", headers: { binding: "strong" } }).headerStatus, null);
  assert.equal(run(begin, error, { type: "clear" }).headerStatus, null);
});

test("the Disconnect success text names the connected provider, the leftover's provider, or no provider", async () => {
  const settingsView = await import("../src/session/settings.js");
  const { getProvider } = await import("../src/ai/providers.js");
  const disconnectedText = (state) => settingsView.disconnectedText(state, getProvider);
  assert.equal(
    disconnectedText({ connectionId: "r1", provider: "openrouter" }),
    "OpenRouter disconnected and key forgotten.",
  );
  // A leftover: its own provider when known, never the default one by accident.
  assert.equal(
    disconnectedText({ connectionId: null, provider: "openrouter", leftover: true, leftoverProvider: "openai" }),
    "OpenAI disconnected and key forgotten.",
  );
  assert.equal(
    disconnectedText({ connectionId: null, provider: "openrouter", leftover: true }),
    "Disconnected and token forgotten.",
  );
});

// Between the permission grant in connectAi and the stored entry, the AI state can read as a leftover. The page is
// saving then, and Disconnect sits inside the form's fieldset, which saving disables: it cannot be clicked.
test("a leftover Disconnect cannot be used while the form saves a connection", async () => {
  const { readFile } = await import("node:fs/promises");
  const provider = { credential: "OpenRouter API key", keyPage: "", route: "", privacy: "", name: "OpenRouter" };
  const base = {
    provider,
    connected: false,
    active: null,
    selectedProviderId: "openrouter",
    selectedModelId: "gpt-6-luna",
    token: "sk-or-fixture-123456",
    available: true,
    leftover: true,
  };
  assert.equal(presentAiForm({ ...base, saving: true }).fieldsDisabled, true);
  assert.equal(presentAiForm({ ...base, saving: false }).fieldsDisabled, false);
  const html = await readFile(new URL("../extension/options.html", import.meta.url), "utf8");
  const start = html.indexOf('<fieldset id="ai-fields"');
  const end = html.indexOf("</fieldset>", start);
  for (const id of ["ai-disconnect", "confirm-disconnect"]) {
    const at = html.indexOf(`id="${id}"`);
    assert.ok(start !== -1 && at > start && at < end, `#${id} is inside #ai-fields`);
  }
});

const addressForm = {
  provider: { name: "Local model", credential: "key", route: "", privacy: "" },
  connected: false,
  active: null,
  selectedProviderId: "local",
  selectedModelId: "qwen3:0.6b",
  token: "",
  available: true,
  saving: false,
  isAddressRoute: true,
  address: "http://127.0.0.1:11434",
  serverCheck: "none",
  models: [],
};

test("presentAiForm: the Local model route needs no key and shows its address, privacy line and quality note", () => {
  const view = presentAiForm(addressForm);
  assert.equal(view.showAddress, true);
  assert.equal(view.keyLabel, "Key (optional)");
  assert.equal(view.tokenRequired, false);
  assert.equal(view.showKeyLink, false);
  assert.equal(view.privacy, "Sent only to an app on this computer.");
  assert.equal(view.qualityNote, ROUTE_COPY.qualityNote);
  assert.deepEqual(view.warnings, []);
  assert.equal(view.showOllamaSetup, true);
  assert.equal(view.isOllamaSetupOpen, false);
  assert.equal(view.connectLabel, "Connect Local model");
  assert.equal(view.route, "An app on this computer at http://127.0.0.1:11434/v1 (qwen3:0.6b)");
});

test("presentAiForm: Own server over https names the host and shows no Ollama steps", () => {
  const view = presentAiForm({
    ...addressForm,
    provider: { name: "Own server", credential: "key" },
    selectedProviderId: "own",
    address: "https://gpu.example.com:8443",
    token: "sk-key",
  });
  assert.equal(view.privacy, "The email is sent over https to gpu.example.com:8443.");
  assert.equal(view.showOllamaSetup, false);
  assert.equal(view.keyProblem, "");
  assert.deepEqual(view.warnings, []);
});

test("presentAiForm: plain http lists the warning and refuses a typed key", () => {
  const own = { ...addressForm, provider: { name: "Own server", credential: "key" }, selectedProviderId: "own" };
  const plain = presentAiForm({ ...own, address: "http://192.168.1.20:8080" });
  assert.deepEqual(plain.warnings, [ROUTE_COPY.plainHttpWarning]);
  assert.equal(plain.keyProblem, "");
  const withKey = presentAiForm({ ...own, address: "http://192.168.1.20:8080", token: "abc" });
  assert.equal(withKey.keyProblem, ADDRESS_COPY.keyOverHttp);
  assert.equal(withKey.connectDisabled, true);
  assert.equal(presentAiForm({ ...own, address: "http://gpu.local" }).addressProblem, ADDRESS_COPY.plainHttpName);
});

test("presentAiForm: a key with a space or control character is refused", () => {
  assert.match(presentAiForm({ ...addressForm, token: "has space" }).keyProblem, /valid key/u);
  assert.equal(presentAiForm({ ...addressForm, token: "good-key-1" }).keyProblem, "");
});

test("presentAiForm: a cloud model on an address route adds the ollama.com note", () => {
  const view = presentAiForm({ ...addressForm, selectedModelId: "gpt-oss:120b-cloud" });
  assert.deepEqual(view.warnings, [ROUTE_COPY.cloudModelNote]);
});

test("presentAiForm: a refused server opens the Ollama steps, an empty list shows the model name field", () => {
  const refused = presentAiForm({ ...addressForm, serverCheck: "refused" });
  assert.equal(refused.isOllamaSetupOpen, true);
  assert.equal(refused.serverMessage, SERVER_CHECK_COPY.refused);
  assert.equal(refused.showModelName, true);
  const listed = presentAiForm({ ...addressForm, serverCheck: "connected", models: ["qwen3:0.6b", "llama3.2:1b"] });
  assert.equal(listed.showModelName, false);
  assert.equal(listed.serverMessage, "Connected. 2 models found.");
  assert.equal(listed.checkLabel, "Check again");
  assert.deepEqual(listed.models, ["qwen3:0.6b", "llama3.2:1b"]);
  assert.equal(presentAiForm({ ...addressForm, serverCheck: "no-models" }).showModelName, true);
  assert.equal(presentAiForm(addressForm).checkLabel, "Find models");
});

test("presentAiForm: an unusable answer says so and shows the model name field", () => {
  const view = presentAiForm({ ...addressForm, serverCheck: "unknown" });
  assert.equal(
    view.serverMessage,
    "The server gave an answer the extension could not use. Check the address, then select Check again.",
  );
  assert.equal(view.serverMessage, SERVER_CHECK_COPY.unknown);
  assert.equal(view.showModelName, true);
});

test("presentAiForm: an unreachable server names the checked address", () => {
  const view = presentAiForm({ ...addressForm, serverCheck: "unreachable" });
  assert.equal(view.serverMessage, SERVER_CHECK_COPY.unreachable("http://127.0.0.1:11434/v1"));
});

test("presentAiForm: a saved address route keeps the model update path until the address changes", () => {
  const connected = {
    ...addressForm,
    connected: true,
    active: { provider: "local", model: "qwen3:0.6b", address: "http://127.0.0.1:11434/v1", label: "Local model" },
  };
  assert.equal(presentAiForm(connected).connectDisabled, true);
  assert.equal(presentAiForm({ ...connected, address: "http://localhost:1234" }).connectDisabled, false);
  assert.equal(presentAiForm({ ...connected, address: "http://localhost:1234" }).connectLabel, "Connect Local model");
  assert.equal(presentAiForm({ ...connected, selectedModelId: "llama3.2:1b" }).connectLabel, "Save model");
});

test("aiSubmitAction: an address route keeps the saved key only for the same address", () => {
  const same = {
    token: "",
    connectionId: "c",
    activeProvider: "local",
    selectedProvider: "local",
    activeAddress: "http://127.0.0.1:11434/v1",
    selectedAddress: "http://127.0.0.1:11434/v1",
  };
  assert.equal(aiSubmitAction(same), "model");
  assert.equal(aiSubmitAction({ ...same, selectedAddress: "http://127.0.0.1:1234/v1" }), "connect");
});

test("ollamaSetupSteps uses this extension's own origin and never the wildcard", () => {
  const steps = ollamaSetupSteps("chrome-extension://abc");
  assert.equal(steps.mac.split("\n")[0], 'launchctl setenv OLLAMA_ORIGINS "chrome-extension://abc"');
  assert.ok(steps.mac.split("\n").includes("Repeat this after you restart your Mac."));
  assert.deepEqual(steps.windows.split("\n"), [
    'setx OLLAMA_ORIGINS "chrome-extension://abc"',
    "Then quit Ollama from the taskbar and start it again from the Start menu.",
  ]);
  // systemd reads Environment= only under a [Service] heading (Ollama's Linux docs), so the two lines are pasted
  // together into the editor that systemctl edit opens.
  assert.deepEqual(steps.linux, [
    "sudo systemctl edit ollama.service",
    '[Service]\nEnvironment="OLLAMA_ORIGINS=chrome-extension://abc"',
    "sudo systemctl daemon-reload && sudo systemctl restart ollama",
  ]);
  assert.equal(JSON.stringify(steps).includes("chrome-extension://*"), false);
});

test("one-click consent for a Local model connection names the origin and is active for that connection", () => {
  const state = { provider: "local", address: "http://127.0.0.1:11434/v1", transport: "this-computer" };
  const record = oneClickRecord(state);
  assert.deepEqual(record, { provider: "local", origin: "http://127.0.0.1:11434" });
  assert.equal(oneClickActive(record, { provider: "local", origin: "http://127.0.0.1:11434" }), true);
  assert.equal(oneClickActive(record, { provider: "local", origin: "http://127.0.0.1:1234" }), false);
  assert.deepEqual(oneClickRecord({ provider: "openrouter" }), { provider: "openrouter" });
});
