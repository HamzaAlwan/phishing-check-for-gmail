import assert from "node:assert/strict";
import test from "node:test";
import {
  aiStateFrom,
  connectionFrom,
  checkConnectRequest,
  connectionPermission,
  forgetPermissions,
  gmailAiState,
  heldAddressOrigins,
  keepsKey,
  leftoverProviderOf,
  readKey,
  stalePermissions,
} from "../src/ai/connection.js";
import { DEFAULT_MODEL, DEFAULT_PROVIDER, providers, savedModel } from "../src/ai/providers.js";

const sealed = { v: 1, iv: Array(12).fill(0), ciphertext: Array(16).fill(0) };
const legacy = { id: "abc", sealed };
const current = { id: "abc", revision: "r2", provider: "openrouter", model: "claude-sonnet-5.5", sealed };

test("a legacy entry keeps its purpose, revision and default provider", () => {
  const connection = connectionFrom(null, legacy);
  assert.equal(connection.purpose, "token:abc");
  assert.equal(connection.revision, "abc");
  assert.equal(connection.provider, "openrouter");
  assert.equal(connection.provider, DEFAULT_PROVIDER);
  assert.equal(connection.model, "gpt-6-luna");
  assert.equal(connection.entry, legacy);
});

test("a current entry names its provider in the purpose and keeps its revision", () => {
  const connection = connectionFrom(current, null);
  assert.equal(connection.purpose, "token:openrouter:abc");
  assert.equal(connection.revision, "r2");
  assert.equal(connection.provider, "openrouter");
  assert.equal(connection.model, "claude-sonnet-5.5");
  assert.equal(
    connectionFrom({ ...current, provider: "openai", model: "gpt-6.1-terra" }, null).purpose,
    "token:openai:abc",
  );
});

test("an entry that cannot be used gives no connection", () => {
  assert.equal(connectionFrom(null, null), null);
  assert.equal(connectionFrom({ ...current, token: "secret-token-value" }, null), null);
  assert.equal(connectionFrom({ ...current, sealed: undefined }, null), null);
  assert.equal(connectionFrom({ ...current, sealed: { v: 1, iv: [], ciphertext: [] } }, null), null);
  assert.equal(connectionFrom({ ...current, id: 7 }, null), null);
  assert.equal(connectionFrom({ ...current, provider: "nowhere" }, null), null);
});

test("the session entry wins over the remembered one", () => {
  const remembered = { ...current, id: "def", revision: "r9", provider: "openai", model: "gpt-6.1-terra" };
  const both = connectionFrom(current, remembered);
  assert.equal(both.revision, "r2");
  assert.equal(both.remembered, false);
  const rememberedOnly = connectionFrom(null, remembered);
  assert.equal(rememberedOnly.revision, "r9");
  assert.equal(rememberedOnly.remembered, true);
  assert.equal(connectionFrom(current, null).remembered, false);
});

test("a model the route no longer offers falls back without losing the connection", () => {
  const dropped = connectionFrom({ ...current, provider: "openai", model: "claude-sonnet-5.5" }, null);
  assert.notEqual(dropped, null);
  assert.equal(dropped.model, savedModel("openai", "claude-sonnet-5.5"));
  assert.equal(dropped.model, "gpt-6-luna");
  assert.equal(connectionFrom({ ...current, model: "retired-model" }, null).model, "gpt-6-luna");
});

const notConnected = {
  connectionId: null,
  provider: DEFAULT_PROVIDER,
  model: DEFAULT_MODEL,
  remembered: false,
  verified: false,
  includeEmailByDefault: true,
  oneClick: false,
};

test("aiStateFrom counts a connection only while its host permission is granted", () => {
  const connection = connectionFrom(null, current);
  assert.deepEqual(
    aiStateFrom({ connection, hasPermission: false, verifiedRevision: "r2", oneClick: null, emailByDefault: true }),
    notConnected,
  );
  assert.deepEqual(
    aiStateFrom({ connection: null, hasPermission: false, verifiedRevision: undefined, emailByDefault: true }),
    notConnected,
  );
  assert.deepEqual(
    aiStateFrom({
      connection,
      hasPermission: true,
      verifiedRevision: "r2",
      oneClick: { provider: "openrouter" },
      emailByDefault: true,
    }),
    {
      connectionId: "r2",
      provider: "openrouter",
      model: "claude-sonnet-5.5",
      remembered: true,
      verified: true,
      includeEmailByDefault: true,
      oneClick: true,
      transport: "https",
    },
  );
});

test("aiStateFrom marks verified, one-click and email by default only on their exact match", () => {
  const connection = connectionFrom(current, null);
  const state = (values) =>
    aiStateFrom({
      connection,
      hasPermission: true,
      verifiedRevision: "r2",
      oneClick: null,
      emailByDefault: true,
      ...values,
    });
  assert.equal(state({}).verified, true);
  assert.equal(state({ verifiedRevision: "abc" }).verified, false);
  assert.equal(state({ verifiedRevision: undefined }).verified, false);
  assert.equal(state({ oneClick: { provider: "openrouter" } }).oneClick, true);
  assert.equal(state({ oneClick: { provider: "apify" } }).oneClick, false);
  assert.equal(state({ oneClick: null }).oneClick, false);
  assert.equal(state({ emailByDefault: false }).includeEmailByDefault, false);
  assert.equal(state({ emailByDefault: undefined }).includeEmailByDefault, true);
  assert.equal(state({ emailByDefault: "no" }).includeEmailByDefault, true);
});

test("aiStateFrom marks a leftover entry or permission that no usable connection explains", () => {
  const connection = connectionFrom(null, current);
  const state = (values) =>
    aiStateFrom({ connection, hasPermission: false, verifiedRevision: undefined, emailByDefault: true, ...values });
  // An entry whose permission is gone, an entry storage could not hand over, a permission with no entry.
  assert.deepEqual(state({ storedEntry: true }), { ...notConnected, leftover: true });
  assert.deepEqual(state({ connection: null, storedEntry: true }), { ...notConnected, leftover: true });
  assert.deepEqual(state({ connection: null, providerPermission: true }), { ...notConnected, leftover: true });
  // Nothing left over, or a usable connection: no field.
  assert.deepEqual(state({ connection: null, storedEntry: false, providerPermission: false }), notConnected);
  assert.equal("leftover" in state({ hasPermission: true, storedEntry: true, providerPermission: true }), false);
});

test("forgetting also removes everything held when one of two entries gives no permission", () => {
  const cloud = [{ origins: ["https://openrouter.ai/*"] }];
  const held = ["http://127.0.0.1/*"];
  const everything = [...cloud, { origins: ["http://127.0.0.1/*"] }];
  assert.deepEqual(forgetPermissions({ session: current, remembered: current, unreadable: false, cloud, held }), cloud);
  assert.deepEqual(
    forgetPermissions({ session: current, remembered: { ...current, token: "x" }, cloud, held }),
    everything,
  );
  assert.deepEqual(forgetPermissions({ session: undefined, remembered: legacy, cloud, held }), cloud);
});

test("a leftover carries its provider when the stored entries and held permissions name exactly one", () => {
  // From an entry (a legacy entry is the default provider's), from a held permission, or both agreeing.
  assert.equal(leftoverProviderOf({ entries: [current], held: [] }), "openrouter");
  assert.equal(leftoverProviderOf({ entries: [undefined, legacy], held: [] }), "openrouter");
  assert.equal(leftoverProviderOf({ entries: [], held: ["openai"] }), "openai");
  assert.equal(leftoverProviderOf({ entries: [current], held: ["openrouter"] }), "openrouter");
  // Two providers, an entry that could not be read, an entry naming no known provider, or nothing: not derivable.
  assert.equal(leftoverProviderOf({ entries: [current], held: ["openai"] }), null);
  assert.equal(leftoverProviderOf({ entries: [], held: ["openrouter", "openai"] }), null);
  assert.equal(leftoverProviderOf({ entries: [current], held: [], unreadable: true }), null);
  assert.equal(leftoverProviderOf({ entries: [{ ...current, provider: "elsewhere" }], held: [] }), null);
  assert.equal(leftoverProviderOf({ entries: ["text"], held: [] }), null);
  assert.equal(leftoverProviderOf({ entries: [], held: [] }), null);

  const state = (values) =>
    aiStateFrom({
      connection: null,
      hasPermission: false,
      verifiedRevision: undefined,
      emailByDefault: true,
      ...values,
    });
  assert.deepEqual(state({ storedEntry: true, leftoverProvider: "openrouter" }), {
    ...notConnected,
    leftover: true,
    leftoverProvider: "openrouter",
  });
  assert.deepEqual(state({ providerPermission: true, leftoverProvider: null }), { ...notConnected, leftover: true });
  // Only with a leftover, and only a known provider.
  assert.deepEqual(state({ leftoverProvider: "openrouter" }), notConnected);
  assert.deepEqual(state({ storedEntry: true, leftoverProvider: "elsewhere" }), { ...notConnected, leftover: true });
  const connected = aiStateFrom({
    connection: connectionFrom(current, null),
    hasPermission: true,
    emailByDefault: true,
    storedEntry: true,
    leftoverProvider: "openai",
  });
  assert.equal("leftoverProvider" in connected, false);
});

test("a stored connection of the removed Apify route counts as not connected and never as one-click", () => {
  const stored = { ...current, provider: "apify", model: "gpt-6-luna" };
  assert.equal(connectionFrom(stored, null), null);
  assert.equal(connectionFrom(null, stored), null);
  assert.equal(connectionFrom(stored, current), null, "the session entry wins, and it is unusable");
  const state = aiStateFrom({
    connection: connectionFrom(null, stored),
    hasPermission: true,
    verifiedRevision: "r2",
    oneClick: { provider: "apify" },
    emailByDefault: true,
    storedEntry: true,
    leftoverProvider: leftoverProviderOf({ entries: [stored], held: [] }),
  });
  assert.deepEqual(state, { ...notConnected, leftover: true });
  assert.equal(state.provider, "openrouter");
  assert.equal(state.oneClick, false);
});

const localEntry = {
  id: "l1",
  revision: "l1",
  provider: "local",
  model: "llama3",
  address: "http://127.0.0.1:11434/v1",
};
const ownEntry = { id: "o1", revision: "o2", provider: "own", model: "m", address: "https://a.example/v1", sealed };

test("a keyless local entry is a connection without a key", () => {
  const connection = connectionFrom(null, localEntry);
  assert.equal(connection.hasKey, false);
  assert.equal(connection.provider, "local");
  assert.equal(connection.model, "llama3");
  assert.equal(connection.address, "http://127.0.0.1:11434/v1");
  assert.equal(connection.origin, "http://127.0.0.1:11434");
  assert.equal(connection.transport, "this-computer");
  assert.equal(connection.purpose, "token:local:http://127.0.0.1:11434:l1");
  assert.equal(connection.revision, "l1");
  assert.equal(connection.remembered, true);
});

test("an own-server entry with a key reports the key and its https transport", () => {
  const connection = connectionFrom(ownEntry, null);
  assert.equal(connection.hasKey, true);
  assert.equal(connection.transport, "https");
  assert.equal(connection.origin, "https://a.example");
  assert.equal(connection.revision, "o2");
});

test("an address entry that fails the address rules or has a bad model or a bad key record is not a connection", () => {
  assert.equal(connectionFrom({ ...localEntry, provider: "own", address: "http://8.8.8.8/v1" }, null), null);
  assert.equal(
    connectionFrom({ ...localEntry, address: "https://example.com/v1" }, null),
    null,
    "local is this computer only",
  );
  assert.equal(connectionFrom({ ...localEntry, address: undefined }, null), null);
  assert.equal(connectionFrom({ ...ownEntry, model: "" }, null), null, "no cloud fallback for an address route");
  assert.equal(connectionFrom({ ...ownEntry, model: undefined }, null), null);
  assert.equal(connectionFrom({ ...ownEntry, sealed: { v: 1 } }, null), null);
  assert.equal(connectionFrom({ ...ownEntry, token: "plain" }, null), null);
});

test("a cloud connection reports its fixed origin, https and a key", () => {
  const connection = connectionFrom(current, null);
  assert.equal(connection.hasKey, true);
  assert.equal(connection.transport, "https");
  assert.equal(connection.origin, "https://openrouter.ai");
  assert.equal(connection.address, providers.openrouter.endpoint);
});

test("the permission of a connection is its provider host or its server origin", () => {
  assert.deepEqual(connectionPermission(connectionFrom(current, null)), { origins: ["https://openrouter.ai/*"] });
  assert.deepEqual(connectionPermission(connectionFrom(null, localEntry)), { origins: ["http://127.0.0.1/*"] });
  assert.deepEqual(connectionPermission(connectionFrom(ownEntry, null)), { origins: ["https://a.example/*"] });
});

test("an empty key field keeps the saved key only for the same provider and origin", () => {
  const previous = connectionFrom(ownEntry, null);
  const same = { provider: "own", origin: "https://a.example", token: "" };
  assert.equal(keepsKey(previous, same), true);
  assert.equal(keepsKey(previous, { ...same, origin: "https://b.example" }), false);
  assert.equal(keepsKey(previous, { ...same, provider: "local" }), false);
  assert.equal(keepsKey(previous, { ...same, token: "new-key" }), false, "a typed key replaces it");
  assert.equal(
    keepsKey(connectionFrom(null, localEntry), { provider: "local", origin: "http://127.0.0.1:11434", token: "" }),
    false,
    "nothing saved to keep",
  );
  assert.equal(keepsKey(null, same), false);
});

test("the state names the transport and, for an address route, the address", () => {
  const state = aiStateFrom({ connection: connectionFrom(ownEntry, null), hasPermission: true, emailByDefault: true });
  assert.equal(state.transport, "https");
  assert.equal(state.address, "https://a.example/v1");
  const cloud = aiStateFrom({ connection: connectionFrom(current, null), hasPermission: true, emailByDefault: true });
  assert.equal(cloud.transport, "https");
  assert.equal("address" in cloud, false);
});

test("one-click in the state follows the origin of an address connection", () => {
  const connection = connectionFrom(ownEntry, null);
  const stateFor = (oneClick) => aiStateFrom({ connection, hasPermission: true, oneClick, emailByDefault: true });
  assert.equal(stateFor({ provider: "own", origin: "https://a.example" }).oneClick, true);
  assert.equal(stateFor({ provider: "own", origin: "https://b.example" }).oneClick, false);
  assert.equal(stateFor({ provider: "own" }).oneClick, false);
});

test("a held permission outside the cloud hosts names no provider", () => {
  assert.equal(leftoverProviderOf({ entries: [], held: ["openai"], hasOtherPermission: true }), null);
  assert.equal(leftoverProviderOf({ entries: [], held: ["openai"] }), "openai");
  assert.equal(leftoverProviderOf({ entries: [ownEntry] }), "own");
});

test("held address origins are the granted origins that are neither cloud nor required", () => {
  const granted = ["https://openrouter.ai/*", "https://mail.google.com/*", "http://127.0.0.1/*", "https://a.example/*"];
  const cloud = ["https://openrouter.ai/*", "https://api.openai.com/*", "https://api.anthropic.com/*"];
  assert.deepEqual(heldAddressOrigins(granted, { cloud, required: ["https://mail.google.com/*"] }), [
    "http://127.0.0.1/*",
    "https://a.example/*",
  ]);
  assert.deepEqual(heldAddressOrigins(undefined, { cloud, required: [] }), []);
});

test("forgetting removes each entry's permission, and everything held when no entry gives one", () => {
  const cloud = [{ origins: ["https://openrouter.ai/*"] }, { origins: ["https://api.openai.com/*"] }];
  const held = ["http://127.0.0.1/*"];
  assert.deepEqual(forgetPermissions({ session: null, remembered: localEntry, unreadable: false, cloud, held }), [
    { origins: ["http://127.0.0.1/*"] },
  ]);
  assert.deepEqual(forgetPermissions({ session: ownEntry, remembered: localEntry, unreadable: false, cloud, held }), [
    { origins: ["https://a.example/*"] },
    { origins: ["http://127.0.0.1/*"] },
  ]);
  const everything = [...cloud, { origins: ["http://127.0.0.1/*"] }];
  assert.deepEqual(forgetPermissions({ session: null, remembered: null, unreadable: false, cloud, held }), everything);
  assert.deepEqual(
    forgetPermissions({
      session: null,
      remembered: { ...ownEntry, address: "http://8.8.8.8" },
      unreadable: false,
      cloud,
      held,
    }),
    everything,
  );
  assert.deepEqual(forgetPermissions({ session: null, remembered: null, unreadable: true, cloud, held }), everything);
});

test("a connect request is checked again in the worker", () => {
  const own = { providerId: "own", modelId: "m", token: "", address: "https://a.example" };
  assert.deepEqual(checkConnectRequest(own), {
    permission: { origins: ["https://a.example/*"] },
    origin: "https://a.example",
    address: "https://a.example/v1",
  });
  assert.equal(checkConnectRequest({ ...own, token: "k".repeat(20) }).origin, "https://a.example");
  assert.equal(checkConnectRequest({ ...own, token: "has space" }), null);
  assert.equal(checkConnectRequest({ ...own, address: "http://192.168.1.5" }).origin, "http://192.168.1.5");
  assert.equal(
    checkConnectRequest({ ...own, address: "http://192.168.1.5", token: "k".repeat(20) }),
    null,
    "key over plain http",
  );
  assert.equal(checkConnectRequest({ ...own, address: "http://8.8.8.8" }), null);
  assert.equal(checkConnectRequest({ ...own, providerId: "local", address: "https://a.example" }), null);
  assert.equal(checkConnectRequest({ ...own, modelId: "" }), null);
  const cloud = { providerId: "openrouter", modelId: "gpt-6-luna", token: "k".repeat(20) };
  assert.deepEqual(checkConnectRequest(cloud), {
    permission: { origins: ["https://openrouter.ai/*"] },
    origin: "https://openrouter.ai",
  });
  assert.equal(checkConnectRequest({ ...cloud, token: "" }), null, "a cloud key is required");
});

test("the state Gmail receives holds the route, model and transport and never an address or a leftover", () => {
  const state = aiStateFrom({ connection: connectionFrom(ownEntry, null), hasPermission: true, emailByDefault: true });
  const forGmail = gmailAiState({ ...state, leftover: true, leftoverProvider: "own" });
  assert.deepEqual(Object.keys(forGmail).sort(), [
    "connectionId",
    "includeEmailByDefault",
    "model",
    "oneClick",
    "provider",
    "transport",
  ]);
  assert.equal(forGmail.transport, "https");
  assert.equal(forGmail.provider, "own");
  assert.equal(forGmail.model, "m");
  assert.ok(!JSON.stringify(forGmail).includes("a.example"));
});

test("a rewritten address cannot unseal the key saved for another origin", () => {
  const purposeFor = (entry) => connectionFrom(entry, null).purpose;
  assert.equal(purposeFor(ownEntry), "token:own:https://a.example:o1");
  assert.notEqual(purposeFor({ ...ownEntry, address: "https://b.example/v1" }), purposeFor(ownEntry));
  assert.equal(
    purposeFor({ ...ownEntry, address: "https://a.example/other/v1" }),
    purposeFor(ownEntry),
    "the path may change",
  );
  assert.equal(purposeFor(current), "token:openrouter:abc", "a cloud purpose is unchanged");
});

test("a new connection releases the previous site and every other held address origin, never its own", () => {
  const kept = { origins: ["https://b.example/*"] };
  const held = ["https://a.example/*", "https://b.example/*", "http://127.0.0.1/*"];
  const previous = connectionFrom(ownEntry, null);
  assert.deepEqual(stalePermissions({ previous, held, kept }), [
    { origins: ["https://a.example/*"] },
    { origins: ["http://127.0.0.1/*"] },
  ]);
  assert.deepEqual(stalePermissions({ previous: null, held: ["https://a.example/*"], kept }), [
    { origins: ["https://a.example/*"] },
  ]);
  assert.deepEqual(stalePermissions({ previous, held: [], kept: { origins: ["https://a.example/*"] } }), []);
  assert.deepEqual(stalePermissions({ previous: connectionFrom(current, null), held: [], kept }), [
    { origins: ["https://openrouter.ai/*"] },
  ]);
});

test("a keyless connection never reads the vault, and a keyed one reads its own record", async () => {
  const calls = [];
  const unseal = async (record, purpose) => {
    calls.push([record, purpose]);
    return "the-key";
  };
  assert.equal(await readKey(connectionFrom(null, localEntry), unseal), "");
  assert.deepEqual(calls, []);
  assert.equal(await readKey(connectionFrom(ownEntry, null), unseal), "the-key");
  assert.deepEqual(calls, [[sealed, "token:own:https://a.example:o1"]]);
});

test("an address route's state tells the extension's pages whether a key is stored, and Gmail never learns it", () => {
  const withKey = aiStateFrom({
    connection: connectionFrom(ownEntry, null),
    hasPermission: true,
    emailByDefault: true,
  });
  assert.equal(withKey.hasKey, true);
  const keyless = aiStateFrom({
    connection: connectionFrom({ ...ownEntry, sealed: undefined }, null),
    hasPermission: true,
    emailByDefault: true,
  });
  assert.equal(keyless.hasKey, false);
  assert.equal("hasKey" in gmailAiState(withKey), false);
  const cloud = aiStateFrom({ connection: connectionFrom(current, null), hasPermission: true, emailByDefault: true });
  assert.equal("hasKey" in cloud, false);
});
