import { openExtensionPage } from "./harness.js";

export const popupDoc = (control, body, arg) =>
  control.evaluate(
    `(() => { const doc = chrome.extension.getViews({ type: "popup" })[0].document; return (${body})(doc, ${JSON.stringify(arg ?? null)}); })()`,
  );

// Settings with a fake provider worker: permissions granted, every request recorded in `requests`, never sent.
export async function fakeProviderSettings(
  { gmail, context },
  reply = '{"verdict":"uncertain","reason":"The local findings lack enough context."}',
) {
  const options = await openExtensionPage(context, gmail, "options.html");
  await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-state" }).catch(() => {}));
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  await worker.evaluate((content) => {
    chrome.permissions.contains = async () => true;
    chrome.permissions.remove = async () => true;
    globalThis.requests = [];
    globalThis.aborted = 0;
    globalThis.fetch = async (url, init) => {
      // Settings checks the saved credential with a GET when it opens and after a save; it is accepted and not
      // counted, so `requests` holds the reviews only.
      if (init.method === "GET") return new Response(null, { status: 200 });
      requests.push({ url, body: JSON.parse(init.body), raw: init.body });
      // With `hold` set, each answer waits for `release()`; an abort is counted in `aborted`.
      if (globalThis.hold)
        await new Promise((resolve, reject) => {
          globalThis.release = resolve;
          init.signal?.addEventListener("abort", () => {
            globalThis.aborted++;
            reject(init.signal.reason);
          });
        });
      return Response.json({ choices: [{ finish_reason: "stop", message: { content } }] });
    };
  }, reply);
  await options.evaluate(() => {
    chrome.permissions.request = async () => true;
  });
  return { options, worker };
}

const CREDENTIALS = {
  anthropic: ["Anthropic API key", "sk-ant-fixture-123456", "Connect Anthropic"],
  openrouter: ["OpenRouter API key", "sk_or_fixture_123456", "Connect OpenRouter"],
  openai: ["OpenAI API key", "sk_fixture_openai_123456", "Connect OpenAI"],
};
export async function connectProvider(options, provider = "openrouter") {
  const [label, token, button] = CREDENTIALS[provider];
  await options.locator("#ai-provider").selectOption(provider);
  await options.getByLabel(label).fill(token);
  await options.getByRole("button", { name: button }).click();
  await options.waitForFunction(
    (id) => document.querySelector("#ai-provider").value === id && !document.querySelector("#ai-one-click").disabled,
    provider,
  );
}

// The two-step choice: tick, read the confirmation, confirm.
export async function turnOnOneClick(options) {
  // A click, not check(): the box stays clear until the confirmation is accepted.
  await options.getByRole("checkbox", { name: "Send to the AI in one click" }).click();
  await options.getByRole("button", { name: "Turn on one-click sending" }).click();
  await options.waitForFunction(() => document.querySelector("#ai-one-click").checked);
}

// Connects a fake OpenRouter session, checks the first message and opens the AI preview in the popup.
// `reply` is the model's JSON content; every request the worker sends is recorded in `requests`.
export async function connectAndPreview(
  { gmail, context },
  {
    includeEmailByDefault = false,
    reply = '{"verdict":"uncertain","reason":"The local findings lack enough context."}',
    openPreview = true,
  } = {},
) {
  await gmail.getByRole("button", { name: "Check this message", exact: true }).click();
  const options = await openExtensionPage(context, gmail, "options.html");
  await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-state" }).catch(() => {}));
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  // The fake provider below lives in the background worker's memory, and Chrome stops an idle worker. A call to an
  // extension API resets its idle timer, so keep it awake for as long as the test's browser is open.
  const keepAwake = setInterval(() => worker.evaluate(() => chrome.runtime.getPlatformInfo()).catch(() => {}), 2000);
  context.once("close", () => clearInterval(keepAwake));
  await worker.evaluate((content) => {
    chrome.permissions.contains = async () => true;
    globalThis.requests = [];
    globalThis.fetch = async (url, init) => {
      // The credential check Settings sends on a save (a GET) is accepted and not counted.
      if (init.method === "GET") return new Response(null, { status: 200 });
      requests.push({ url, body: JSON.parse(init.body) });
      return Response.json({ choices: [{ finish_reason: "stop", message: { content } }] });
    };
  }, reply);
  await options.evaluate(() => {
    chrome.permissions.request = async () => true;
  });
  // Most tests predate the on-by-default email option and check the metadata-only path.
  if (!includeEmailByDefault)
    await options.getByRole("checkbox", { name: "Include the email in AI reviews by default" }).uncheck();
  await options.getByLabel("OpenRouter API key").fill("sk_or_fixture_123456");
  await options.getByRole("button", { name: "Connect OpenRouter" }).click();
  await options.getByText("Saved for this session", { exact: true }).waitFor();
  await gmail.bringToFront();
  await options.evaluate(() => chrome.action.openPopup());
  await options.waitForFunction(() => {
    const button = chrome.extension.getViews({ type: "popup" })[0]?.document.querySelector("#ai-open");
    return button && !button.hidden;
  });
  if (openPreview)
    await popupDoc(options, (doc) => {
      doc.querySelector("#ai-open").click();
    });
  return { control: options, worker };
}

// Settings for the address routes. Chrome cannot grant an optional site in a headless run (the prompt needs a person),
// so the page and the worker get a stand-in for `chrome.permissions`. `permissionRequests` on the page lists what was asked.
export async function openAddressSettings({ gmail, context }) {
  const options = await openExtensionPage(context, gmail, "options.html");
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  await worker.evaluate(() => {
    chrome.permissions.contains = async () => true;
    chrome.permissions.remove = async () => true;
    chrome.permissions.getAll = async () => ({ origins: [], permissions: ["storage"] });
  });
  await options.evaluate(() => {
    globalThis.permissionRequests = [];
    chrome.permissions.contains = async () => false;
    chrome.permissions.request = async (permission) => {
      globalThis.permissionRequests.push(permission);
      return true;
    };
    chrome.permissions.remove = async () => true;
  });
  await options.waitForFunction(() => !document.querySelector("#ai-fields").disabled);
  return options;
}

// Waits until the model is shown as the connected route. A server that lists models gets its model picked; a server
// that lists none (or fails) shows the typed-name field instead.
async function connectWithModel(options, { providerName, model }) {
  await options.getByRole("button", { name: "Find models" }).click();
  await options.waitForFunction(() => {
    const status = document.querySelector("#ai-server-status").textContent;
    return status && !status.startsWith("Asking the server");
  });
  if (await options.locator("#ai-model-name-field").isVisible())
    await options.getByLabel("Model name, as your server calls it").fill(model);
  else await options.locator("#ai-model").selectOption(model);
  await options.getByRole("button", { name: "Connect " + providerName }).click();
  await options
    .locator("#ai-route")
    .filter({ hasText: `(${model})` })
    .waitFor();
  await options.waitForFunction(() => !document.querySelector("#ai-one-click").disabled);
}

// Connects the Local model route to `base` and names `model`.
export async function connectLocal({ options, base, model }) {
  await options.getByLabel("AI provider").selectOption("local");
  await options.getByLabel("Server address").fill(base);
  await connectWithModel(options, { providerName: "Local model", model });
}

// Connects the Own server route to `address`, with an optional key.
export async function connectOwn({ options, address, key, model = "llama3" }) {
  await options.getByLabel("AI provider").selectOption("own");
  await options.getByLabel("Server address").fill(address);
  if (key) await options.getByLabel("Key (optional)").fill(key);
  await connectWithModel(options, { providerName: "Own server", model });
}
