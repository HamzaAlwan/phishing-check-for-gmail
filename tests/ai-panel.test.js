import assert from "node:assert/strict";
import test from "node:test";
import { aiPanelPhase, inlineAiView, noticeAfter, staleReply } from "../src/session/ai-panel.js";
import { AI_HEADERS_PENDING, AI_KINDS, createCheck, reduceCheck } from "../src/session/check.js";
import { consentRows } from "../src/ui/ai-disclosure.js";
import { aiToggleView } from "../src/session/one-click.js";
import { POPUP_COPY, emptyDraft, presentAi } from "../src/session/present.js";

const connection = { connectionId: "c", provider: "openrouter", model: "gpt-6-luna" };
const payload = { local: { label: "Suspicious" } };
const draft = { connectionId: "c", revision: "r", includeEmail: false, payload };
const opinion = { verdict: "uncertain", reason: "Not enough context.", evidence: [] };
const reviews = {
  loading: { kind: "loading", connectionId: "c", requestId: "q" },
  success: { kind: "success", connectionId: "c", requestId: "q", opinion },
  error: { kind: "error", connectionId: "c", requestId: "q", text: "The provider refused.", recovery: "settings" },
  canceled: { kind: "canceled", connectionId: "c", requestId: "q", text: "AI review canceled." },
};
const sent = { requestId: "q", payload, route: "OpenRouter", account: "OpenRouter", model: "Model" };
const NOTICE = "Could not open AI settings. Open Settings from the extension toolbar.";

// What the panel's paint showed before the view existed, for each phase (read from src/ui/inline-ai.js).
test("each phase shows what the panel showed before", () => {
  const open = { available: true, open: true, connection, localRisk: "Suspicious" };
  const closed = inlineAiView({ available: true, open: false, connection });
  assert.equal(closed.phase, "closed");
  assert.equal(closed.hidden, true);
  assert.equal(closed.showRetry, false);
  assert.equal(closed.showPreview, false);
  assert.equal(inlineAiView({ available: false, open: false }).phase, "unavailable");

  const ready = inlineAiView(open);
  assert.equal(ready.phase, "ready");
  assert.deepEqual(
    [ready.hidden, ready.feedbackKind, ready.feedbackText, ready.busy, ready.showOpinion, ready.showRetry],
    [false, "", "", false, false, true],
  );
  assert.equal(ready.retryLabel, "Review data again");
  assert.equal(ready.showRecovery, true);
  const readyNotice = inlineAiView({ ...open, notice: NOTICE });
  assert.deepEqual([readyNotice.feedbackKind, readyNotice.feedbackText], ["error", NOTICE]);

  const preview = inlineAiView({ ...open, draft, headerPending: true });
  assert.equal(preview.phase, "preview");
  assert.deepEqual(
    [preview.showPreview, preview.showRetry, preview.opinionLive, preview.sendDisabled, preview.sendStatus],
    [true, false, "off", true, AI_HEADERS_PENDING],
  );
  assert.equal(preview.sendLabel, "Send summary for AI review");
  assert.equal(preview.json, JSON.stringify(payload, null, 2));
  assert.equal(preview.consentRows.length > 0, true);
  assert.equal(
    inlineAiView({ ...open, draft: { ...draft, includeEmail: true } }).sendLabel,
    "Send email context for AI review",
  );

  const loading = inlineAiView({ ...open, review: reviews.loading, oneClick: true, sentReview: sent });
  assert.equal(loading.phase, "loading");
  assert.deepEqual(
    [loading.feedbackKind, loading.feedbackText, loading.busy, loading.showStop, loading.showRetry],
    ["loading", POPUP_COPY.aiWaiting, true, true, false],
  );
  assert.equal(loading.showSentInspect, false);

  const success = inlineAiView({ ...open, review: reviews.success, oneClick: true });
  assert.equal(success.phase, "success");
  assert.deepEqual(
    [success.showOpinion, success.showRetry, success.retryLabel],
    [true, true, "Start another AI review"],
  );
  assert.equal(success.opinion.verdict, "uncertain");
  assert.equal(
    inlineAiView({ ...open, review: { ...reviews.success, opinion: { ...opinion, verdict: "low-risk" } } }).opinion
      .note,
    POPUP_COPY.aiKeepsWarnings,
  );

  const error = inlineAiView({ ...open, review: reviews.error, sentReview: sent });
  assert.equal(error.phase, "error");
  assert.deepEqual(
    [error.feedbackKind, error.feedbackText, error.showSettings, error.showSummaryOnly, error.showSentSettings],
    ["error", "The provider refused.", true, false, false],
  );
  assert.equal(inlineAiView({ ...open, review: { ...reviews.error, recovery: "summary" } }).showSummaryOnly, true);

  const canceled = inlineAiView({ ...open, review: reviews.canceled, oneClick: true });
  assert.equal(canceled.phase, "canceled");
  assert.deepEqual([canceled.feedbackKind, canceled.feedbackText], ["canceled", "AI review canceled."]);
  assert.equal(canceled.retryLabel, "Send for AI review");
  // A preview over an earlier opinion keeps that opinion, quietly.
  const over = inlineAiView({ ...open, draft, review: reviews.success });
  assert.deepEqual(
    [over.phase, over.showOpinion, over.opinion.previous, over.opinionLive],
    ["preview", true, true, "off"],
  );
});

test("the panel's view holds for every combination of its inputs", () => {
  for (const open of [false, true])
    for (const withDraft of [false, true])
      for (const kind of [...AI_KINDS, undefined])
        for (const notice of ["", NOTICE])
          for (const headerPending of [false, true])
            for (const oneClick of [false, true]) {
              const input = {
                available: true,
                open,
                connection,
                draft: withDraft ? draft : null,
                review: kind ? reviews[kind] : null,
                notice,
                headerPending,
                oneClick,
                sentReview: oneClick ? sent : null,
              };
              const view = inlineAiView(input);
              const name = JSON.stringify({ open, withDraft, kind, notice, headerPending, oneClick });
              assert.ok(!(view.busy && view.feedbackKind === "error"), name);
              assert.equal(view.phase, aiPanelPhase({ ...input, kind }), name);
              if (view.phase === "loading") {
                assert.equal(view.feedbackKind, "loading", name);
                assert.equal(view.busy, true, name);
                assert.equal(view.showStop, oneClick, name);
                assert.equal(
                  view.feedbackText,
                  notice ? `${POPUP_COPY.aiWaiting} ${notice}` : POPUP_COPY.aiWaiting,
                  name,
                );
              } else assert.equal(view.showStop, false, name);
              if (view.phase === "loading" || view.phase === "preview") assert.equal(view.showRetry, false, name);
              if (view.phase === "preview") assert.equal(view.opinionLive, "off", name);
            }
});

test("every review kind gives a defined view", () => {
  const defined = (view, name) => {
    for (const [key, value] of Object.entries(view)) {
      if (/^(show|hidden|busy|phase|feedbackKind|label|disabled|badge|openDisabled|sendDisabled)/u.test(key))
        assert.notEqual(value, undefined, `${name}: ${key}`);
    }
  };
  const message = { id: "m", revision: "r", result: { status: "checked", label: "Suspicious" } };
  for (const kind of [...AI_KINDS, "a-future-kind"]) {
    const review = { ...reviews.error, ...reviews[kind], kind };
    const phase = aiPanelPhase({ available: true, open: true, draft: null, kind });
    assert.ok(["loading", "success", "error", "canceled", "ready"].includes(phase), kind);
    defined(inlineAiView({ available: true, open: true, connection, review }), `inline ${kind}`);
    const view = inlineAiView({ available: true, open: true, connection, review });
    defined(
      aiToggleView({ open: false, kind: view.reviewKind, oneClick: true, providerName: "OpenRouter" }),
      `toggle ${kind}`,
    );
    defined(
      presentAi({
        message: { ...message, ai: review },
        setup: "ready",
        connectionId: "c",
        providerLabel: "OpenRouter",
        modelLabel: "Model",
        accountName: "OpenRouter",
        routeLabel: "OpenRouter",
        draft: emptyDraft(),
      }),
      `popup ${kind}`,
    );
  }
});

test("a review that ends shows its own text, and the header-pending notice ends with the header check", () => {
  const begun = reduceCheck(createCheck(), { type: "ai-begin", connectionId: "c", requestId: "q" });
  const finish = { type: "ai-finish", connectionId: "c", requestId: "q", text: "Refused." };
  assert.equal(noticeAfter(NOTICE, begun, reduceCheck(begun, finish), finish), "");
  const cancel = { type: "ai-cancel", connectionId: "c", requestId: "q", text: "Canceled." };
  assert.equal(noticeAfter(NOTICE, begun, reduceCheck(begun, cancel), cancel), "");
  const fetching = reduceCheck(createCheck(), { type: "header-begin", id: "h" });
  const result = { type: "header-result", id: "h", status: { kind: "success", text: "Headers retrieved." } };
  const done = reduceCheck(fetching, result);
  assert.equal(noticeAfter(AI_HEADERS_PENDING, fetching, done, result), "");
  // Other notices stay when the header check ends, and the pending notice stays while it runs.
  assert.equal(noticeAfter(NOTICE, fetching, done, result), NOTICE);
});

test("a refused popup send says busy only for a review on the request's own connection", () => {
  const request = { id: "m", requestId: "new", connectionId: "c" };
  const stale = { type: "ai-stale", id: "m", requestId: "new" };
  assert.deepEqual(staleReply(request, { ai: reviews.loading }), { ...stale, reason: "busy" });
  assert.deepEqual(staleReply(request, { ai: reviews.loading, notice: NOTICE }), { ...stale, reason: "busy" });
  // A review on another connection is not the one the popup asked for: the message changed.
  assert.deepEqual(staleReply(request, { ai: { ...reviews.loading, connectionId: "old" } }), stale);
  for (const kind of ["success", "error", "canceled"])
    assert.deepEqual(staleReply(request, { ai: reviews[kind] }), stale);
  assert.deepEqual(staleReply(request), stale);
  assert.deepEqual(staleReply(request, { ai: null, notice: NOTICE }), { ...stale, notice: NOTICE });
});

test("consentRows: an address route has no billing sentence, a cloud route keeps it", () => {
  const local = consentRows({ includeEmail: false, route: "An app on this computer (qwen3:0.6b)", account: "" });
  assert.equal(local.find(([label]) => label === "To")[1], "An app on this computer (qwen3:0.6b).");
  const cloud = consentRows({ includeEmail: false, route: "OpenAI (GPT-6 Luna)", account: "OpenAI" });
  assert.equal(cloud.find(([label]) => label === "To")[1], "OpenAI (GPT-6 Luna). Billed to your OpenAI account.");
});

const addressOpen = { available: true, open: true, draft, localRisk: "Suspicious" };
const rowsFor = (connectionFields) => inlineAiView({ ...addressOpen, connection: connectionFields }).consentRows;
const HOST_PATTERN = /127\.0\.0\.1|localhost|example\.(?:com|org)|:\d{2,5}\b|https?:\/\//u;

test("the panel names an app on this computer for the Local model route, with no address and no billing", () => {
  const rows = rowsFor({ connectionId: "c", provider: "local", model: "qwen3:0.6b", transport: "this-computer" });
  assert.deepEqual(
    rows.find(([label]) => label === "To"),
    ["To", "An app on this computer (qwen3:0.6b)."],
  );
  assert.doesNotMatch(JSON.stringify(rows), /Billed/u);
  assert.doesNotMatch(JSON.stringify(rows), HOST_PATTERN);
});

test("the panel never shows a host for an own server, over https or plain http", () => {
  for (const transport of ["https", "plain-http"]) {
    const view = inlineAiView({
      ...addressOpen,
      connection: { connectionId: "c", provider: "own", model: "my-model", transport },
    });
    assert.deepEqual(
      view.consentRows.find(([label]) => label === "To"),
      ["To", `Your own server (my-model), over ${transport === "https" ? "https" : "plain http"}.`],
    );
    assert.doesNotMatch(JSON.stringify(view), HOST_PATTERN);
    assert.doesNotMatch(JSON.stringify(view.consentRows), /Billed/u);
  }
});

test("the panel carries the plain-http warning and hides an empty privacy line", () => {
  const plain = inlineAiView({
    ...addressOpen,
    connection: { connectionId: "c", provider: "own", model: "m", transport: "plain-http" },
  });
  assert.deepEqual(plain.routeNotes, ["Plain http: the email travels unencrypted on your network."]);
  const https = inlineAiView({
    ...addressOpen,
    connection: { connectionId: "c", provider: "own", model: "m", transport: "https" },
  });
  assert.deepEqual(https.routeNotes, []);
});

test("the panel keeps the cloud rows unchanged", () => {
  const rows = rowsFor({ connectionId: "c", provider: "openai", model: "gpt-6-luna" });
  assert.equal(rows.find(([label]) => label === "To")[1], "OpenAI (GPT-6 Luna). Billed to your OpenAI account.");
});

test("the preview route line has no billing for an address route", () => {
  const ai = presentAi({
    message: { result: { label: "Suspicious" } },
    setup: "ready",
    connectionId: "c",
    providerLabel: "Local model",
    modelLabel: "qwen3:0.6b",
    accountName: "",
    routeLabel: "An app on this computer at http://127.0.0.1:11434 (qwen3:0.6b)",
    draft: { ...emptyDraft(), review: true },
    payloadText: "{}",
  });
  assert.doesNotMatch(ai.route, /Billed/u);
});

test("the panel notes hold warnings only, never a cloud provider's privacy sentence", () => {
  const notesFor = (fields) =>
    inlineAiView({ ...addressOpen, connection: { connectionId: "c", ...fields } }).routeNotes;
  assert.deepEqual(notesFor({ provider: "openai", model: "gpt-6-luna" }), []);
  assert.deepEqual(notesFor({ provider: "anthropic", model: "claude-haiku-5.5" }), []);
  assert.deepEqual(notesFor({ provider: "openrouter", model: "gpt-6-luna" }), []);
  assert.deepEqual(notesFor({ provider: "local", model: "qwen3:0.6b", transport: "this-computer" }), []);
  assert.deepEqual(notesFor({ provider: "own", model: "m", transport: "plain-http" }), [
    "Plain http: the email travels unencrypted on your network.",
  ]);
  assert.deepEqual(notesFor({ provider: "local", model: "gpt-oss:cloud", transport: "this-computer" }), [
    "This model runs on ollama.com, so the email leaves this computer.",
  ]);
});

test("the popup preview carries the route warnings, deduplicated, and none for a cloud route", () => {
  const previewFor = (routeNotes) =>
    presentAi({
      message: { result: { label: "Suspicious" } },
      setup: "ready",
      connectionId: "c",
      providerLabel: "Own server",
      modelLabel: "m",
      accountName: "",
      routeLabel: "An app at http://srv (m)",
      routeNotes,
      draft: { ...emptyDraft(), review: true },
      payloadText: "{}",
    });
  assert.deepEqual(previewFor(["a", "a", "b"]).routeNotes, ["a", "b"]);
  assert.deepEqual(previewFor(undefined).routeNotes, []);
});
