import assert from "node:assert/strict";
import test from "node:test";
import { openExtensionPage, thread, withFixture } from "./harness.js";
import { startLocalServer } from "./local-server.js";
import {
  connectLocal,
  connectOwn,
  connectProvider,
  fakeProviderSettings,
  openAddressSettings,
  turnOnOneClick,
} from "./ai-helpers.js";
import { checkAddress } from "../../src/ai/address.js";

// End to end for the Local model and Own server routes: Settings connects, the Gmail panel reviews, and the worker
// talks to a real server on the loopback address (or to a route-fulfilled address for the https and private cases).
const MODEL = "qwen3:0.6b";
const OWN_MODEL = "llama3";
const OWN_ORIGIN = "https://models.example.test";
const OWN_KEY = "test-key-123";
const PRIVATE_ORIGIN = "http://192.168.1.10";
const SECOND_LOOPBACK_HOST = "127.0.0.2";
const CHAT_PATH = "/v1/chat/completions";
const MODELS_PATH = "/v1/models";
const REQUEST_BODY_KEYS = ["model", "messages", "stream", "max_tokens", "temperature", "response_format"];
const VERDICT_REPLY = '{"verdict":"uncertain","reason":"The local findings lack enough context."}';
const COMPLETION = { choices: [{ finish_reason: "stop", message: { content: VERDICT_REPLY } }] };
const MODEL_LIST = { data: [{ id: MODEL }] };
const OWN_MODEL_LIST = { data: [{ id: OWN_MODEL }] };
const PLAIN_HTTP_WARNING = "Plain http: the email travels unencrypted on your network.";

const UNREACHABLE_LOCAL =
  "Nothing answered from the app on this computer. Check that your model app is running and the port is right. If it is, update Chrome.";
const UNREACHABLE_OWN =
  "Couldn't reach your own server. Check the address in Settings and your network. An https server needs a certificate Chrome trusts.";
const MODEL_MISSING = `The server has no model ${MODEL}. Check the model name in Settings, and that the address ends where the API starts (often /v1).`;
const REFUSED_LOCAL = "The model app refused the extension. In Settings, follow the steps to allow it.";

// The worker has no site access in a headless run, so the browser applies CORS: the server answers the preflight and
// carries the open header on every answer.
const CORS_OPEN = { "access-control-allow-origin": "*" };
const CORS_PREFLIGHT = {
  ...CORS_OPEN,
  "access-control-allow-headers": "authorization, content-type",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};

// `chat` picks the answer to the review; the model list is the same for every test unless `models` overrides it.
function serverHandler({ chat = { status: 200, body: COMPLETION }, models = { status: 200, body: MODEL_LIST } } = {}) {
  return (request) => {
    if (request.method === "OPTIONS") return { status: 204, headers: CORS_PREFLIGHT };
    const answer = request.url === CHAT_PATH ? chat : request.url === MODELS_PATH ? models : { status: 404 };
    return { ...answer, headers: CORS_OPEN };
  };
}

const reviews = (server) => server.requests.filter(({ method, url }) => method === "POST" && url === CHAT_PATH);

async function withLocalServer(handler, run, { extraPorts = [] } = {}) {
  const server = await startLocalServer({ handler });
  try {
    await withFixture(
      async (fixture) => {
        const options = await openAddressSettings(fixture);
        await run({ ...fixture, options, server });
      },
      thread,
      { allowLocalPorts: [server.port, ...extraPorts] },
    );
  } finally {
    await server.close();
  }
}

const reviewPanel = (gmail) => gmail.getByRole("region", { name: "AI second opinion" });

// Opens the preview, sends it and returns the panel's text (its "To" row names the route, and warnings sit beside it) as it was before sending.
async function reviewWithPreview(gmail) {
  await gmail.bringToFront();
  await gmail.getByRole("button", { name: "Review with AI", exact: true }).click();
  const review = reviewPanel(gmail);
  const send = review.getByRole("button", { name: "Send email context for AI review" });
  await send.waitFor();
  const preview = await review.innerText();
  await send.click();
  return preview;
}

const errorText = async (gmail) => {
  const feedback = reviewPanel(gmail).locator(".gpc-feedback[data-kind='error']");
  await feedback.waitFor();
  return feedback.textContent();
};

const sendTo = (gmail) => gmail.getByRole("button", { name: /^Send for AI review: sends this email to/u }).first();

test("Local model: one review reaches the local server only, with the exact body keys and no Authorization", async () => {
  await withLocalServer(serverHandler(), async ({ gmail, options, server, unexpected }) => {
    await connectLocal({ options, base: server.base, model: MODEL });
    const preview = await reviewWithPreview(gmail);
    const review = reviewPanel(gmail);
    await review.locator(".gpc-ai-verdict").waitFor();
    assert.match(preview, /To\s+An app on this computer \(qwen3:0\.6b\)\./u);
    const sent = reviews(server);
    assert.equal(sent.length, 1);
    assert.deepEqual(Object.keys(JSON.parse(sent[0].body)), REQUEST_BODY_KEYS);
    assert.equal(JSON.parse(sent[0].body).model, MODEL);
    assert.equal(sent[0].headers.authorization, undefined);
    assert.deepEqual(unexpected, [], "no request reached a host nobody allowed");
    assert.equal((await gmail.content()).includes(server.base), false, "Gmail's page never holds the address");
    assert.equal((await gmail.content()).includes(`127.0.0.1:${server.port}`), false);
  });
});

test("Local model: a server stopped after connecting shows the host-free unreachable text", async () => {
  await withLocalServer(serverHandler(), async ({ gmail, options, server }) => {
    await connectLocal({ options, base: server.base, model: MODEL });
    await server.close();
    await reviewWithPreview(gmail);
    assert.equal(await errorText(gmail), UNREACHABLE_LOCAL);
  });
});

test("Local model: a 403 shows the refused text and a 404 shows the missing-model text", async () => {
  const cases = [
    [{ status: 403 }, REFUSED_LOCAL],
    [{ status: 404 }, MODEL_MISSING],
  ];
  for (const [chat, expected] of cases) {
    await withLocalServer(serverHandler({ chat }), async ({ gmail, options, server }) => {
      await connectLocal({ options, base: server.base, model: MODEL });
      await reviewWithPreview(gmail);
      assert.equal(await errorText(gmail), expected);
      assert.equal((await gmail.content()).includes(server.base), false);
    });
  }
});

test("Local model: a typed model name, used because the list failed, is the name the review sends", async () => {
  const typed = "my-typed-model:7b";
  await withLocalServer(serverHandler({ models: { status: 500 } }), async ({ gmail, options, server }) => {
    await connectLocal({ options, base: server.base, model: typed });
    await reviewWithPreview(gmail);
    await reviewPanel(gmail).locator(".gpc-ai-verdict").waitFor();
    assert.equal(JSON.parse(reviews(server)[0].body).model, typed);
  });
});

test("Local model: one-click sends without a preview, and changing the address turns one-click off", async () => {
  // Another port is another origin; the browser only leaves a port alone when the test names it.
  const other = await startLocalServer({ handler: serverHandler() });
  try {
    await withLocalServer(
      serverHandler(),
      async ({ gmail, options, server }) => {
        await connectLocal({ options, base: server.base, model: MODEL });
        await turnOnOneClick(options);
        assert.deepEqual(await options.evaluate(() => chrome.storage.local.get("aiOneClick")), {
          aiOneClick: { provider: "local", origin: server.base },
        });
        await gmail.bringToFront();
        const oneClickButton = sendTo(gmail);
        assert.equal(await oneClickButton.isVisible(), true);
        assert.equal(
          await gmail.getByRole("button", { name: "Send email context for AI review" }).count(),
          0,
          "no preview step to confirm",
        );
        await oneClickButton.click();
        await reviewPanel(gmail).locator(".gpc-ai-verdict").waitFor();
        assert.equal(reviews(server).length, 1);

        await options.bringToFront();
        await connectLocal({ options, base: other.base, model: MODEL });
        assert.equal(await options.locator("#ai-one-click").isChecked(), false);
        assert.deepEqual(await options.evaluate(() => chrome.storage.local.get("aiOneClick")), {});
      },
      { extraPorts: [other.port] },
    );
  } finally {
    await other.close();
  }
});

// The https server is not a real one: the browser's network layer answers for it.
async function routeOwnServer(context, origin, models, { onChat } = {}) {
  const seen = [];
  await context.route(`${origin}/**`, async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    seen.push({ method: request.method(), pathname, headers: request.headers() });
    onChat?.(request);
    const isChat = pathname === CHAT_PATH && request.method() === "POST";
    const body = isChat ? COMPLETION : pathname === MODELS_PATH ? models : {};
    await route.fulfill({
      status: 200,
      headers: CORS_PREFLIGHT,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
  return seen;
}

test("Own server over https: the review carries the bearer key, and Gmail shows the https wording and no host", async () => {
  await withFixture(async (fixture) => {
    const { gmail, context, unexpected } = fixture;
    const seen = await routeOwnServer(context, OWN_ORIGIN, OWN_MODEL_LIST);
    const options = await openAddressSettings(fixture);
    await connectOwn({ options, address: OWN_ORIGIN, key: OWN_KEY });
    const preview = await reviewWithPreview(gmail);
    const review = reviewPanel(gmail);
    await review.locator(".gpc-ai-verdict").waitFor();
    assert.match(preview, /To\s+Your own server \(llama3\), over https\./u);
    const chats = seen.filter(({ pathname, method }) => pathname === CHAT_PATH && method === "POST");
    assert.equal(chats.length, 1);
    assert.equal(chats[0].headers.authorization, "Bearer " + OWN_KEY);
    assert.equal((await gmail.content()).includes("models.example.test"), false);
    assert.equal((await gmail.content()).includes(OWN_KEY), false);
    assert.deepEqual(unexpected, [], "the one allowed origin is the only host that was reached");
  });
});

test("Own server over https that cannot be reached shows the own-server unreachable text", async () => {
  await withFixture(async (fixture) => {
    const { gmail, context } = fixture;
    await routeOwnServer(context, OWN_ORIGIN, OWN_MODEL_LIST);
    const options = await openAddressSettings(fixture);
    await connectOwn({ options, address: OWN_ORIGIN });
    await context.unroute(`${OWN_ORIGIN}/**`);
    await reviewWithPreview(gmail);
    assert.equal(await errorText(gmail), UNREACHABLE_OWN);
    assert.equal((await gmail.content()).includes("models.example.test"), false);
  });
});

test("Own server on 127.0.0.2 counts as this computer: no warning, and the key is sent", async () => {
  assert.equal(checkAddress("own", `http://${SECOND_LOOPBACK_HOST}:8080`).transport, "this-computer");
  await withFixture(async (fixture) => {
    const { gmail, context, unexpected } = fixture;
    const origin = `http://${SECOND_LOOPBACK_HOST}:8080`;
    const seen = await routeOwnServer(context, origin, OWN_MODEL_LIST);
    const options = await openAddressSettings(fixture);
    await connectOwn({ options, address: origin, key: OWN_KEY });
    const preview = await reviewWithPreview(gmail);
    const review = reviewPanel(gmail);
    await review.locator(".gpc-ai-verdict").waitFor();
    assert.match(preview, /To\s+Your own server on this computer \(llama3\)\./u);
    assert.equal(preview.includes(PLAIN_HTTP_WARNING), false);
    const chats = seen.filter(({ pathname, method }) => pathname === CHAT_PATH && method === "POST");
    assert.equal(chats.length, 1);
    assert.equal(chats[0].headers.authorization, "Bearer " + OWN_KEY);
    assert.deepEqual(unexpected, []);
    assert.equal((await gmail.content()).includes(SECOND_LOOPBACK_HOST), false);
  });
});

test("Own server over plain http on a private address shows the plain-http warning in Gmail", async () => {
  await withFixture(async (fixture) => {
    const { gmail, context, unexpected } = fixture;
    const seen = await routeOwnServer(context, PRIVATE_ORIGIN, OWN_MODEL_LIST);
    const options = await openAddressSettings(fixture);
    await connectOwn({ options, address: PRIVATE_ORIGIN });
    const preview = await reviewWithPreview(gmail);
    const review = reviewPanel(gmail);
    await review.locator(".gpc-ai-verdict").waitFor();
    assert.match(preview, /To\s+Your own server \(llama3\), over plain http\./u);
    assert.ok(preview.includes(PLAIN_HTTP_WARNING));
    const chats = seen.filter(({ pathname, method }) => pathname === CHAT_PATH && method === "POST");
    assert.equal(chats.length, 1);
    assert.equal(chats[0].headers.authorization, undefined);
    assert.deepEqual(unexpected, []);
    assert.equal((await gmail.content()).includes("192.168.1.10"), false);
  });
});

const CLOUD_MODEL = "gpt-oss:cloud";
const CLOUD_MODEL_NOTE = "This model runs on ollama.com, so the email leaves this computer.";

// Opens the popup on the checked message and returns the notes shown under its consent rows.
async function popupPreview({ gmail, context }) {
  await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
  const popup = await openExtensionPage(context, gmail, "popup.html");
  await popup.locator("#ai-open:not([hidden])").waitFor();
  await popup.locator("#ai-open").click();
  await popup.locator("#ai-preview").waitFor();
  return popup;
}

const popupNotes = (popup) => popup.locator("#ai-route-notes p").allTextContents();

test("Popup preview: an own server over plain http shows the plain-http warning", async () => {
  await withFixture(async (fixture) => {
    await routeOwnServer(fixture.context, PRIVATE_ORIGIN, OWN_MODEL_LIST);
    const options = await openAddressSettings(fixture);
    await connectOwn({ options, address: PRIVATE_ORIGIN });
    const popup = await popupPreview(fixture);
    assert.deepEqual(await popupNotes(popup), [PLAIN_HTTP_WARNING]);
    assert.match(await popup.locator("#ai-consent").innerText(), /To\s+Your own server/u);
  });
});

test("Popup preview: a cloud model on a local server shows the cloud-model note", async () => {
  await withFixture(async (fixture) => {
    await routeOwnServer(fixture.context, OWN_ORIGIN, { data: [{ id: CLOUD_MODEL }] });
    const options = await openAddressSettings(fixture);
    await connectOwn({ options, address: OWN_ORIGIN, model: CLOUD_MODEL });
    const popup = await popupPreview(fixture);
    assert.deepEqual(await popupNotes(popup), [CLOUD_MODEL_NOTE]);
  });
});

test("Popup preview: a cloud route shows no route notes", async () => {
  await withFixture(async (fixture) => {
    await fixture.gmail.getByRole("button", { name: "Check this message", exact: true }).click();
    const { options } = await fakeProviderSettings(fixture);
    await connectProvider(options);
    const popup = await openExtensionPage(fixture.context, fixture.gmail, "popup.html");
    await popup.locator("#ai-open:not([hidden])").waitFor();
    await popup.locator("#ai-open").click();
    await popup.locator("#ai-preview").waitFor();
    assert.deepEqual(await popupNotes(popup), []);
    assert.equal(await popup.locator("#ai-route-notes").isVisible(), false);
  });
});

test("Settings: a changed port asks for the key again, and the saved address shows Key saved", async () => {
  await withFixture(async (fixture) => {
    await routeOwnServer(fixture.context, OWN_ORIGIN, OWN_MODEL_LIST);
    const options = await openAddressSettings(fixture);
    await connectOwn({ options, address: OWN_ORIGIN, key: OWN_KEY });
    const status = options.locator("#ai-credential-state");
    await options.getByLabel("Server address").fill(OWN_ORIGIN + ":9443");
    assert.equal(await status.textContent(), "Enter the key again for this server.");
    assert.equal(await status.isVisible(), true);
    await options.getByLabel("Server address").fill(OWN_ORIGIN);
    assert.equal(await status.textContent(), "Key saved for this session");
  });
});

const oneClickBox = (options) => options.getByRole("checkbox", { name: "Send to the AI in one click" });

test("One-click confirmation: it carries the plain-http warning for an own server on a private address", async () => {
  await withFixture(async (fixture) => {
    await routeOwnServer(fixture.context, PRIVATE_ORIGIN, OWN_MODEL_LIST);
    const options = await openAddressSettings(fixture);
    await connectOwn({ options, address: PRIVATE_ORIGIN });
    await oneClickBox(options).click();
    await options.locator("#one-click-confirmation").waitFor();
    assert.deepEqual(await options.locator("#one-click-warnings p").allTextContents(), [PLAIN_HTTP_WARNING]);
  });
});

test("One-click turns off when the model changes to a cloud model, and stays on between local models", async () => {
  await withFixture(async (fixture) => {
    const list = { data: [{ id: OWN_MODEL }, { id: "mistral" }, { id: CLOUD_MODEL }] };
    await routeOwnServer(fixture.context, OWN_ORIGIN, list);
    const options = await openAddressSettings(fixture);
    await connectOwn({ options, address: OWN_ORIGIN });
    await turnOnOneClick(options);
    await options.locator("#ai-model").selectOption("mistral");
    await options.getByRole("button", { name: "Save model" }).click();
    await options.locator("#ai-route").filter({ hasText: "(mistral)" }).waitFor();
    assert.equal(await oneClickBox(options).isChecked(), true, "two local models keep one-click on");
    await options.locator("#ai-model").selectOption(CLOUD_MODEL);
    await options.getByRole("button", { name: "Save model" }).click();
    await options
      .locator("#ai-route")
      .filter({ hasText: `(${CLOUD_MODEL})` })
      .waitFor();
    await options.waitForFunction(() => !document.querySelector("#ai-one-click").checked);
    assert.deepEqual(await options.evaluate(() => chrome.storage.local.get("aiOneClick")), {});
  });
});

test("One-click is dropped before a cloud model is written to the connection", async () => {
  await withFixture(async (fixture) => {
    const list = { data: [{ id: OWN_MODEL }, { id: CLOUD_MODEL }] };
    await routeOwnServer(fixture.context, OWN_ORIGIN, list);
    const options = await openAddressSettings(fixture);
    await connectOwn({ options, address: OWN_ORIGIN });
    await turnOnOneClick(options);
    const worker = fixture.context.serviceWorkers()[0];
    await worker.evaluate(() => {
      globalThis.writes = [];
      const record = (area, method) => {
        const original = chrome.storage[area][method].bind(chrome.storage[area]);
        chrome.storage[area][method] = (arg) => {
          const keys = typeof arg === "string" ? [arg] : Object.keys(arg ?? {});
          writes.push(`${method}:${keys.join(",")}`);
          return original(arg);
        };
      };
      record("local", "remove");
      record("session", "set");
      record("local", "set");
    });
    await options.locator("#ai-model").selectOption(CLOUD_MODEL);
    await options.getByRole("button", { name: "Save model" }).click();
    await options.waitForFunction(() => !document.querySelector("#ai-one-click").checked);
    const writes = await worker.evaluate(() => writes);
    const dropped = writes.indexOf("remove:aiOneClick");
    const written = writes.findIndex((entry) => /^set:aiConnection|^set:aiRememberedConnection/u.test(entry));
    assert.ok(dropped >= 0 && written >= 0, JSON.stringify(writes));
    assert.ok(dropped < written, "one-click goes before the cloud model is saved: " + JSON.stringify(writes));
  });
});
