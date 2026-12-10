import assert from "node:assert/strict";
import test from "node:test";
import { openExtensionPage, thread, withFixture } from "./harness.js";
import { openAddressSettings } from "./ai-helpers.js";
import { startLocalServer } from "./local-server.js";
import { ADDRESS_COPY } from "../../src/ai/address.js";
import { SERVER_CHECK_COPY } from "../../src/ai/credential-check.js";

// Settings for the Local model and Own server routes (`openAddressSettings` stands in for `chrome.permissions`). The server
// itself is real, on the loopback address, and answers with the open CORS header a granted site would not need.
const CORS_OPEN = { "access-control-allow-origin": "*" };
const MODEL_LIST = { data: [{ id: "qwen3:0.6b" }, { id: "llama3.2:1b" }] };
const TRICKY_MODEL_ID = "<img src=x onerror=window.pwned=1>&amp;";
const MAC_PLATFORM = "mac";
const LATE_REPLY_MS = 1500;
const modelsHandler = (body) => (request) =>
  request.url === "/v1/models" ? { status: 200, headers: CORS_OPEN, body } : { status: 404, headers: CORS_OPEN };

async function withServer(handler, run) {
  const server = await startLocalServer({ handler });
  try {
    await withFixture(
      async (fixture) => run({ ...fixture, server, options: await openAddressSettings(fixture) }),
      thread,
      {
        allowLocalPorts: [server.port],
      },
    );
  } finally {
    await server.close();
  }
}

async function chooseLocal(options, address) {
  await options.getByLabel("AI provider").selectOption("local");
  await options.getByLabel("Server address").fill(address);
}

const optionValues = (options) =>
  options.locator("#ai-model").evaluate((select) => [...select.options].map((option) => option.value));

test("Local model: the address is prefilled, Find models lists the models, Connect names the route", async () => {
  await withServer(modelsHandler(MODEL_LIST), async ({ options, server }) => {
    await options.getByLabel("AI provider").selectOption("local");
    assert.equal(await options.getByLabel("Server address").inputValue(), "http://127.0.0.1:11434");
    assert.equal(await options.locator("#ai-privacy").textContent(), "Sent only to an app on this computer.");
    assert.equal(await options.getByLabel("Key (optional)").isVisible(), true);
    await options.getByLabel("Server address").fill(server.base);
    await options.getByRole("button", { name: "Find models" }).click();
    await options.locator("#ai-server-status").filter({ hasText: "Connected. 2 models found." }).waitFor();
    assert.deepEqual(await optionValues(options), ["qwen3:0.6b", "llama3.2:1b"]);
    assert.equal(await options.getByRole("button", { name: "Check again" }).isVisible(), true);
    assert.equal(await options.locator("#ai-model-name-field").isVisible(), false);
    assert.deepEqual(await options.evaluate(() => globalThis.permissionRequests), [
      { origins: ["http://127.0.0.1/*"] },
    ]);
    await options.getByRole("button", { name: "Connect Local model" }).click();
    await options
      .locator("#ai-route")
      .filter({ hasText: `An app on this computer at ${server.base}/v1 (qwen3:0.6b)` })
      .waitFor();
  });
});

test("one-click consent for a Local model connection stores the origin and becomes active", async () => {
  await withServer(modelsHandler(MODEL_LIST), async ({ options, server }) => {
    await chooseLocal(options, server.base);
    await options.getByRole("button", { name: "Find models" }).click();
    await options.locator("#ai-server-status").filter({ hasText: "Connected." }).waitFor();
    await options.getByRole("button", { name: "Connect Local model" }).click();
    await options.waitForFunction(() => !document.querySelector("#ai-one-click").disabled);
    await options.getByRole("checkbox", { name: "Send to the AI in one click" }).click();
    await options.getByRole("button", { name: "Turn on one-click sending" }).click();
    await options.waitForFunction(async () => (await chrome.storage.local.get("aiOneClick")).aiOneClick);
    assert.deepEqual(await options.evaluate(() => chrome.storage.local.get("aiOneClick")), {
      aiOneClick: { provider: "local", origin: server.base },
    });
    const state = await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-state" }));
    assert.equal(state.oneClick, true);
  });
});

test("model ids from the server are shown as text, never as markup", async () => {
  await withServer(modelsHandler({ data: [{ id: TRICKY_MODEL_ID }, { id: "plain" }] }), async ({ options, server }) => {
    await chooseLocal(options, server.base);
    await options.getByRole("button", { name: "Find models" }).click();
    await options.locator("#ai-server-status").filter({ hasText: "Connected." }).waitFor();
    assert.deepEqual(await optionValues(options), [TRICKY_MODEL_ID, "plain"]);
    assert.equal(await options.locator("#ai-model option").first().textContent(), TRICKY_MODEL_ID);
    assert.equal(await options.locator("#ai-model img").count(), 0);
    await options.getByRole("button", { name: "Connect Local model" }).click();
    await options.locator("#ai-route").filter({ hasText: TRICKY_MODEL_ID }).waitFor();
    assert.equal(
      await options.locator("#ai-route").textContent(),
      `An app on this computer at ${server.base}/v1 (${TRICKY_MODEL_ID})`,
    );
    assert.equal(await options.locator("#ai-route img, #ai-active-provider img").count(), 0);
    assert.equal(await options.evaluate(() => globalThis.pwned), undefined);
  });
});

test("a server that answers 403 shows the refusal and opens the Ollama steps with this extension's origin", async () => {
  await withServer(
    () => ({ status: 403, headers: CORS_OPEN }),
    async ({ options, server }) => {
      await chooseLocal(options, server.base);
      await options.getByRole("button", { name: "Find models" }).click();
      await options.locator("#ai-server-status").filter({ hasText: SERVER_CHECK_COPY.refused }).waitFor();
      assert.equal(await options.locator("#ai-ollama-setup").evaluate((node) => node.open), true);
      await options.locator("#ai-ollama-platform").selectOption(MAC_PLATFORM);
      const origin = "chrome-extension://" + new URL(options.url()).host;
      const command = await options.locator("#ai-ollama-command").textContent();
      assert.ok(command.includes(`launchctl setenv OLLAMA_ORIGINS "${origin}"`), command);
      assert.ok(command.includes("Repeat this after you restart your Mac."), command);
      assert.equal(command.includes("chrome-extension://*"), false);
      assert.equal(await options.getByRole("button", { name: "Copy" }).isVisible(), true);
    },
  );
});

test("a server that lists no models shows the model name field", async () => {
  await withServer(modelsHandler({ data: [] }), async ({ options, server }) => {
    await chooseLocal(options, server.base);
    await options.getByRole("button", { name: "Find models" }).click();
    await options.locator("#ai-server-status").filter({ hasText: SERVER_CHECK_COPY.noModels }).waitFor();
    const field = options.getByLabel("Model name, as your server calls it");
    assert.equal(await field.isVisible(), true);
    assert.equal(await options.locator("#ai-model-picker-field").isVisible(), false);
    await field.fill("typed-model");
    await options.getByRole("button", { name: "Connect Local model" }).click();
    await options.locator("#ai-route").filter({ hasText: "(typed-model)" }).waitFor();
  });
});

test("a server whose answer cannot be used says so and shows the model name field", async () => {
  await withServer(
    () => ({ status: 500, headers: CORS_OPEN }),
    async ({ options, server }) => {
      await chooseLocal(options, server.base);
      await options.getByRole("button", { name: "Find models" }).click();
      await options.locator("#ai-server-status").filter({ hasText: SERVER_CHECK_COPY.unknown }).waitFor();
      assert.equal(await options.getByLabel("Model name, as your server calls it").isVisible(), true);
    },
  );
});

test("Own server with a plain-http name is refused and Chrome is asked for nothing", async () => {
  await withFixture(async (fixture) => {
    const options = await openAddressSettings(fixture);
    await options.getByLabel("AI provider").selectOption("own");
    await options.getByLabel("Server address").fill("http://gpu.local");
    await options.locator("#ai-address-problem").filter({ hasText: ADDRESS_COPY.plainHttpName }).waitFor();
    assert.equal(await options.getByRole("button", { name: "Find models" }).isDisabled(), true);
    await options.getByLabel("Model name, as your server calls it").fill("m");
    await options.getByRole("button", { name: "Connect Own server" }).click();
    await options.locator("#ai-settings-status").filter({ hasText: ADDRESS_COPY.plainHttpName }).waitFor();
    assert.deepEqual(await options.evaluate(() => globalThis.permissionRequests), []);
  });
});

test("Own server over private http warns and refuses a typed key", async () => {
  await withFixture(async (fixture) => {
    const options = await openAddressSettings(fixture);
    await options.getByLabel("AI provider").selectOption("own");
    await options.getByLabel("Server address").fill("http://192.168.1.20:8080");
    await options.locator("#ai-warnings").filter({ hasText: "Plain http: the email travels unencrypted" }).waitFor();
    await options.getByLabel("Key (optional)").fill("abc-123");
    await options.locator("#ai-key-problem").filter({ hasText: ADDRESS_COPY.keyOverHttp }).waitFor();
    await options.getByLabel("Model name, as your server calls it").fill("m");
    assert.equal(await options.getByRole("button", { name: "Connect Own server" }).isDisabled(), true);
  });
});

test("the picker offers the five routes in order and switching routes clears the key", async () => {
  await withFixture(async (fixture) => {
    const options = await openAddressSettings(fixture);
    assert.deepEqual(
      await options.getByLabel("AI provider").evaluate((select) => [...select.options].map((option) => option.value)),
      ["openrouter", "openai", "anthropic", "local", "own"],
    );
    await options.getByLabel("AI provider").selectOption("own");
    await options.getByLabel("Key (optional)").fill("abc-123");
    await options.getByLabel("AI provider").selectOption("local");
    assert.equal(await options.locator("#ai-token").inputValue(), "");
    assert.equal(await options.locator("#ai-address-field").isVisible(), true);
    await options.getByLabel("AI provider").selectOption("openai");
    assert.equal(await options.locator("#ai-address-field").isVisible(), false);
  });
});

test("Own server over https with a key shows Key saved after connecting", async () => {
  await withFixture(async (fixture) => {
    const options = await openAddressSettings(fixture);
    const worker = fixture.context.serviceWorkers()[0];
    await worker.evaluate((list) => {
      globalThis.fetch = async () => Response.json(list);
    }, MODEL_LIST);
    await options.getByLabel("AI provider").selectOption("own");
    await options.getByLabel("Server address").fill("https://models.example");
    await options.getByLabel("Key (optional)").fill("fixture-server-key-0123456789");
    await options.getByLabel("Model name, as your server calls it").fill("qwen3:0.6b");
    await options.getByRole("button", { name: "Connect Own server" }).click();
    await options.locator("#ai-credential-state").filter({ hasText: "Key saved for this session" }).waitFor();
    const state = await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-state" }));
    assert.equal(state.hasKey, true);
  });
});

test("switching routes clears the model list and the check result, and a late reply is ignored", async () => {
  const slowList = (request) =>
    request.url === "/v1/models"
      ? { status: 200, headers: CORS_OPEN, body: MODEL_LIST, delayMs: LATE_REPLY_MS }
      : { status: 404, headers: CORS_OPEN };
  await withServer(slowList, async ({ options, server }) => {
    await chooseLocal(options, server.base);
    await options.getByRole("button", { name: "Find models" }).click();
    await options.locator("#ai-server-status").filter({ hasText: "Asking the server" }).waitFor();
    await options.getByLabel("AI provider").selectOption("own");
    await options.getByLabel("AI provider").selectOption("local");
    await options.getByLabel("Server address").fill(server.base);
    await options.waitForTimeout(LATE_REPLY_MS + 500);
    assert.equal(await options.locator("#ai-server-status").textContent(), "");
    assert.deepEqual(await optionValues(options), []);
  });
  await withServer(modelsHandler(MODEL_LIST), async ({ options, server }) => {
    await chooseLocal(options, server.base);
    await options.getByRole("button", { name: "Find models" }).click();
    await options.locator("#ai-server-status").filter({ hasText: "Connected." }).waitFor();
    await options.getByLabel("AI provider").selectOption("own");
    await options.getByLabel("AI provider").selectOption("local");
    await options.getByLabel("Server address").fill(server.base);
    assert.equal(await options.locator("#ai-server-status").textContent(), "");
    assert.deepEqual(await optionValues(options), []);
  });
});

test("Copy copies the line that holds this extension's origin", async () => {
  await withFixture(async (fixture) => {
    const options = await openAddressSettings(fixture);
    await options.evaluate(() => {
      globalThis.copied = [];
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async (text) => globalThis.copied.push(text) },
        configurable: true,
      });
    });
    await options.getByLabel("AI provider").selectOption("local");
    await options.locator("#ai-ollama-setup summary").click();
    await options.locator("#ai-ollama-platform").selectOption(MAC_PLATFORM);
    await options.getByRole("button", { name: "Copy" }).click();
    await options.locator("#ai-copy-status").filter({ hasText: "Copied." }).waitFor();
    const origin = "chrome-extension://" + new URL(options.url()).host;
    assert.deepEqual(await options.evaluate(() => globalThis.copied), [`launchctl setenv OLLAMA_ORIGINS "${origin}"`]);
  });
});

test("an invalid key disables Connect and says why", async () => {
  await withFixture(async (fixture) => {
    const options = await openAddressSettings(fixture);
    await options.getByLabel("AI provider").selectOption("local");
    await options.getByLabel("Model name, as your server calls it").fill("m");
    await options.getByLabel("Key (optional)").fill("bad key");
    await options.locator("#ai-key-problem").filter({ hasText: "Enter a valid key" }).waitFor();
    assert.equal(await options.getByRole("button", { name: "Connect Local model" }).isDisabled(), true);
    await options.getByLabel("Key (optional)").fill("good-key-1");
    assert.equal(await options.getByRole("button", { name: "Connect Local model" }).isDisabled(), false);
  });
});

const HTTPS_SERVER = "https://models.example";
const SAVED_KEY = "saved-server-key-0123456789";
const TYPED_KEY = "typed-server-key-0123456789";
const RELEASED_KEY = "released-permission";

test("Find models shows the not-allowed status when the site access request fails", async () => {
  await withFixture(async (fixture) => {
    const options = await openAddressSettings(fixture);
    await options.evaluate(() => {
      chrome.permissions.request = async () => {
        throw new Error("The request was refused.");
      };
    });
    await options.getByLabel("AI provider").selectOption("own");
    await options.getByLabel("Server address").fill(HTTPS_SERVER);
    await options.getByRole("button", { name: "Find models" }).click();
    await options.locator("#ai-server-status").filter({ hasText: SERVER_CHECK_COPY.notAllowed }).waitFor();
  });
});

test("Find models on the saved address checks with the typed key, not the saved one", async () => {
  await withFixture(async (fixture) => {
    const options = await openAddressSettings(fixture);
    const worker = fixture.context.serviceWorkers()[0];
    await worker.evaluate((list) => {
      globalThis.calls = [];
      globalThis.fetch = async (url, init) => {
        calls.push({ url, authorization: init.headers?.Authorization ?? init.headers?.authorization ?? "" });
        return Response.json(list);
      };
    }, MODEL_LIST);
    await options.getByLabel("AI provider").selectOption("own");
    await options.getByLabel("Server address").fill(HTTPS_SERVER);
    await options.getByLabel("Key (optional)").fill(SAVED_KEY);
    await options.getByLabel("Model name, as your server calls it").fill("qwen3:0.6b");
    await options.getByRole("button", { name: "Connect Own server" }).click();
    await options.locator("#ai-credential-state").filter({ hasText: "Key saved for this session" }).waitFor();
    await options.evaluate((list) => {
      globalThis.calls = [];
      globalThis.fetch = async (url, init) => {
        calls.push({ authorization: init.headers?.Authorization ?? "" });
        return Response.json(list);
      };
    }, MODEL_LIST);
    await options.getByLabel("Key (optional)").fill(TYPED_KEY);
    // The check Settings runs after connecting disables the button while it runs.
    await options.waitForFunction(() => !document.querySelector("#ai-check-server").disabled);
    await options.locator("#ai-check-server").click();
    await options.waitForFunction(() => calls.length > 0);
    const calls = await options.evaluate(() => calls);
    assert.deepEqual(
      calls.map(({ authorization }) => authorization),
      ["Bearer " + TYPED_KEY],
    );
  });
});

test("closing Settings releases site access that Find models asked for and nothing uses", async () => {
  await withFixture(async (fixture) => {
    const options = await openAddressSettings(fixture);
    // Find models asks the server from the Settings page itself.
    await options.evaluate((list) => {
      globalThis.fetch = async () => Response.json(list);
    }, MODEL_LIST);
    // The page is gone when it closes, so its stand-in records what it was asked to withdraw where the next page reads it.
    await options.evaluate((key) => {
      chrome.permissions.remove = async (permission) => {
        localStorage.setItem(key, JSON.stringify(permission));
        return true;
      };
    }, RELEASED_KEY);
    await options.getByLabel("AI provider").selectOption("own");
    await options.getByLabel("Server address").fill(HTTPS_SERVER);
    await options.getByRole("button", { name: "Find models" }).click();
    await options.locator("#ai-server-status").filter({ hasText: "Connected." }).waitFor();
    await options.close();
    const reader = await openExtensionPage(fixture.context, fixture.gmail, "options.html");
    const released = await reader.evaluate((key) => localStorage.getItem(key), RELEASED_KEY);
    assert.deepEqual(JSON.parse(released), { origins: [HTTPS_SERVER + "/*"] });
  });
});

test("closing Settings while Connect runs keeps the site access the new connection will own", async () => {
  await withFixture(async (fixture) => {
    const options = await openAddressSettings(fixture);
    const worker = fixture.context.serviceWorkers()[0];
    // A slow worker keeps Connect running while the page closes.
    await worker.evaluate(() => {
      chrome.permissions.contains = () => new Promise((resolve) => setTimeout(() => resolve(true), 1500));
    });
    await options.evaluate(
      ([list, key]) => {
        globalThis.fetch = async () => Response.json(list);
        chrome.permissions.remove = async (permission) => {
          localStorage.setItem(key, JSON.stringify(permission));
          return true;
        };
      },
      [MODEL_LIST, RELEASED_KEY],
    );
    await options.getByLabel("AI provider").selectOption("own");
    await options.getByLabel("Server address").fill(HTTPS_SERVER);
    await options.getByRole("button", { name: "Find models" }).click();
    await options.locator("#ai-server-status").filter({ hasText: "Connected." }).waitFor();
    await options.locator("#ai-model").selectOption("qwen3:0.6b");
    await options.getByRole("button", { name: "Connect Own server" }).click();
    await options.close();
    const reader = await openExtensionPage(fixture.context, fixture.gmail, "options.html");
    assert.equal(await reader.evaluate((key) => localStorage.getItem(key), RELEASED_KEY), null);
  });
});
