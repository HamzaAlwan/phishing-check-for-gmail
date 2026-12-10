import { toUnicode } from "punycode/punycode.es6.js";
import { cleanText, foldConfusables } from "./normalize.js";

const LATIN = /\p{Script=Latin}/u;
const LOOKALIKE_SCRIPTS = [
  ["Cyrillic", /\p{Script=Cyrillic}/u],
  ["Greek", /\p{Script=Greek}/u],
];
const LETTER = /\p{L}/u;
// Suffixes where a name wholly in Cyrillic or Greek is the local norm (Russia, Ukraine, Belarus, Bulgaria, Kazakhstan,
// Serbia, North Macedonia, Mongolia, Kyrgyzstan, Tajikistan, Greece, Cyprus, the EU), in Latin and native spelling.
const NATIVE_SUFFIXES = new Set(
  ("ru su ua by bg kz rs mk mn kg tj gr cy eu " + "рф укр бел бг қаз срб мкд мон ελ ευ ею").split(" "),
);

function unicodeLabel(label) {
  if (!label.startsWith("xn--")) return label;
  try {
    return toUnicode(label);
  } catch {
    return label;
  }
}

// A domain label that mixes Latin with Cyrillic or Greek letters, or is written wholly in one of them while reading
// as plain Latin ("аррӏе"). Real international names keep to one alphabet; other scripts (Japanese, Arabic…) are left alone.
export function mixedScript(domain) {
  if (!domain || domain.isIp || !domain.domain) return null;
  const suffixLabels = String(domain.publicSuffix ?? "")
    .split(".")
    .filter(Boolean).length;
  const labels = domain.host.split(".");
  const own = labels.slice(0, labels.length - suffixLabels);
  const native = NATIVE_SUFFIXES.has(unicodeLabel(labels.at(-1)));
  for (const raw of own) {
    const label = unicodeLabel(raw);
    const letters = Array.from(label).filter((character) => LETTER.test(character));
    const scripts = LOOKALIKE_SCRIPTS.filter(([, pattern]) => letters.some((character) => pattern.test(character))).map(
      ([name]) => name,
    );
    if (scripts.length === 0) continue;
    const latin = letters.some((character) => LATIN.test(character));
    if (latin) return { kind: "mixed", label, scripts: ["Latin", ...scripts] };
    if (!native && /^[a-z0-9-]+$/u.test(foldConfusables(label)))
      return { kind: "whole", label, scripts, reads: foldConfusables(label) };
  }
  return null;
}

// Shorter runs are units and symbols ("μm", "αx"), not words.
const MIN_WORD_LETTERS = 4;
const WORD = new RegExp(`\\p{L}{${MIN_WORD_LETTERS},}`, "gu");
const MIN_LATIN_LETTERS = 2;
// Cyrillic and Greek letters drawn like a Latin letter in the same case. Letters that only resemble one ("м", "н",
// "л") are left out: a Russian name typed half in the Latin layout ("Poмaн") is a slip, not a disguise.
const TWINS = new Set("аеорсхуіјѕһԁԛԝӏАВЕКМНОРСТХУЅІЈԚԜοανρκιυΑΒΕΖΗΙΚΜΝΟΡΤΥΧ");
// A Latin word with an ending in another alphabet ("SMSка") is everyday Russian, not a disguise.
const LATIN_WITH_ENDING = /^\p{Script=Latin}+\P{Script=Latin}+$/u;

// Latin words with look-alike Cyrillic or Greek letters inside ("Bаnk", "ρassword"), each once, in reading order.
// At least two letters must be Latin and every other letter a twin of a Latin one: a Russian or Greek word with one
// Latin letter typed by mistake is left alone.
export function mixedWords(value) {
  const found = new Set();
  for (const word of cleanText(value).match(WORD) ?? []) {
    const borrowed = Array.from(word).filter((character) => !LATIN.test(character));
    if (borrowed.length === 0 || word.length - borrowed.length < MIN_LATIN_LETTERS) continue;
    if (borrowed.every((character) => TWINS.has(character)) && !LATIN_WITH_ENDING.test(word)) found.add(word);
  }
  return [...found];
}

// The alphabets a mixed word borrows from, for the sentence that explains it: "Cyrillic", "Cyrillic and Greek".
export function borrowedScripts(words) {
  return LOOKALIKE_SCRIPTS.filter(([, pattern]) => words.some((word) => pattern.test(word)))
    .map(([name]) => name)
    .join(" and ");
}

export function unicodeHost(host) {
  return String(host).split(".").map(unicodeLabel).join(".");
}

export function mixedScriptDetail(found, host, subject) {
  const shown = unicodeHost(host);
  const named = shown === host ? host : `${shown} (${host})`;
  return found.kind === "mixed"
    ? `${subject} ${named} mixes ${found.scripts.join(" and ")} letters in “${found.label}”, so it can pass for a different name.`
    : `${subject} ${named} is written in ${found.scripts.join(" and ")} letters that read as the Latin “${found.reads}”.`;
}
