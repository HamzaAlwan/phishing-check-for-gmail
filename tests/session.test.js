import assert from "node:assert/strict";
import test from "node:test";
import {
  IMPORT_COPY,
  POPUP_COPY,
  POPUP_STAGES,
  aiPhase,
  chooseSelection,
  createImportSession,
  draftMatches,
  emptyDraft,
  importChrome,
  popupStage,
  presentAi,
  presentLocal,
  presentPopup,
  reconcileDraft,
  reduceDraft,
  reduceImport,
  retainDraft,
} from "../src/session/present.js";

const checked = {
  id: "a",
  revision: "1",
  result: { status: "checked" },
  canImport: true,
  canCheck: true,
  senderName: "Ada",
};

test("a live inbox with no open message asks for one, and a dropped popup says to reopen it", () => {
  const ai = presentAi({
    message: undefined,
    setup: "ready",
    connectionId: null,
    providerLabel: null,
    modelLabel: "",
    accountName: "",
    routeLabel: "",
    draft: emptyDraft(),
  });
  assert.equal(
    presentPopup({ connection: "live", messages: [], mode: "manual", selectedId: "", ai }).emptyText,
    POPUP_COPY.idle,
  );
  assert.equal(
    presentPopup({ connection: "looking", messages: [], mode: "manual", selectedId: "", ai }).emptyText,
    POPUP_COPY.looking,
  );
  const lost = presentPopup({ connection: "lost", messages: [checked], mode: "manual", selectedId: "a", ai });
  assert.equal(lost.emptyText, POPUP_COPY.lost);
  assert.equal(lost.localHidden, true);
  assert.equal(lost.ai.panelHidden, true);
});

test("the popup has one stage for each connection, and only stages without a report offer the Gmail tab", () => {
  const ai = presentAi({
    message: undefined,
    setup: "ready",
    connectionId: null,
    providerLabel: null,
    modelLabel: "",
    accountName: "",
    routeLabel: "",
    draft: emptyDraft(),
  });
  const rows = [
    // connection, messages, stage, empty text, offer the Gmail tab
    ["looking", [], "looking", POPUP_COPY.looking, false],
    ["looking", [checked], "looking", POPUP_COPY.looking, false],
    ["idle", [], "idle", POPUP_COPY.idle, true],
    ["lost", [], "lost", POPUP_COPY.lost, true],
    ["lost", [checked], "lost", POPUP_COPY.lost, true],
    ["live", [], "empty", POPUP_COPY.idle, true],
    ["live", [checked], "report", "", false],
  ];
  assert.deepEqual(POPUP_STAGES, ["looking", "idle", "lost", "empty", "report"]);
  for (const [connection, messages, stage, text, offer] of rows) {
    const view = presentPopup({ connection, messages, mode: "manual", selectedId: "a", ai });
    assert.deepEqual(
      [view.stage, view.emptyText, view.emptyHidden, view.offerGmail, view.localHidden],
      [stage, text, stage === "report", offer, stage !== "report"],
      connection + " with " + messages.length,
    );
    assert.equal(popupStage(connection, messages), stage);
    assert.ok(!(view.offerGmail && !view.localHidden), "never the Gmail button beside a report");
  }
});

test("thread selection follows a newly published check and then stays with the picker", () => {
  const messages = [checked, { ...checked, id: "b", senderName: "Bea" }];
  assert.deepEqual(chooseSelection(messages, "b", { id: "a", latest: undefined }), { id: "b", latest: "b" });
  assert.deepEqual(chooseSelection(messages, "b", { id: "a", latest: "b" }), { id: "a", latest: "b" });
  const view = presentPopup({
    connection: "live",
    messages,
    mode: "manual",
    selectedId: "b",
    ai: presentAi({
      message: messages[1],
      setup: "ready",
      connectionId: null,
      providerLabel: null,
      modelLabel: "",
      accountName: "",
      routeLabel: "",
      draft: emptyDraft(),
    }),
  });
  assert.deepEqual(
    view.options.map(({ label }) => label),
    ["1 · Not checked · Ada", "2 · Not checked · Bea"],
  );
  assert.equal(view.senderHidden, true);
});

test("an unchecked message explains manual and automatic differently, and a header check locks its button", () => {
  assert.equal(presentLocal({ canCheck: true }, "manual").note, "");
  assert.equal(presentLocal({ canCheck: true }, "manual").showScan, true);
  assert.equal(presentLocal({ canCheck: false }, "manual").note, POPUP_COPY.manual);
  assert.equal(presentLocal({ canCheck: false }, "automatic").note, POPUP_COPY.waiting);
  assert.equal(presentLocal(checked, "manual").note, "");
  const running = presentLocal({ ...checked, headerStatus: { kind: "loading", text: "Checking headers…" } }, "manual");
  assert.equal(running.checkDisabled, true);
  assert.equal(running.showImport, false, "paste import waits for a failed header check");
  assert.equal(presentLocal({ ...checked, headerStatus: { kind: "error", text: "x" } }, "manual").showImport, true);
  assert.equal(running.feedbackText, "Checking headers…");
  assert.equal(running.showHeaderMark, true);
  assert.equal(running.headerMarkKind, "loading");
  const done = presentLocal({ ...checked, headerStatus: { kind: "success", text: "Headers checked." } }, "manual");
  assert.equal(done.showHeaderMark, false);
  assert.equal(done.checkDisabled, true);
  assert.equal(done.headerMarkKind, "success");
  assert.equal(done.feedbackText, "Headers checked.");
});

test("the AI panel is one phase: setup, preview, in-flight, opinion, or failure", () => {
  const base = {
    setup: "ready",
    connectionId: "c1",
    providerLabel: "OpenRouter direct",
    modelLabel: "Claude Haiku 5.5",
    accountName: "OpenRouter",
    routeLabel: "OpenRouter → Amazon Bedrock or Google Vertex (Anthropic Claude Haiku 5.5)",
  };
  const off = presentAi({ ...base, message: checked, connectionId: null, providerLabel: null, draft: emptyDraft() });
  assert.equal(off.badge, "Off");
  assert.equal(off.showSetup, true);
  assert.equal(off.showOpen, false);

  const review = { id: "a", revision: "1", connectionId: "c1" };
  const open = presentAi({ ...base, message: checked, draft: { ...emptyDraft(), review }, payloadText: "{}" });
  assert.equal(open.showOpen, false);
  assert.equal(open.showPreview, true);
  assert.match(
    open.route,
    /^OpenRouter → Amazon Bedrock or Google Vertex \(Anthropic Claude Haiku 5\.5\)\. Billed to your/u,
  );
  // The local excerpt preview was removed: no view field or draft field refers to it.
  const excerptKeys = (object) => Object.keys(object).filter((key) => /excerpt/iu.test(key));
  assert.deepEqual(excerptKeys(open), []);
  assert.deepEqual(excerptKeys(emptyDraft()), []);
  assert.equal(POPUP_COPY.excerptTruncated, undefined);

  const sending = presentAi({
    ...base,
    message: { ...checked, ai: { kind: "loading", connectionId: "c1", requestId: "r1" } },
    draft: { ...emptyDraft(), submitting: { ...review, requestId: "r1" } },
  });
  assert.equal(sending.badge, "Reviewing…");
  assert.equal(sending.feedbackText, POPUP_COPY.aiWaiting);
  assert.equal(sending.openDisabled, true);
  assert.equal(sending.showOpinion, false);

  const reviewed = presentAi({
    ...base,
    message: {
      ...checked,
      ai: {
        kind: "success",
        connectionId: "c1",
        requestId: "r1",
        opinion: { verdict: "uncertain", reason: "Limited evidence." },
      },
    },
    draft: emptyDraft(),
  });
  assert.equal(reviewed.badge, "Reviewed");
  assert.equal(reviewed.verdict, "uncertain");
  assert.equal(reviewed.showOpen, true);
  // A review stored before 3.9 has no evidence list: the popup gets an empty one.
  assert.deepEqual(reviewed.evidence, []);
  assert.deepEqual(sending.evidence, []);

  const tagged = presentAi({
    ...base,
    message: {
      ...checked,
      ai: {
        kind: "success",
        connectionId: "c1",
        requestId: "r2",
        opinion: { verdict: "suspicious", reason: "Odd link.", evidence: ["link-destination", "request-wording"] },
      },
    },
    draft: emptyDraft(),
  });
  assert.deepEqual(tagged.evidence, ["link-destination", "request-wording"]);
});

test("a preview closes when the message or connection no longer matches, and an echoed request stops looking local", () => {
  const review = { id: "a", revision: "1", connectionId: "c1" };
  const draft = { ...emptyDraft(), review, submitting: { ...review, requestId: "r1" } };
  const stale = reconcileDraft({ ...checked, revision: "2" }, draft, "c1");
  assert.equal(stale.review, null);
  const echoed = reconcileDraft({ ...checked, ai: { requestId: "r1" } }, draft, "c1");
  assert.equal(echoed.submitting, null);
  assert.ok(echoed.review);
  assert.deepEqual(Object.keys(echoed), Object.keys(emptyDraft()));
  assert.equal(retainDraft(draft, { connectionId: "c1" }, { connectionId: "c1" }), draft);
  const replaced = retainDraft(draft, { connectionId: "c1" }, { connectionId: "c2" });
  assert.deepEqual(replaced, { ...emptyDraft(), submitting: draft.submitting });
  assert.equal(draftMatches(checked, review, "c1"), true);
});

test("header import walks connecting, review, confirm, apply, and ignores a disconnect after the end", () => {
  let session = createImportSession();
  assert.equal(importChrome(session).fieldsDisabled, true);
  session = reduceImport(session, { type: "ready", senderName: "Ada" });
  assert.equal(importChrome(session).senderText, "Selected message from Ada");
  session = reduceImport(session, { type: "inspect" });
  assert.equal(importChrome(session).status, IMPORT_COPY.reviewing);
  session = reduceImport(session, { type: "preview", headers: { binding: "weak", methods: [] } });
  assert.equal(importChrome(session).applyDisabled, true);
  assert.equal(reduceImport(session, { type: "commit" }), session);
  session = reduceImport(session, { type: "confirm", checked: true });
  session = reduceImport(session, { type: "commit" });
  assert.equal(session.name, "applying");
  session = reduceImport(session, { type: "done" });
  assert.equal(importChrome(session).status, IMPORT_COPY.done);
  assert.equal(reduceImport(session, { type: "lost" }).name, "done");
});

test("a retryable import error can be reviewed again, and a terminal error yields to a dropped message", () => {
  let session = reduceImport(createImportSession(), { type: "ready", senderName: "" });
  session = reduceImport(session, { type: "error", message: "Paste the message source from Gmail.", terminal: false });
  assert.equal(importChrome(session).formHidden, false);
  assert.equal(importChrome(session).fieldsDisabled, false);
  session = reduceImport(session, { type: "inspect" });
  session = reduceImport(session, { type: "error", message: "Gone", terminal: true });
  assert.equal(importChrome(session).formHidden, true);
  assert.equal(reduceImport(session, { type: "lost" }).name, "lost");
  assert.equal(importChrome(reduceImport(createImportSession(), { type: "cancel" })).status, IMPORT_COPY.canceled);
});

test("the picker shows number, verdict and sender, and an unchosen thread opens on its worst warning", () => {
  const messages = [
    {
      ...checked,
      id: "a",
      senderName: "Ada",
      result: { status: "checked", label: "Safe", score: 0, findings: [], coverage: [] },
    },
    {
      ...checked,
      id: "b",
      senderName: "PayPal Support",
      result: { status: "checked", label: "Likely phishing", score: 90, findings: [], coverage: [] },
    },
    {
      ...checked,
      id: "c",
      senderName: "Cy",
      result: { status: "checked", label: "Suspicious", score: 30, findings: [], coverage: [] },
    },
  ];
  const ai = presentAi({
    message: undefined,
    setup: "ready",
    connectionId: null,
    providerLabel: null,
    modelLabel: "",
    accountName: "",
    routeLabel: "",
    draft: emptyDraft(),
  });
  const view = presentPopup({ connection: "live", messages, mode: "automatic", selectedId: "b", ai });
  assert.deepEqual(
    view.options.map(({ label }) => label),
    ["1 · No strong signs · Ada", "2 · Likely phishing · PayPal Support", "3 · Suspicious · Cy"],
  );
  assert.equal(chooseSelection(messages, undefined, { id: "", latest: undefined }).id, "b");
  assert.equal(chooseSelection(messages, undefined, { id: "a", latest: undefined, locked: true }).id, "a");
  const quiet = messages.map((message) => ({ ...message, result: messages[0].result }));
  assert.equal(
    chooseSelection(quiet, undefined, { id: "", latest: undefined }).id,
    "c",
    "no warning: the last message, as before",
  );
});

const aiBase = {
  setup: "ready",
  connectionId: "c1",
  providerLabel: "OpenRouter",
  modelLabel: "GPT-6 Luna",
  accountName: "OpenRouter",
  routeLabel: "OpenRouter",
};
const failed = { kind: "error", connectionId: "c1", requestId: "r0", text: "Blocked.", recovery: "summary" };

test("the popup's AI phase is the first that applies, in the design's order", () => {
  const review = { id: "a", revision: "1", connectionId: "c1" };
  const submitting = { ...review, requestId: "r1" };
  const phase = (input) => aiPhase({ ...aiBase, draft: emptyDraft(), ...input });
  const cases = [
    ["hidden", { message: { ...checked, result: null } }],
    ["setup", { message: checked, connectionId: null, providerLabel: null }],
    ["preview", { message: checked, draft: { ...emptyDraft(), review } }],
    ["submitting", { message: checked, draft: { ...emptyDraft(), submitting } }],
    ["loading", { message: { ...checked, ai: { kind: "loading", connectionId: "c1", requestId: "r1" } } }],
    ["recovery", { message: checked, recovery: POPUP_COPY.aiStale }],
    ["interrupted", { message: { ...checked, aiInterrupted: { requestId: "r1", includeEmail: true } } }],
    [
      "success",
      {
        message: {
          ...checked,
          ai: { kind: "success", connectionId: "c1", requestId: "r1", opinion: { verdict: "uncertain", reason: "x" } },
        },
      },
    ],
    ["error", { message: { ...checked, ai: failed } }],
    ["canceled", { message: { ...checked, ai: { ...failed, kind: "canceled" } } }],
    ["ready", { message: checked }],
    // The overlaps the order decides.
    [
      "recovery",
      {
        message: {
          ...checked,
          ai: { kind: "success", connectionId: "c1", requestId: "r1", opinion: { verdict: "uncertain", reason: "x" } },
        },
        recovery: "x",
      },
    ],
    [
      "preview",
      {
        message: {
          ...checked,
          ai: { kind: "success", connectionId: "c1", requestId: "r1", opinion: { verdict: "uncertain", reason: "x" } },
        },
        draft: { ...emptyDraft(), review },
      },
    ],
    ["submitting", { message: { ...checked, ai: failed }, draft: { ...emptyDraft(), submitting } }],
    ["ready", { message: { ...checked, ai: { ...failed, connectionId: "old" } } }],
  ];
  for (const [expected, input] of cases) assert.equal(phase(input), expected, JSON.stringify(input));
  // presentAi carries the same phase.
  for (const [expected, input] of cases)
    assert.equal(presentAi({ ...aiBase, draft: emptyDraft(), ...input }).phase, expected);
});

test("the popup's draft moves only along legal events", () => {
  const message = { ...checked, aiPayload: {} };
  const review = { id: "a", revision: "1", connectionId: "c1" };
  let draft = emptyDraft();
  draft = reduceDraft(draft, { type: "open-preview", review });
  assert.deepEqual(draft.review, review);
  draft = reduceDraft(draft, { type: "email-requested", requestId: "e1" });
  assert.equal(draft.emailRequestId, "e1");
  draft = reduceDraft(draft, {
    type: "email-arrived",
    id: "a",
    revision: "1",
    requestId: "e1",
    email: { subject: "Hi" },
  });
  assert.deepEqual(draft.email, { subject: "Hi" });
  const request = { ...review, requestId: "r1" };
  draft = reduceDraft(draft, { type: "send", request });
  assert.deepEqual(draft, { ...emptyDraft(), submitting: request });
  const echoed = reduceDraft(draft, {
    type: "reconcile",
    message: { ...message, ai: { requestId: "r1" } },
    connectionId: "c1",
  });
  assert.deepEqual(echoed, emptyDraft());

  const submitting = draft;
  const preview = { ...emptyDraft(), review, emailRequestId: "e1" };
  const illegal = [
    [submitting, { type: "open-preview", review }],
    [submitting, { type: "send", request: { ...request, requestId: "r2" } }],
    [submitting, { type: "email-requested", requestId: "e2" }],
    [submitting, { type: "cancel" }],
    [submitting, { type: "busy", requestId: "other" }],
    [submitting, { type: "stale", requestId: "other" }],
    [emptyDraft(), { type: "send-failed" }],
    [emptyDraft(), { type: "email-requested", requestId: "e2" }],
    [emptyDraft(), { type: "email-unsent" }],
    [emptyDraft(), { type: "stale" }],
    [emptyDraft(), { type: "busy", requestId: "r1" }],
    [emptyDraft(), { type: "tab-lost" }],
    [emptyDraft(), { type: "settings-unreadable" }],
    [preview, { type: "email-arrived", id: "a", revision: "1", requestId: "other", email: {} }],
    [preview, { type: "email-arrived", id: "a", revision: "2", requestId: "e1", email: {} }],
    [preview, { type: "reconcile", message, connectionId: "c1" }],
    [submitting, { type: "reconcile", message, connectionId: "c1" }],
    [submitting, { type: "connection-changed", previous: { connectionId: "c1" }, next: { connectionId: "c1" } }],
    [preview, { type: "unknown" }],
  ];
  for (const [before, event] of illegal) assert.equal(reduceDraft(before, event), before, JSON.stringify(event));
  assert.deepEqual(reduceDraft(preview, { type: "cancel" }), emptyDraft());
  assert.deepEqual(reduceDraft(preview, { type: "email-unsent" }), { ...preview, emailRequestId: null });
  assert.deepEqual(reduceDraft(submitting, { type: "send-failed" }), emptyDraft());
  assert.deepEqual(reduceDraft(submitting, { type: "stale", requestId: "r1" }), emptyDraft());
  assert.deepEqual(reduceDraft(preview, { type: "stale", requestId: "e1" }), emptyDraft());
  assert.deepEqual(reduceDraft(preview, { type: "tab-lost" }), emptyDraft());
  assert.deepEqual(
    reduceDraft(submitting, {
      type: "connection-changed",
      previous: { connectionId: "c1" },
      next: { connectionId: "c2" },
    }),
    submitting,
  );
  assert.deepEqual(
    reduceDraft(preview, {
      type: "connection-changed",
      previous: { connectionId: "c1" },
      next: { connectionId: "c2" },
    }),
    emptyDraft(),
  );
});

test("a busy reply only ends submitting", () => {
  const request = { id: "a", revision: "1", connectionId: "c1", requestId: "r1" };
  const submitting = { ...emptyDraft(), submitting: request };
  const next = reduceDraft(submitting, { type: "busy", requestId: "r1" });
  assert.deepEqual(next, emptyDraft());
  // With no recovery text, the running review shows.
  const message = { ...checked, ai: { kind: "loading", connectionId: "c1", requestId: "other" } };
  const view = presentAi({ ...aiBase, message, draft: next });
  assert.equal(view.phase, "loading");
  assert.equal(view.feedbackText, POPUP_COPY.aiWaiting);
});

test("recovery buttons follow the current connection", () => {
  const current = presentAi({ ...aiBase, message: { ...checked, ai: failed }, draft: emptyDraft() });
  assert.deepEqual([current.showSummaryOnly, current.showRecoverySettings], [true, false]);
  const settings = presentAi({
    ...aiBase,
    message: { ...checked, ai: { ...failed, recovery: "settings" } },
    draft: emptyDraft(),
  });
  assert.deepEqual([settings.showSummaryOnly, settings.showRecoverySettings], [false, true]);
  for (const ai of [
    { ...failed, connectionId: "old" },
    { ...failed, connectionId: "old", recovery: "settings" },
  ]) {
    const old = presentAi({ ...aiBase, message: { ...checked, ai }, draft: emptyDraft() });
    assert.deepEqual([old.showSummaryOnly, old.showRecoverySettings, old.feedbackText], [false, false, ""]);
  }
  const request = { id: "a", revision: "1", connectionId: "c1", requestId: "r1" };
  const sending = presentAi({
    ...aiBase,
    message: { ...checked, ai: failed },
    draft: { ...emptyDraft(), submitting: request },
  });
  assert.equal(sending.phase, "submitting");
  assert.deepEqual([sending.showSummaryOnly, sending.showRecoverySettings], [false, false]);
});

test("an unconfirmed weak import answered with an error leaves Importing headers… for the paste field", () => {
  let session = reduceImport(createImportSession(), { type: "ready", senderName: "Ada" });
  session = reduceImport(session, { type: "inspect" });
  session = reduceImport(session, { type: "preview", headers: { binding: "weak", methods: [] } });
  session = reduceImport(session, { type: "confirm", checked: true });
  session = reduceImport(session, { type: "commit" });
  assert.equal(importChrome(session).status, IMPORT_COPY.applying);
  // The Gmail tab's reply to a hold (src/content.js).
  session = reduceImport(session, { type: "error", message: IMPORT_COPY.confirm, terminal: false });
  const view = importChrome(session);
  assert.deepEqual(
    [session.name, session.terminal, view.formHidden, view.fieldsDisabled, view.closeVisible],
    ["rejected", false, false, false, false],
  );
  assert.equal(IMPORT_COPY.confirm, "Tick the box above to import.");
});

test("REVIEW_COPY.stopped and the failure text for a missing worker reply", async () => {
  const { REVIEW_COPY, reviewFailureText } = await import("../src/session/review.js");
  assert.equal(REVIEW_COPY.stopped, "The review stopped before the model answered. Try again.");
  const base = { response: null, isContextLost: false, isAddressRoute: true, fallback: "failed", blocked: "reload" };
  assert.equal(reviewFailureText(base), REVIEW_COPY.stopped);
  assert.equal(reviewFailureText({ ...base, isAddressRoute: false }), "failed");
  assert.equal(reviewFailureText({ ...base, isContextLost: true }), "reload");
  assert.equal(reviewFailureText({ ...base, response: { error: "Boom" } }), "Boom");
});

test("only a missing reply says the review stopped; an empty reply keeps the generic failure", async () => {
  const { REVIEW_COPY, reviewFailureText } = await import("../src/session/review.js");
  const base = { isContextLost: false, isAddressRoute: true, fallback: "failed", blocked: "reload" };
  assert.equal(reviewFailureText({ ...base, response: undefined }), REVIEW_COPY.stopped);
  assert.equal(reviewFailureText({ ...base, response: {} }), "failed");
});
