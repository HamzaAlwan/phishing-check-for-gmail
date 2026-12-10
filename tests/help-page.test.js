import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { displayRiskLabel, sensitivities } from "../src/settings.js";
import { GROUP_ORDER, PARTIAL_LABEL, presentedLabel, threadCounts } from "../src/ui/guidance.js";
import { SHORT_LABELS } from "../src/session/present.js";
import { HEALTH_COPY } from "../src/ui/health-notice.js";
import { levelRows } from "../src/help.js";
import { OLLAMA_REPEAT_ON_MAC, ollamaSetupSteps } from "../src/session/settings.js";

const html = readFileSync(new URL("../extension/help.html", import.meta.url), "utf8");
const text = html.replace(/<[^>]*>/gu, " ").replace(/\s+/gu, " ");

// Every label the interface can display, taken from the code that displays it.
const labels = [
  ...["Safe", "Suspicious", "Likely phishing"].map(displayRiskLabel),
  PARTIAL_LABEL,
  presentedLabel(null),
  presentedLabel({ status: "checked", label: "Safe", coverage: ["Sender address unavailable."] }),
  ...Object.values(SHORT_LABELS),
  HEALTH_COPY.title,
];

test("the help page explains every label the interface can display", () => {
  assert.ok(labels.length >= 8);
  for (const label of new Set(labels)) assert.ok(text.includes(label), `help.html does not mention "${label}"`);
});

test("the help page names every finding group", () => {
  for (const { title } of GROUP_ORDER)
    assert.ok(text.includes(title), `help.html does not mention the group "${title}"`);
});

test("the help page explains checks that passed only for another domain, as Gmail's “via” shows", () => {
  assert.ok(text.includes("“via”"));
  assert.ok(text.includes("adds no points"));
});

test("the help page's thread summary example uses the summary's own wording", () => {
  for (const { text: part } of threadCounts(["Likely phishing", "Safe", "Safe"])) assert.ok(text.includes(part), part);
});

test("the help page has one h1, a contents list and no broken in-page links", () => {
  assert.equal(html.match(/<h1[\s>]/gu)?.length, 1);
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/gu)].map(([, id]) => id));
  const targets = [...html.matchAll(/href="#([^"]+)"/gu)].map(([, id]) => id);
  assert.ok(targets.length >= 7);
  for (const id of targets) assert.ok(ids.has(id), `#${id} has no target`);
});

test("the help page keeps to the content security policy and makes no web request", () => {
  assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)/u);
  assert.doesNotMatch(html, /\sstyle=|<style|\son[a-z]+=/u);
  assert.doesNotMatch(html, /(?:href|src)="https?:/u);
});

test("the help page's warning levels come from the thresholds", () => {
  assert.deepEqual(levelRows(), [
    [
      sensitivities.standard.name + " (default)",
      String(sensitivities.standard.suspicious),
      String(sensitivities.standard.likely),
    ],
    [sensitivities.high.name, String(sensitivities.high.suspicious), String(sensitivities.high.likely)],
  ]);
});

test("the help page has a Local model and Own server section with the Ollama steps from the code", () => {
  assert.match(html, /<h2 id="help-local-title">Local model and Own server<\/h2>/u);
  assert.match(html, /<a href="#help-local">Local model and Own server<\/a>/u);
  const steps = ollamaSetupSteps("chrome-extension://ID");
  for (const part of ["Ollama", "OLLAMA_ORIGINS", "macOS", "Windows", "Linux"])
    assert.ok(text.includes(part), `help.html does not mention "${part}"`);
  assert.ok(text.includes(OLLAMA_REPEAT_ON_MAC), "the macOS repeat-after-restart sentence");
  assert.ok(text.includes(steps.linux[0]), "the Linux systemctl edit command");
  assert.ok(text.includes("[Service]"), "the [Service] heading systemd needs above Environment=");
  assert.ok(text.includes("start it again from the Start menu"), "the Windows restart from the Start menu");
  assert.ok(text.includes("launchctl setenv OLLAMA_ORIGINS"));
  assert.ok(text.includes("setx OLLAMA_ORIGINS"));
  assert.ok(text.includes("OLLAMA_CONTEXT_LENGTH=8192"));
});

test("the help page covers LM Studio, llama.cpp, vLLM and LiteLLM, and the plain-http and cloud-model rules", () => {
  for (const part of [
    "LM Studio",
    // Measured on LM Studio 0.4.30 (tests/live/local-lmstudio.test.js): with the site access Settings asks for, its
    // answers are read with CORS off, so Help says the setting is not needed.
    "Enable CORS is not needed",
    "1234",
    "llama-server",
    "vLLM",
    "LiteLLM",
    "Find models",
    "Connect",
    "Check again",
    "http://127.0.0.1:11434",
    "ollama.com",
    ":cloud",
    "-cloud",
    "2 minutes",
    "plain http",
    "private-network",
  ])
    assert.ok(text.includes(part), `help.html does not mention "${part}"`);
});
