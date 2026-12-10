export const CONFUSABLES = new Map([
  ["0", "o"],
  ["1", "l"],
  ["а", "a"],
  ["е", "e"],
  ["о", "o"],
  ["р", "p"],
  ["с", "c"],
  ["х", "x"],
  ["у", "y"],
  ["і", "i"],
  ["ј", "j"],
  ["ѕ", "s"],
  ["ԁ", "d"],
  ["ӏ", "l"],
  ["α", "a"],
  ["ε", "e"],
  ["ι", "i"],
  ["ο", "o"],
  ["ρ", "p"],
  ["τ", "t"],
  ["χ", "x"],
  ["ı", "i"],
  ["ɩ", "i"],
  ["ɡ", "g"],
  ["ɑ", "a"],
  ["һ", "h"],
  ["ԛ", "q"],
  ["ԝ", "w"],
  ["ν", "v"],
  ["κ", "k"],
  ["м", "m"],
  ["к", "k"],
  ["т", "t"],
  ["н", "h"],
]);

// Capital Cyrillic and Greek letters whose Unicode confusables prototype (UTS #39, confusables.txt) is a Latin capital,
// mapped before lower-casing: lower-cased first, "В" would become "в", which looks like no Latin letter. Capital І and
// Ι (prototype "l", like Latin "I") go to "I", which lower-cases the way Latin "I" does.
const CAPITAL_CONFUSABLES = new Map([
  ["А", "A"],
  ["В", "B"],
  ["Е", "E"],
  ["К", "K"],
  ["М", "M"],
  ["Н", "H"],
  ["О", "O"],
  ["Р", "P"],
  ["С", "C"],
  ["Т", "T"],
  ["Х", "X"],
  ["Ѕ", "S"],
  ["І", "I"],
  ["Ј", "J"],
  ["Ү", "Y"],
  ["Α", "A"],
  ["Β", "B"],
  ["Ε", "E"],
  ["Ζ", "Z"],
  ["Η", "H"],
  ["Ι", "I"],
  ["Κ", "K"],
  ["Μ", "M"],
  ["Ν", "N"],
  ["Ο", "O"],
  ["Ρ", "P"],
  ["Τ", "T"],
  ["Υ", "Y"],
  ["Χ", "X"],
]);

export function cleanText(value) {
  if (typeof value !== "string") return "";
  return value
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .replace(/[。．｡]/gu, ".");
}

// Any capital in CAPITAL_CONFUSABLES; most text has none, so the extra pass is skipped.
const ANY_CAPITAL_CONFUSABLE = /[\u0391-\u03a7\u0405\u0406\u0408\u0410-\u0425\u04ae]/u;

function capitalsToLatin(value) {
  if (!ANY_CAPITAL_CONFUSABLE.test(value)) return value;
  return value.replace(
    /[\u0391-\u03a7\u0405\u0406\u0408\u0410-\u0425\u04ae]/gu,
    (character) => CAPITAL_CONFUSABLES.get(character) ?? character,
  );
}

export function foldConfusables(value) {
  return Array.from(
    capitalsToLatin(cleanText(value).normalize("NFKD")).toLowerCase().replace(/\p{M}/gu, ""),
    (character) => CONFUSABLES.get(character) ?? character,
  )
    .join("")
    .replaceAll("rn", "m")
    .replaceAll("vv", "w");
}

// Latin letters of the same shape inside a word, as UTS #39 treats "I" and "l": a capital I after a lower-case letter
// ("WeIIsFargo") reads as l, and a lower-case l between capitals ("NETFLlX") as I. Bounded look-behind keeps it linear.
export function sameShapeLatin(value) {
  return String(value ?? "")
    .replace(/(?<=\p{Ll}I{0,3})I/gu, "l")
    .replace(/(?<=\p{Lu})l(?=\p{Lu})/gu, "I");
}
