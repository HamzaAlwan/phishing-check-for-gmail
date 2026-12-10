import assert from "node:assert/strict";
import test from "node:test";
import {
  AI_LINKS,
  ONE_CLICK_STEPS,
  PREFERENCE_COPY,
  PREFERENCE_PHASES,
  TRUST_RESET,
  TRUST_UNAVAILABLE,
  TRUSTED_PHASES,
  presentAiForm,
  presentAiLink,
  presentKeyStatus,
  presentOneClick,
  presentPreferences,
  presentTrusted,
  settleOneClick,
} from "../src/session/settings.js";

test("presentPreferences: each autosave phase gives its own fields state and message", () => {
  const error = "Could not save the sensitivity. The saved value is shown. Try again.";
  const rows = [
    // phase, message, pending, fields disabled, shown message
    ["loading", "", 0, true, ""],
    ["load-failed", "", 0, true, PREFERENCE_COPY.loadFailed],
    ["ready", "", 0, false, ""],
    ["ready", error, 0, false, error],
    ["saving", "", 1, false, ""],
    ["saved", "", 0, false, PREFERENCE_COPY.saved],
    ["saved", "", 1, false, ""],
    ["saved", "", 2, false, ""],
  ];
  assert.deepEqual([...new Set(rows.map(([name]) => name))], PREFERENCE_PHASES);
  for (const [name, message, pending, fieldsDisabled, shown] of rows) {
    const view = presentPreferences({ name, message, pending, mode: "manual", suspicious: 25, likely: 65 });
    assert.deepEqual([view.fieldsDisabled, view.message], [fieldsDisabled, shown], `${name} pending=${pending}`);
  }
  assert.throws(() => presentPreferences({ name: "failed", mode: "manual" }), /Unknown preferences phase/u);
});

test("presentPreferences: Settings saved. never shows while a save is pending", () => {
  for (const name of PREFERENCE_PHASES) {
    for (const pending of [1, 3]) {
      const view = presentPreferences({ name, message: "", pending, mode: "manual", suspicious: 25, likely: 65 });
      assert.notEqual(view.message, PREFERENCE_COPY.saved, `${name} pending=${pending}`);
    }
  }
});

test("presentAiLink: one link value gives the connection line, the form's availability and its data-state", () => {
  const rows = [
    // link, context, label, available, state
    ["checking", {}, "Checking connection…", false, "checking"],
    ["checking", { connected: true }, "Checking connection…", false, "checking"],
    ["available", {}, "AI is off", true, "off"],
    ["available", { connected: true }, "Saved for this session", true, "connected"],
    ["available", { connected: true, remembered: true }, "Remembered on this device", true, "connected"],
    ["failed", {}, "Connection settings unavailable", false, "failed"],
    ["failed", { connected: true, remembered: true }, "Connection settings unavailable", false, "failed"],
  ];
  assert.deepEqual([...new Set(rows.map(([link]) => link))], AI_LINKS);
  for (const [link, context, label, available, state] of rows) {
    assert.deepEqual(presentAiLink(link, context), { label, available, state }, `${link} ${JSON.stringify(context)}`);
  }
  assert.throws(() => presentAiLink("ready"), /Unknown AI link/u);
});

test("presentTrusted: each phase paints one consistent form", () => {
  const problem = "Enter a valid address or domain on line 2.";
  const rows = [
    // phase, context, fields disabled, status, kind, invalid, dirty hint, notice
    ["loading", {}, true, "", "", false, false, ""],
    ["loading", { reset: true }, true, "", "", false, false, ""],
    ["unavailable", {}, true, "", "", false, false, TRUST_UNAVAILABLE],
    ["unavailable", { dirty: true, reset: true }, true, "", "", false, true, TRUST_UNAVAILABLE],
    ["editing", {}, false, "", "", false, false, ""],
    ["editing", { dirty: true, reset: true }, false, "", "", false, true, TRUST_RESET],
    ["invalid", { dirty: true, problem }, false, problem, "error", true, true, ""],
    ["saving", { dirty: true }, true, "", "", false, true, ""],
    ["saved", {}, false, PREFERENCE_COPY.saved, "success", false, false, ""],
    ["saved", { dirty: true }, false, "", "", false, true, ""],
    ["saved", { reset: true }, false, PREFERENCE_COPY.saved, "success", false, false, TRUST_RESET],
    ["failed", { dirty: true }, false, PREFERENCE_COPY.saveFailed, "error", false, true, ""],
  ];
  assert.deepEqual([...new Set(rows.map(([phase]) => phase))], TRUSTED_PHASES);
  for (const [phase, context, fieldsDisabled, status, kind, invalid, dirtyHint, notice] of rows) {
    assert.deepEqual(
      presentTrusted(phase, context),
      { fieldsDisabled, status, kind, invalid, dirtyHint, notice },
      `${phase} ${JSON.stringify(context)}`,
    );
  }
});

test("presentTrusted: Settings saved. and Unsaved changes never show together; text and kind go together", () => {
  for (const phase of TRUSTED_PHASES) {
    for (const dirty of [false, true]) {
      for (const reset of [false, true]) {
        const view = presentTrusted(phase, { dirty, reset, problem: "Problem." });
        assert.ok(!(view.status === PREFERENCE_COPY.saved && view.dirtyHint), `${phase} dirty=${dirty}`);
        assert.equal(Boolean(view.status), Boolean(view.kind), `${phase} dirty=${dirty}`);
        assert.equal(view.invalid, view.kind === "error" && phase === "invalid");
      }
    }
  }
});

test("presentTrusted: a list that could not be read can never be saved over", () => {
  for (const dirty of [false, true]) {
    assert.equal(presentTrusted("unavailable", { dirty, reset: true }).fieldsDisabled, true);
  }
  assert.throws(() => presentTrusted("ready"), /Unknown trusted form phase/u);
});

test("presentOneClick: each step shows one consistent view", () => {
  const rows = [
    // step, checked, disabled, confirmation shown, reason shown
    ["unavailable", false, true, false, true],
    ["off", false, false, false, false],
    ["confirming", false, false, true, false],
    ["saving-on", true, false, false, false],
    ["saving-off", false, false, false, false],
    ["on", true, false, false, false],
  ];
  assert.deepEqual(
    rows.map(([step]) => step),
    ONE_CLICK_STEPS,
  );
  for (const [step, checked, disabled, confirmationShown, reasonShown] of rows) {
    assert.deepEqual(presentOneClick(step), { checked, disabled, confirmationShown, reasonShown }, step);
  }
});

test("presentOneClick: the box is never checked while the confirmation asks, and never disabled while it saves", () => {
  for (const step of ONE_CLICK_STEPS) {
    const view = presentOneClick(step);
    assert.ok(!(view.checked && view.confirmationShown), step);
    if (step.startsWith("saving-")) assert.equal(view.disabled, false, step);
  }
});

test("presentOneClick: an unknown step is an error, not a guess", () => {
  for (const step of [undefined, "", "saving", "ON"])
    assert.throws(() => presentOneClick(step), /Unknown one-click step/u);
});

test("settleOneClick: the step follows the background, except a choice still waiting for its own write", () => {
  const on = { connectionId: "c1", oneClick: true };
  const off = { connectionId: "c1", oneClick: false };
  const rows = [
    // step, background state, next step
    ["unavailable", undefined, "unavailable"],
    ["unavailable", { connectionId: null }, "unavailable"],
    ["unavailable", off, "off"],
    ["unavailable", on, "on"],
    ["off", on, "on"],
    ["off", off, "off"],
    ["confirming", off, "confirming"],
    ["confirming", on, "on"],
    ["confirming", undefined, "unavailable"],
    ["saving-on", off, "saving-on"],
    ["saving-on", on, "on"],
    ["saving-on", { connectionId: null }, "unavailable"],
    ["saving-off", on, "saving-off"],
    ["saving-off", off, "off"],
    ["saving-off", undefined, "unavailable"],
    ["on", off, "off"],
    ["on", on, "on"],
  ];
  for (const [step, state, next] of rows) {
    assert.equal(settleOneClick(step, state), next, `${step} + ${JSON.stringify(state)}`);
    assert.ok(ONE_CLICK_STEPS.includes(next));
  }
});

test("settleOneClick: once its write has landed, a saving step takes the background's value", () => {
  // The options page passes "off" for a saving step whose write has landed (see `oneClickWritten` in src/options.js).
  assert.equal(settleOneClick("off", { connectionId: "c", oneClick: false }), "off");
  assert.equal(settleOneClick("off", { connectionId: "c", oneClick: true }), "on");
  // Before the write lands, the chosen value is kept.
  assert.equal(settleOneClick("saving-on", { connectionId: "c", oneClick: false }), "saving-on");
});

test("presentKeyStatus: an address route shows Key saved only for the saved server's origin", () => {
  const active = { provider: "own", address: "https://srv:8443/v1", hasKey: true, remembered: false };
  const status = (fields) =>
    presentKeyStatus({
      active,
      selectedProviderId: "own",
      isAddressRoute: true,
      typedOrigin: "https://srv:8443",
      ...fields,
    });
  assert.deepEqual(status({}), { hidden: false, text: "Key saved for this session", isConnected: true, isSaved: true });
  assert.deepEqual(status({ active: { ...active, remembered: true } }).text, "Key saved on this device");
  assert.deepEqual(status({ isRejected: true }), {
    hidden: false,
    text: "Key not accepted",
    isConnected: false,
    isSaved: true,
  });
  for (const typedOrigin of ["https://srv:9443", "http://srv:8443", "https://other", undefined]) {
    assert.deepEqual(status({ typedOrigin }), {
      hidden: false,
      text: "Enter the key again for this server.",
      isConnected: false,
      isSaved: false,
    });
  }
  assert.equal(status({ active: { ...active, hasKey: false }, typedOrigin: "https://srv:9443" }).hidden, true);
  assert.equal(status({ selectedProviderId: "local" }).hidden, true);
});

test("presentKeyStatus: a cloud route shows Key saved for its connected provider", () => {
  const active = { provider: "openai", remembered: true };
  const view = presentKeyStatus({ active, selectedProviderId: "openai", isAddressRoute: false });
  assert.deepEqual(view, { hidden: false, text: "Key saved on this device", isConnected: true, isSaved: true });
  assert.equal(presentKeyStatus({ active, selectedProviderId: "anthropic", isAddressRoute: false }).hidden, true);
});

test("presentAiForm: the connect label names the change for a connected address server", () => {
  const base = {
    provider: { name: "Own server", credential: "Key" },
    connected: true,
    active: { provider: "own", address: "https://srv:8443/v1", model: "m", label: "Own server", modelLabel: "m" },
    selectedProviderId: "own",
    selectedModelId: "m",
    token: "",
    available: true,
    saving: false,
    isAddressRoute: true,
    address: "https://srv:8443",
  };
  const label = (fields) => presentAiForm({ ...base, ...fields }).connectLabel;
  assert.equal(label({ token: "k" }), "Replace key");
  assert.equal(label({ selectedModelId: "n" }), "Save model");
  assert.equal(label({ remember: true }), "Save storage preference");
  assert.equal(label({ address: "https://srv:9443" }), "Connect Own server");
});
