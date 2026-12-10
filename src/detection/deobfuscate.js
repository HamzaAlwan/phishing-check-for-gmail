import { CONFUSABLES } from "./normalize.js";

// Undo three disguises the evasion generator showed hide wording from the rules:
// look-alike letters from another alphabet inside a Latin word, letters spaced out one by one ("p a s s w o r d"),
// and a line break in the middle of a sentence. Whole words in another alphabet, and line breaks before a capital
// letter, are left alone.
const WORD = /[\p{L}\p{M}]+/gu;
const LATIN = /[A-Za-z]/u;
const FOREIGN_LOOKALIKE = /[\p{Script=Cyrillic}\p{Script=Greek}]/u;
const SPACED = /(?<![\p{L}\p{N}])\p{L}(?: \p{L}){3,}(?![\p{L}\p{N}])/gu;
const CONTINUED_LINE = /\n[ \t]*(?=\p{Ll})/gu;

function foldWord(word) {
  // A one-letter word ("у" for "y") is folded too; longer words need a Latin letter, so real Cyrillic or Greek stays.
  if (!FOREIGN_LOOKALIKE.test(word) || (!LATIN.test(word) && [...word].length > 1)) return word;
  return Array.from(word, (character) => {
    const latin = character.charCodeAt(0) > 0x7f ? CONFUSABLES.get(character) : undefined;
    return latin && LATIN.test(latin) ? latin : character;
  }).join("");
}

export function revealWording(text) {
  return text
    .replace(WORD, foldWord)
    .replace(SPACED, (run) => run.replaceAll(" ", ""))
    .replace(CONTINUED_LINE, " ");
}
