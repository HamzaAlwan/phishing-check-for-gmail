import assert from "node:assert/strict";
import test from "node:test";

import {
  ADDRESS_COPY,
  canSendKey,
  checkAddress,
  isCloudModel,
  isPrivateNetworkIp,
  isThisComputer,
  isValidModelName,
  isValidServerKey,
  permissionFor,
} from "../src/ai/address.js";

const pick = (result) => ({ ok: result.ok, base: result.base, transport: result.transport });

test("Local model accepts only this computer", () => {
  for (const [text, base, transport] of [
    ["http://127.0.0.1:11434", "http://127.0.0.1:11434/v1", "this-computer"],
    ["  HTTP://LOCALHOST:1234/  ", "http://localhost:1234/v1", "this-computer"],
    ["http://localhost.:1234", "http://localhost:1234/v1", "this-computer"],
    ["http://foo.localhost.:8080", "http://foo.localhost:8080/v1", "this-computer"],
    ["http://0x7f.1:11434", "http://127.0.0.1:11434/v1", "this-computer"],
    ["http://0177.0.0.1:11434", "http://127.0.0.1:11434/v1", "this-computer"],
    ["http://app.localhost:8080/v1/", "http://app.localhost:8080/v1", "this-computer"],
    ["http://[::1]:11434", "http://[::1]:11434/v1", "this-computer"],
    ["http://2130706433:11434", "http://127.0.0.1:11434/v1", "this-computer"],
    ["http://127.1:11434", "http://127.0.0.1:11434/v1", "this-computer"],
    ["http://[::ffff:127.0.0.1]:11434", "http://[::ffff:7f00:1]:11434/v1", "this-computer"],
    ["https://localhost:8443/api/v1", "https://localhost:8443/api/v1", "this-computer"],
  ]) {
    assert.deepEqual(pick(checkAddress("local", text)), { ok: true, base, transport }, text);
  }
  for (const text of ["http://192.168.1.10:11434", "https://models.example.com", "http://gpu.local:11434"]) {
    assert.deepEqual(checkAddress("local", text), { ok: false, error: ADDRESS_COPY.notThisComputer }, text);
  }
});

test("a trailing dot is dropped from host, origin and permission", () => {
  const result = checkAddress("local", "http://localhost.:1234");
  assert.equal(result.host, "localhost:1234");
  assert.equal(result.origin, "http://localhost:1234");
  assert.deepEqual(permissionFor(result.base), { origins: ["http://localhost/*"] });
});

test("an unknown route id is refused", () => {
  for (const route of ["Local", undefined, "openrouter", "own "]) {
    assert.deepEqual(
      checkAddress(route, "https://models.example.com"),
      { ok: false, error: ADDRESS_COPY.invalid },
      String(route),
    );
  }
});

test("mapped and compatible IPv6 forms are judged by their IPv4 part", () => {
  for (const route of ["local", "own"]) {
    for (const text of ["http://[::ffff:8.8.8.8]", "http://[::127.0.0.1]", "http://0.0.0.0"]) {
      assert.equal(checkAddress(route, text).ok, false, `${route} ${text}`);
    }
  }
  assert.equal(checkAddress("own", "http://[::ffff:10.0.0.1]").transport, "plain-http");
  assert.deepEqual(checkAddress("local", "http://[::ffff:10.0.0.1]"), {
    ok: false,
    error: ADDRESS_COPY.notThisComputer,
  });
});

test("host checks are strict for input that is not canonical", () => {
  for (const hostname of [
    "10.999.1.1",
    "127.0.0.256",
    "[1:2:3:4:5:6:7:8::9]",
    "[::1zz]",
    "[1:2:3:4:5:6:7::8]",
    "[::12345]",
    "[:::1]",
  ]) {
    assert.equal(isPrivateNetworkIp(hostname), false, hostname);
    assert.equal(isThisComputer(hostname), false, hostname);
  }
  assert.equal(isThisComputer("127.255.255.255"), true);
  assert.equal(isThisComputer("[0:0:0:0:0:0:0:1]"), true);
  assert.equal(isThisComputer("foo.localhost."), true);
  assert.equal(isPrivateNetworkIp("100.127.255.255"), true);
  assert.equal(isPrivateNetworkIp("100.128.0.1"), false);
  assert.equal(isPrivateNetworkIp("172.15.0.1"), false);
});

test("checkAddress reports host with port and origin", () => {
  const result = checkAddress("local", "http://127.0.0.1:11434");
  assert.equal(result.host, "127.0.0.1:11434");
  assert.equal(result.origin, "http://127.0.0.1:11434");
  assert.equal(checkAddress("own", "https://gw.example.com/x").host, "gw.example.com");
});

test("Own server: https anywhere, plain http only to this computer or a private IP literal", () => {
  for (const [text, transport] of [
    ["https://models.example.com", "https"],
    ["http://192.168.1.10:8000", "plain-http"],
    ["http://10.0.0.5", "plain-http"],
    ["http://172.16.0.1", "plain-http"],
    ["http://172.31.255.1", "plain-http"],
    ["http://169.254.1.1", "plain-http"],
    ["http://100.64.0.1", "plain-http"],
    ["http://[fd00::1]", "plain-http"],
    ["http://[fe80::1]", "plain-http"],
    ["http://127.0.0.1:4000", "this-computer"],
  ]) {
    const result = checkAddress("own", text);
    assert.equal(result.ok, true, text);
    assert.equal(result.transport, transport, text);
  }
  for (const text of [
    "http://gpu-box.local",
    "http://server.lan",
    "http://8.8.8.8",
    "http://172.32.0.1",
    "http://[2001:4860::1]",
  ]) {
    assert.deepEqual(checkAddress("own", text), { ok: false, error: ADDRESS_COPY.plainHttpName }, text);
  }
});

test("malformed addresses are refused", () => {
  for (const text of [
    "",
    "ftp://x",
    "localhost:11434",
    "http://user:pass@127.0.0.1",
    "http://127.0.0.1/v1?x=1",
    "http://127.0.0.1/v1#a",
    42,
  ]) {
    for (const route of ["local", "own"]) {
      assert.deepEqual(checkAddress(route, text), { ok: false, error: ADDRESS_COPY.invalid }, `${route} ${text}`);
    }
  }
});

test("permissionFor drops the port and keeps IPv6 brackets", () => {
  assert.deepEqual(permissionFor("http://127.0.0.1:11434/v1"), { origins: ["http://127.0.0.1/*"] });
  assert.deepEqual(permissionFor("http://[::1]:11434/v1"), { origins: ["http://[::1]/*"] });
  assert.deepEqual(permissionFor("https://gw.example.com/openai/v1"), { origins: ["https://gw.example.com/*"] });
});

test("keys, model names and cloud model names", () => {
  assert.equal(canSendKey("https"), true);
  assert.equal(canSendKey("this-computer"), true);
  assert.equal(canSendKey("plain-http"), false);

  for (const name of ["qwen3:0.6b", "hf.co/org/model:Q4_K_M", "llama@v2"])
    assert.equal(isValidModelName(name), true, name);
  for (const name of ["", "a".repeat(201), "x\ny", "a\u202Eb", "a\u200Bb", "a\u2028b", "a\u2029b", 7])
    assert.equal(isValidModelName(name), false, String(name));

  for (const key of ["sk-local-1", "a".repeat(512)]) assert.equal(isValidServerKey(key), true, key);
  for (const key of ["", "has space", "a".repeat(513), "é", 7]) assert.equal(isValidServerKey(key), false, String(key));

  for (const name of ["gpt-oss:120b-cloud", "gemma4:cloud", "GEMMA4:CLOUD"])
    assert.equal(isCloudModel(name), true, name);
  for (const name of ["cloudy:7b", "qwen3:0.6b"]) assert.equal(isCloudModel(name), false, name);
});
