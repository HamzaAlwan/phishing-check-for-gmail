// The frequently asked questions appear twice: on the Settings page and in the README. Both must ask the same
// questions in the same order, and the Settings copy must keep to the page's rules.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { EMAIL_BODY_LIMIT } from "../src/ai/payload.js";
import { displayRiskLabel } from "../src/settings.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const options = read("../extension/options.html");
const help = read("../extension/help.html");
const readme = read("../README.md");

const plain = (html) =>
  html
    .replace(/<[^>]*>/gu, " ")
    .replace(/&amp;/gu, "&")
    .replace(/\s+/gu, " ")
    .trim();

const panel = /<section id="faq"[\s\S]*?<\/section>/u.exec(options)?.[0] ?? "";
const settingsGroups = [...panel.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/gu)].map(([, title]) => plain(title));
const settingsQuestions = [...panel.matchAll(/<summary>([\s\S]*?)<\/summary>/gu)].map(([, title]) => plain(title));

const readmeFaq = /^## Frequently asked questions\n([\s\S]*?)(?=^## )/mu.exec(readme)?.[1] ?? "";
const unmarked = (title) => title.replace(/\*\*/gu, "").trim();
const readmeGroups = [...readmeFaq.matchAll(/^### (.+)$/gmu)].map(([, title]) => unmarked(title));
const readmeQuestions = [...readmeFaq.matchAll(/^#### (.+)$/gmu)].map(([, title]) => unmarked(title));

test("Settings has a frequently asked questions panel with grouped questions", () => {
  assert.match(panel, /<h2 id="faq-title">Frequently asked questions<\/h2>/u);
  assert.ok(settingsGroups.length >= 3, "at least three groups");
  assert.ok(settingsQuestions.length >= 10, "at least ten questions");
  assert.equal(new Set(settingsQuestions).size, settingsQuestions.length, "no question twice");
  for (const question of settingsQuestions) assert.match(question, /\?$/u, question);
  // Every question has an answer with text in it.
  const items = [...panel.matchAll(/<details class="faq-item">([\s\S]*?)<\/details>/gu)];
  assert.equal(items.length, settingsQuestions.length);
  for (const [, item] of items) {
    const answer = /<div class="faq-answer">([\s\S]*)<\/div>/u.exec(item)?.[1] ?? "";
    assert.ok(plain(answer).length > 60, "an answer is missing or too short: " + plain(item).slice(0, 60));
  }
});

test("the README asks the same questions as Settings, in the same groups and order", () => {
  assert.deepEqual(readmeGroups, settingsGroups);
  assert.deepEqual(readmeQuestions, settingsQuestions);
});

test("no group shows more than five questions", () => {
  const groups = panel.split(/<h3[^>]*>/u).slice(1);
  for (const group of groups) assert.ok((group.match(/<summary>/gu) ?? []).length <= 5);
});

test("the answers use the interface's own labels and the real email limit", () => {
  const limit = EMAIL_BODY_LIMIT.toLocaleString("en-US");
  for (const [name, text] of [
    ["Settings", plain(panel)],
    ["README", readmeFaq],
  ]) {
    for (const label of ["Safe", "Suspicious", "Likely phishing"].map(displayRiskLabel))
      assert.ok(text.includes(label), `${name} does not name "${label}"`);
    for (const control of [
      "Mark as false alarm",
      "Report a miss",
      "Trust this sender",
      "Review with AI",
      "Include the email in AI reviews by default",
      "Send to the AI in one click",
      "Check Gmail headers automatically",
      "Clear sender history",
      "Clear notes",
      "Disconnect and forget",
    ])
      assert.ok(text.includes(control), `${name} does not name "${control}"`);
    assert.ok(text.includes(limit + " characters"), `${name} does not give the ${limit} character limit`);
  }
});

test("the Settings panel keeps to the content security policy and adds no link to a Settings section", () => {
  assert.doesNotMatch(panel, /<script|\sstyle=|<style|\son[a-z]+=/u);
  assert.doesNotMatch(panel, /(?:href|src)="https?:/u);
  // tests/browser/settings-header.test.js: the page has no links to its own sections.
  assert.doesNotMatch(panel, /href="#/u);
  const ids = new Set([...help.matchAll(/\sid="([^"]+)"/gu)].map(([, id]) => id));
  const links = [...panel.matchAll(/<a\s([^>]*)>/gu)].map(([, attributes]) => attributes);
  assert.ok(links.length >= 1);
  for (const attributes of links) {
    const [, target] = /href="help\.html(?:#([^"]+))?"/u.exec(attributes) ?? [];
    assert.match(attributes, /href="help\.html/u);
    if (target) assert.ok(ids.has(target), `help.html has no #${target}`);
    assert.match(attributes, /target="_blank"/u);
    assert.match(attributes, /rel="noopener"/u);
  }
});

test("the README answers link only to files and headings that exist", () => {
  const anchorsOf = (text) =>
    new Set(
      [...text.matchAll(/^#{1,4} (.+)$/gmu)].map(([, title]) =>
        title
          .toLowerCase()
          .replace(/[^\p{L}\p{N} -]/gu, "")
          .replace(/ /gu, "-"),
      ),
    );
  // A link is "#id" in the README itself, "docs/file.md" or "docs/file.md#id".
  const targets = [...readmeFaq.matchAll(/\]\(((?:docs\/[\w-]+\.md)?)(?:#([^)]+))?\)/gu)].map(([, file, id]) => ({
    file: file || "README.md",
    id,
  }));
  assert.ok(targets.length >= 3);
  for (const { file, id } of targets) {
    const text = read("../" + file);
    if (id) assert.ok(anchorsOf(text).has(id), `${file} has no heading for #${id}`);
  }
});

test("the help page points to the questions in Settings", () => {
  assert.match(help, /href="options\.html#faq"/u);
});

test("the provider answer names all five routes in Settings and in the README", () => {
  const settingsAnswer = plain(/Does the AI provider keep my email\?[\s\S]*?<\/details>/u.exec(panel)?.[0] ?? "");
  const readmeAnswer = /#### Does the AI provider keep my email\?([\s\S]*?)(?=^#{2,4} )/mu.exec(readmeFaq)?.[1] ?? "";
  for (const [name, text] of [
    ["Settings", settingsAnswer],
    ["README", readmeAnswer],
  ])
    for (const route of ["OpenRouter", "OpenAI direct", "Anthropic direct", "Local model", "Own server"])
      assert.ok(text.includes(route), `${name} answer does not name "${route}"`);
});
