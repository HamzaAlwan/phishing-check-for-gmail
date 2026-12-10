import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { ONE_CLICK } from "../src/ai/settings.js";
import {
  ONE_CLICK_COPY,
  aiToggleView,
  keepOneClick,
  oneClickActive,
  oneClickConfirmation,
  popupOpenView,
  retryLabel,
  sentNote,
} from "../src/session/one-click.js";

test("the one-click consent is its own local key and is off when missing or malformed", () => {
  assert.equal(ONE_CLICK, "aiOneClick");
  assert.equal(oneClickActive(undefined, { provider: "openrouter" }), false);
  assert.equal(oneClickActive(null, { provider: "openrouter" }), false);
  assert.equal(oneClickActive(true, { provider: "openrouter" }), false);
  assert.equal(oneClickActive({}, { provider: "openrouter" }), false);
  assert.equal(
    oneClickActive({ provider: "openrouter" }, { provider: null }),
    false,
    "No connection, no one-click sending.",
  );
  assert.equal(oneClickActive({ provider: "openrouter" }, { provider: "openrouter" }), true);
});

test("the consent is bound to the provider that receives the data", () => {
  assert.equal(oneClickActive({ provider: "openrouter" }, { provider: "openai" }), false);
  // A consent given for the removed Apify route names no provider that can connect, so it never counts.
  assert.equal(oneClickActive({ provider: "apify" }, { provider: "openrouter" }), false);
  assert.equal(oneClickActive({ provider: "apify" }, { provider: "openai" }), false);
  assert.equal(keepOneClick({ provider: "apify" }, { provider: "openrouter" }), false);
  // Reconnecting the same provider (a session credential that expired, a replaced credential) keeps it.
  assert.equal(keepOneClick({ provider: "openrouter" }, { provider: "openrouter" }), true);
  // Another provider's connection clears it.
  assert.equal(keepOneClick({ provider: "openrouter" }, { provider: "openai" }), false);
  assert.equal(keepOneClick(undefined, { provider: "openrouter" }), false);
});

test("the consent of an address route is bound to its origin", () => {
  const own = { provider: "own", origin: "https://a.example" };
  assert.equal(oneClickActive(own, { provider: "own", origin: "https://a.example" }), true);
  assert.equal(oneClickActive(own, { provider: "own", origin: "https://b.example" }), false);
  assert.equal(oneClickActive(own, { provider: "own" }), false);
  assert.equal(
    oneClickActive({ provider: "own" }, { provider: "own", origin: "https://a.example" }),
    false,
    "no origin recorded",
  );
  assert.equal(keepOneClick(own, { provider: "own", origin: "https://a.example" }), true);
  assert.equal(keepOneClick(own, { provider: "own", origin: "https://b.example" }), false);
  // Switching from the local route to the own route on the same origin turns it off.
  const local = { provider: "local", origin: "http://127.0.0.1:11434" };
  assert.equal(oneClickActive(local, { provider: "own", origin: "http://127.0.0.1:11434" }), false);
  assert.equal(keepOneClick(local, { provider: "own", origin: "http://127.0.0.1:11434" }), false);
});

test("a cloud consent without an origin stays valid for its provider", () => {
  assert.equal(
    oneClickActive({ provider: "openrouter" }, { provider: "openrouter", origin: "https://openrouter.ai" }),
    true,
  );
  assert.equal(
    keepOneClick({ provider: "openrouter" }, { provider: "openrouter", origin: "https://openrouter.ai" }),
    true,
  );
});

test("with one-click off the Gmail button reads exactly as before", () => {
  const off = { oneClick: false, providerName: "OpenRouter" };
  assert.deepEqual(aiToggleView({ ...off, open: false }), {
    label: "Review with AI",
    ariaLabel: null,
    title: null,
    disabled: false,
  });
  assert.equal(aiToggleView({ ...off, open: true }).label, "Hide AI review");
  assert.equal(aiToggleView({ ...off, open: false, kind: "loading" }).label, "AI review in progress");
  assert.equal(aiToggleView({ ...off, open: true, kind: "loading" }).disabled, false);
  assert.equal(aiToggleView({ ...off, open: false, kind: "success" }).label, "AI review ready");
  assert.equal(aiToggleView({ ...off, open: false, kind: "error" }).label, "See AI review status");
  assert.equal(aiToggleView({ ...off, open: false, notice: "Changed." }).label, "See AI review status");
});

test("with one-click on the button says it sends, and names the provider", () => {
  const on = { oneClick: true, providerName: "OpenRouter" };
  assert.deepEqual(aiToggleView({ ...on, open: false }), {
    label: "Send for AI review",
    ariaLabel: "Send for AI review: sends this email to OpenRouter now",
    title: "Sends this email to OpenRouter now, without a preview",
    disabled: false,
  });
  // While a review runs the control is aria-disabled and says so, open or closed.
  for (const open of [true, false]) {
    assert.deepEqual(aiToggleView({ ...on, open, kind: "loading" }), {
      label: "AI review in progress",
      ariaLabel: null,
      title: null,
      disabled: true,
    });
  }
  // The other states stay as they are.
  assert.equal(aiToggleView({ ...on, open: true, kind: "success" }).label, "Hide AI review");
  assert.equal(aiToggleView({ ...on, open: false, kind: "success" }).label, "AI review ready");
  assert.equal(aiToggleView({ ...on, open: false, kind: "error" }).label, "See AI review status");
  assert.equal(aiToggleView({ ...on, open: false, kind: "canceled" }).label, "See AI review status");
});

test("the panel's retry control sends at once in one-click mode", () => {
  assert.equal(retryLabel({ kind: "success", oneClick: false }), "Start another AI review");
  assert.equal(retryLabel({ kind: "error", oneClick: false }), "Review data again");
  assert.equal(retryLabel({ kind: "", oneClick: false }), "Review data again");
  assert.equal(retryLabel({ kind: "success", oneClick: true }), "Start another AI review");
  assert.equal(retryLabel({ kind: "error", oneClick: true }), "Send for AI review");
  assert.equal(retryLabel({ kind: "canceled", oneClick: true }), "Send for AI review");
});

test("the popup's open button keeps its labels when one-click is off", () => {
  const off = { oneClick: false, providerName: "OpenRouter" };
  assert.equal(popupOpenView({ ...off }).label, "Review with AI");
  assert.equal(popupOpenView({ ...off, recovery: true }).label, "Review updated data");
  assert.equal(popupOpenView({ ...off, showOpinion: true }).label, "Start another AI review");
  assert.equal(popupOpenView({ ...off, loading: true }).disabled, false, "The preview flow keeps its own disabling.");
  assert.equal(popupOpenView({ ...off }).ariaLabel, null);
});

// extension/popup.html repeats the first paint before the script runs (see the comment at its top).
test("the popup's static AI button label is the one the first paint sets", async () => {
  const html = await readFile(new URL("../extension/popup.html", import.meta.url), "utf8");
  const label = html.match(/<button id="ai-open"[^>]*>([^<]*)<\/button>/u)?.[1];
  assert.equal(label, popupOpenView({}).label);
});

test("the popup's open button sends at once when one-click is on", () => {
  const on = { oneClick: true, providerName: "OpenAI" };
  assert.deepEqual(popupOpenView(on), {
    label: "Send for AI review",
    ariaLabel: "Send for AI review: sends this email to OpenAI now",
    title: "Sends this email to OpenAI now, without a preview",
    disabled: false,
  });
  assert.equal(popupOpenView({ ...on, recovery: true }).label, "Send for AI review");
  assert.equal(popupOpenView({ ...on, showOpinion: true }).label, "Start another AI review");
  assert.deepEqual(popupOpenView({ ...on, loading: true }), {
    label: "AI review in progress",
    ariaLabel: null,
    title: null,
    disabled: true,
  });
});

test("the sent-without-a-preview line names the provider and the option", () => {
  assert.deepEqual(sentNote("OpenRouter"), {
    text: "Sent to OpenRouter without a preview because “Send to the AI in one click” is on.",
    link: "Open AI settings",
  });
});

test("the confirmation states what is sent, where, who is billed, what is redacted, and that there is no preview", () => {
  const view = oneClickConfirmation({
    providerName: "OpenRouter",
    route: "OpenRouter → Azure (OpenAI GPT-6 Luna)",
  });
  assert.equal(view.prompt, "Send emails to OpenRouter without a preview?");
  assert.deepEqual(view.rows, [
    ["Sends", "The check summary, plus the subject, sender address and body text, which can include quoted replies."],
    ["To", "OpenRouter → Azure (OpenAI GPT-6 Luna). Billed to your OpenRouter account."],
    ["Redacted", "Labelled passwords and codes only; other secrets can remain."],
    [
      "Preview",
      "None. Each click sends at once, and each review may be billed. The panel shows what was sent afterwards.",
    ],
  ]);
  assert.equal(view.scope, "This covers any OpenRouter model. Changing the provider or disconnecting turns it off.");
  assert.equal(view.confirm, "Turn on one-click sending");
});

test("the copy keeps the product's voice", () => {
  const text =
    JSON.stringify(ONE_CLICK_COPY) + JSON.stringify(oneClickConfirmation({ providerName: "OpenRouter", route: "x" }));
  assert.doesNotMatch(text, /!|\bsimply\b|\bjust\b/u);
  assert.equal(ONE_CLICK_COPY.label, "Send to the AI in one click");
});

test("cancelling a pending review keeps no verdict, and a late answer is ignored", async () => {
  const { checkEffects, createCheck, reduceCheck } = await import("../src/session/check.js");
  const begun = reduceCheck(createCheck(), {
    type: "ai-begin",
    connectionId: "c1",
    requestId: "r1",
    includeEmail: true,
    startedAt: 5,
  });
  const canceled = reduceCheck(begun, { type: "ai-cancel", connectionId: "c1", requestId: "r1", text: "Canceled." });
  assert.deepEqual(canceled.ai, {
    kind: "canceled",
    connectionId: "c1",
    requestId: "r1",
    includeEmail: true,
    startedAt: 5,
    text: "Canceled.",
  });
  // The cancel message is sent by the caller; the reducer's own effect does not report an interruption.
  assert.equal(checkEffects(begun, canceled, { type: "ai-cancel" }).cancelAi, false);
  const late = reduceCheck(canceled, {
    type: "ai-finish",
    connectionId: "c1",
    requestId: "r1",
    opinion: { verdict: "low-risk", reason: "Late." },
  });
  assert.equal(late, canceled);
  // Only the pending request of the same connection can be cancelled.
  assert.equal(reduceCheck(begun, { type: "ai-cancel", connectionId: "c1", requestId: "other" }), begun);
  assert.equal(reduceCheck(canceled, { type: "ai-cancel", connectionId: "c1", requestId: "r1" }), canceled);
  // A new review can start after a cancel.
  assert.equal(
    reduceCheck(canceled, { type: "ai-begin", connectionId: "c1", requestId: "r2", includeEmail: true }).ai.kind,
    "loading",
  );
});

test("the address-route confirmation says nothing about billing or a cloud model", () => {
  const view = oneClickConfirmation({
    providerName: "Local model",
    route: "An app on this computer at http://127.0.0.1:11434 (qwen3:0.6b)",
    isAddressRoute: true,
  });
  assert.equal(view.prompt, "Send emails to Local model without a preview?");
  assert.deepEqual(view.rows.at(-1), [
    "Preview",
    "None. Each click sends at once. The panel shows what was sent afterwards.",
  ]);
  assert.equal(
    view.scope,
    "This covers any model on this server. Changing the address, the route or disconnecting turns it off.",
  );
  const text = JSON.stringify(view);
  assert.doesNotMatch(text, /billed/iu);
  assert.doesNotMatch(text, /any Local model model/u);
  assert.deepEqual(
    view.rows.find(([label]) => label === "To"),
    ["To", "An app on this computer at http://127.0.0.1:11434 (qwen3:0.6b)."],
  );
});

test("the cloud confirmation is unchanged when isAddressRoute is false", () => {
  const view = oneClickConfirmation({ providerName: "OpenAI", route: "OpenAI (GPT-6 Luna)", isAddressRoute: false });
  assert.match(view.scope, /^This covers any OpenAI model\./u);
});

test("the sent note falls back to the account when a record has no providerName", async () => {
  const { sentProviderName } = await import("../src/session/one-click.js");
  assert.equal(sentProviderName({ providerName: "Local model", account: "" }), "Local model");
  assert.equal(sentProviderName({ account: "OpenRouter" }), "OpenRouter");
});

test("keepOneClick turns off when an address route switches to a cloud model, and only then", () => {
  const own = { provider: "own", origin: "https://a.example" };
  const connection = (model, previousModel) => ({ provider: "own", origin: "https://a.example", model, previousModel });
  assert.equal(keepOneClick(own, connection("gpt-oss:cloud", "llama3")), false);
  assert.equal(keepOneClick(own, connection("qwen3-coder-cloud", "llama3")), false);
  assert.equal(keepOneClick(own, connection("mistral", "llama3")), true, "two local models keep it on");
  assert.equal(keepOneClick(own, connection("gpt-oss:cloud", "gpt-oss:cloud")), true, "no switch, no change");
  assert.equal(keepOneClick(own, { provider: "own", origin: "https://a.example" }), true, "no model given");
  const cloud = { provider: "openrouter" };
  assert.equal(keepOneClick(cloud, { provider: "openrouter", model: "x:cloud", previousModel: "y" }), true);
});

test("the confirmation carries the route's warnings once each, as plain text", () => {
  const warnings = ["Plain http: the email travels unencrypted on your network.", "w2", "w2"];
  const view = oneClickConfirmation({ providerName: "Own server", route: "r", isAddressRoute: true, warnings });
  assert.deepEqual(view.warnings, [warnings[0], "w2"]);
  assert.deepEqual(oneClickConfirmation({ providerName: "OpenAI", route: "r" }).warnings, []);
});
