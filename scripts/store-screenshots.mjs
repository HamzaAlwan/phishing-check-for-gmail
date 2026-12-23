// Chrome Web Store screenshots (1280 x 800) of the real extension on a plain, unbranded mail page.
// Usage: node scripts/store-screenshots.mjs [name ...]   Output: docs/store/screenshots/
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { forgetAllSenders, openExtensionPage, withFixture } from "../tests/browser/harness.js";
import { MESSAGES, article } from "../tests/browser/contrast.js";

const out = resolve("docs/store/screenshots");
await mkdir(out, { recursive: true });
const WIDTH = 1280;
const HEIGHT = 800;
const opts = { mode: "automatic" };
const only = process.argv.slice(2);

const SHELL_CSS = `
  body { margin: 0; font: 14px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #1f2328; background: #f3f4f6; }
  .shell-top { height: 56px; display: flex; align-items: center; gap: 24px; padding: 0 20px; background: #fff; border-bottom: 1px solid #e3e5e8; }
  .shell-name { font-size: 20px; font-weight: 600; width: 196px; color: #3b4250; }
  .shell-search { flex: 0 1 620px; height: 40px; border-radius: 20px; background: #eef0f3; color: #6b7280; display: flex; align-items: center; padding: 0 18px; }
  .shell-body { display: flex; }
  .shell-nav { width: 216px; padding: 16px 8px 0 12px; box-sizing: border-box; }
  .shell-nav div { padding: 6px 14px; border-radius: 16px; color: #3b4250; }
  .shell-nav .on { background: #dde3ea; font-weight: 600; }
  main { flex: 1; margin: 12px 16px 0 0; background: #fff; border-radius: 14px; padding: 20px 32px 32px; min-height: 700px; box-sizing: border-box; }
  h2.hP { font-size: 22px; font-weight: 500; margin: 4px 0 18px; }
  article { padding: 0 0 18px; border-bottom: 1px solid #eceef1; margin-bottom: 18px; }
  article:last-child { border-bottom: 0; }
  .gE { margin-bottom: 10px; }
  .gD { font-weight: 600; }
  .gD::after { content: " <" attr(email) ">"; font-weight: 400; color: #6b7280; font-size: 13px; }
  .a3s p { margin: 0 0 10px; }
`;

// A full page: Gmail's class names for the parts the extension reads, plain styling for the rest.
function mailPage(subject, ...articles) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${subject}</title><style>${SHELL_CSS}</style>
<body><div class="shell-top"><div class="shell-name">Mail</div><div class="shell-search">Search mail</div></div>
<div class="shell-body"><nav class="shell-nav"><div class="on">Inbox</div><div>Starred</div><div>Sent</div><div>Drafts</div></nav>
<main role="main"><h2 class="hP">${subject}</h2>${articles.join("")}</main></div></body></html>`;
}

const LOW_PAGE = mailPage("October invoice", MESSAGES.low);
// An ordinary-looking first message whose one link asks the reader to open something on the sender's own site.
const NEW_SENDER_PAGE = mailPage(
  "A proposal for the spring programme",
  article(
    "Tess Varga",
    "tess@fernlow.example",
    "<p>Hi Sam,</p><p>It was good to hear about your plans for the spring. I have put a short proposal together for you.</p>" +
      '<p><a id="document" href="https://fernlow.example/documents/spring-programme">View document</a></p><p>Best,<br>Tess</p>',
    "4001",
  ),
);
const SUSPICIOUS_PAGE = mailPage(
  "Your order guide",
  article(
    "Example Support",
    "help@shop.example",
    "<p>Hello,</p><p>Thanks for your order. Read the guide at " +
      '<a href="https://different.example/login">shop.example</a> to set up your account.</p><p>Example Support</p>',
    "4002",
  ),
);
const LIKELY_PAGE = mailPage("Action required: confirm your account", MESSAGES.likely);
const THREAD_PAGE = mailPage("Account notices", MESSAGES.low, MESSAGES.suspicious, MESSAGES.likely);

async function settle(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.activeElement?.blur());
  await page.waitForTimeout(700);
}
const save = (page, name) => page.screenshot({ path: `${out}/${name}.png`, animations: "disabled", caret: "hide" });
async function openDetails(gmail) {
  const toggles = gmail.locator('.gpc-details-toggle[aria-expanded="false"]:visible');
  for (let index = await toggles.count(); index > 0; index--) await toggles.first().click();
}
async function closeDetails(gmail) {
  const toggles = gmail.locator('.gpc-details-toggle[aria-expanded="true"]:visible');
  for (let index = await toggles.count(); index > 0; index--) await toggles.first().click();
}
const step = async (name, run) => {
  if (only.length && !only.includes(name)) return;
  try {
    await run();
    console.log("ok", name);
  } catch (error) {
    console.log("FAILED", name, error.message.split("\n")[0]);
  }
};

await step("1-new-sender", () =>
  withFixture(
    async ({ gmail, context }) => {
      await gmail.setViewportSize({ width: WIDTH, height: HEIGHT });
      // A sender is new only against a history that has been running for a while.
      await forgetAllSenders(gmail, context);
      await gmail.locator('#document[data-gpc-flag="new-sender"]').waitFor({ state: "attached" });
      await gmail.locator(".gpc-banner .gpc-label").waitFor();
      // Open, the banner gives its whole reason; closed, it cuts the sentence to one line.
      await openDetails(gmail);
      await settle(gmail);
      await save(gmail, "1-new-sender");
    },
    NEW_SENDER_PAGE,
    opts,
  ),
);

await step("2-suspicious", () =>
  withFixture(
    async ({ gmail }) => {
      await gmail.setViewportSize({ width: WIDTH, height: HEIGHT });
      await gmail.locator(".gpc-banner .gpc-label").waitFor();
      await openDetails(gmail);
      await settle(gmail);
      await save(gmail, "2-suspicious");
    },
    SUSPICIOUS_PAGE,
    opts,
  ),
);

await step("3-likely-link", () =>
  withFixture(
    async ({ gmail }) => {
      await gmail.setViewportSize({ width: WIDTH, height: HEIGHT });
      await gmail.locator(".gpc-banner .gpc-label").waitFor();
      await closeDetails(gmail);
      await gmail.locator("#bad[data-gpc-flag]").waitFor({ state: "attached" });
      await gmail.locator("#bad").click();
      await gmail.getByRole("alertdialog").waitFor();
      await gmail.waitForTimeout(800);
      await save(gmail, "3-likely-link");
    },
    LIKELY_PAGE,
    opts,
  ),
);

// The popup is a separate window; it is captured on its own and laid over the mail page where Chrome opens it,
// under the toolbar at the top right.
const POPUP_LEFT = 856;
const POPUP_TOP = 40;
const POPUP_WIDTH = 400;
const POPUP_HEIGHT = 720;
const dataUrl = (buffer) => "data:image/png;base64," + buffer.toString("base64");
await step("4-popup", () =>
  withFixture(
    async ({ gmail, context }) => {
      await gmail.setViewportSize({ width: WIDTH, height: HEIGHT });
      await gmail.waitForFunction(() => document.querySelectorAll(".gpc-banner .gpc-label").length === 3);
      await closeDetails(gmail);
      await settle(gmail);
      const pageShot = await gmail.screenshot();
      const popup = await openExtensionPage(context, gmail, "popup.html");
      await popup.setViewportSize({ width: POPUP_WIDTH, height: POPUP_HEIGHT });
      await popup.locator("#result .gpc-label").first().waitFor();
      await settle(popup);
      const popupShot = await popup.screenshot();
      const board = await context.newPage();
      await board.setViewportSize({ width: WIDTH, height: HEIGHT });
      await board.setContent(
        `<body style="margin:0"><img src="${dataUrl(pageShot)}" style="display:block">` +
          `<img src="${dataUrl(popupShot)}" style="position:absolute;left:${POPUP_LEFT}px;top:${POPUP_TOP}px;` +
          `border-radius:10px;box-shadow:0 8px 28px rgba(0,0,0,.28)"></body>`,
      );
      await save(board, "4-popup");
    },
    THREAD_PAGE,
    opts,
  ),
);

await step("5-settings", () =>
  withFixture(
    async ({ gmail, context }) => {
      const options = await openExtensionPage(context, gmail, "options.html");
      await options.setViewportSize({ width: WIDTH, height: HEIGHT });
      await options.waitForFunction(
        () => document.querySelector("#sensitivity").value !== "" && !document.querySelector("#preferences").disabled,
      );
      await options.locator("#local-settings").evaluate((section) => section.scrollIntoView({ block: "start" }));
      await settle(options);
      await save(options, "5-settings");
    },
    LOW_PAGE,
    opts,
  ),
);

const AI_REPLY = JSON.stringify({
  verdict: "likely-phishing",
  reason:
    "The sender claims to be PayPal but writes from an unrelated domain, and the link text shows paypal.com while it opens another site.",
  evidence: ["sender-identity", "link-destination", "request-wording"],
});

async function connectFakeOpenRouter({ gmail, context }) {
  const options = await openExtensionPage(context, gmail, "options.html");
  await options.evaluate(() => chrome.runtime.sendMessage({ type: "ai-state" }).catch(() => {}));
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  await worker.evaluate((content) => {
    chrome.permissions.contains = async () => true;
    globalThis.fetch = async (url, init) =>
      init.method === "GET"
        ? new Response(null, { status: 200 })
        : Response.json({ choices: [{ finish_reason: "stop", message: { content } }] });
  }, AI_REPLY);
  await options.evaluate(() => {
    chrome.permissions.request = async () => true;
  });
  await options.getByLabel("OpenRouter API key").fill("sk_or_fixture_123456");
  await options.getByRole("button", { name: "Connect OpenRouter" }).click();
  await options.getByText("Saved for this session", { exact: true }).waitFor();
  await options.close();
  await gmail.bringToFront();
}

await step("6-ai-preview", () =>
  withFixture(
    async (fixture) => {
      const { gmail } = fixture;
      await gmail.setViewportSize({ width: WIDTH, height: HEIGHT });
      await gmail.locator(".gpc-banner .gpc-label").waitFor();
      await connectFakeOpenRouter(fixture);
      await closeDetails(gmail);
      const banner = gmail.locator(".gpc-banner");
      await banner.locator(".gpc-ai-toggle:visible").click();
      await banner.getByRole("button", { name: /for AI review$/u }).waitFor();
      const json = banner.getByText("Data to send (JSON)");
      await json.click();
      await settle(gmail);
      await save(gmail, "6-ai-preview");
    },
    LIKELY_PAGE,
    opts,
  ),
);

await step("7-ai-opinion", () =>
  withFixture(
    async (fixture) => {
      const { gmail } = fixture;
      await gmail.setViewportSize({ width: WIDTH, height: HEIGHT });
      await gmail.locator(".gpc-banner .gpc-label").waitFor();
      await connectFakeOpenRouter(fixture);
      await closeDetails(gmail);
      const banner = gmail.locator(".gpc-banner");
      await banner.locator(".gpc-ai-toggle:visible").click();
      await banner.getByRole("button", { name: /for AI review$/u }).click();
      await banner.locator(".gpc-ai-verdict").waitFor();
      await settle(gmail);
      await save(gmail, "7-ai-opinion");
    },
    LIKELY_PAGE,
    opts,
  ),
);

// Settings with Local model connected, against a stand-in server on Ollama's usual port.
const OLLAMA_PORT = 11434;
const MODELS = { data: [{ id: "qwen3:4b" }, { id: "llama3.2:3b" }, { id: "gemma3:4b" }] };
await step("8-local-model", async () => {
  const server = createServer((request, response) => {
    response.writeHead(request.url === "/v1/models" ? 200 : 404, {
      "content-type": "application/json",
      "access-control-allow-origin": "*",
    });
    response.end(JSON.stringify(MODELS));
  });
  // A real Ollama may hold the port; the browser then answers for it, so nobody has to stop their own server.
  const isPortFree = await new Promise((done) => {
    server.once("error", () => done(false));
    server.listen(OLLAMA_PORT, "127.0.0.1", () => done(true));
  });
  try {
    await withFixture(
      async ({ gmail, context }) => {
        if (!isPortFree) {
          await context.route(`http://127.0.0.1:${OLLAMA_PORT}/**`, (route) =>
            route.fulfill({
              status: route.request().url().endsWith("/v1/models") ? 200 : 404,
              contentType: "application/json",
              headers: { "access-control-allow-origin": "*" },
              body: JSON.stringify(MODELS),
            }),
          );
        }
        const options = await openExtensionPage(context, gmail, "options.html");
        const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
        await worker.evaluate(() => {
          chrome.permissions.contains = async () => true;
        });
        await options.evaluate(() => {
          chrome.permissions.contains = async () => false;
          chrome.permissions.request = async () => true;
        });
        await options.waitForFunction(() => !document.querySelector("#ai-fields").disabled);
        await options.setViewportSize({ width: WIDTH, height: HEIGHT });
        await options.getByLabel("AI provider").selectOption("local");
        await options.getByRole("button", { name: "Find models" }).click();
        await options.locator("#ai-server-status").filter({ hasText: "Connected." }).waitFor();
        await options.locator("#ai-model").selectOption("qwen3:4b");
        await options.getByRole("button", { name: "Connect Local model" }).click();
        await options.locator("#ai-route").filter({ hasText: "(qwen3:4b)" }).waitFor();
        await options.locator("#ai-settings").evaluate((section) => section.scrollIntoView({ block: "start" }));
        await settle(options);
        await save(options, "8-local-model");
      },
      LOW_PAGE,
      { ...opts, allowLocalPorts: [OLLAMA_PORT] },
    );
  } finally {
    await new Promise((done) => server.close(done));
  }
});
