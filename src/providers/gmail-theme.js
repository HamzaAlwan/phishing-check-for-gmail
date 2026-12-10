const COMPONENT = String.raw`(\d+(?:\.\d+)?)`;
const ALPHA = String.raw`(\d*\.?\d+)(%)?`;
const COMMA = new RegExp(
  `^rgba?\\(\\s*${COMPONENT}\\s*,\\s*${COMPONENT}\\s*,\\s*${COMPONENT}\\s*(?:,\\s*${ALPHA}\\s*)?\\)$`,
  "u",
);
const SPACE = new RegExp(
  `^rgba?\\(\\s*${COMPONENT}\\s+${COMPONENT}\\s+${COMPONENT}\\s*(?:/\\s*${ALPHA}\\s*)?\\)$`,
  "u",
);

export function parseColor(value) {
  const text = String(value ?? "")
    .trim()
    .toLowerCase();
  if (text === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  const match = COMMA.exec(text) ?? SPACE.exec(text);
  if (!match) return null;
  const alpha = match[4] === undefined ? 1 : Number(match[4]) / (match[5] ? 100 : 1);
  return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]), a: Math.min(1, alpha) };
}

export function relativeLuminance({ r, g, b }) {
  const [red, green, blue] = [r, g, b].map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function themeFromBackgrounds(values) {
  for (const value of values) {
    const color = parseColor(value);
    if (color && color.a >= 0.5) return relativeLuminance(color) < 0.2 ? "dark" : "light";
  }
  return null;
}

export function canvasTheme(colorScheme, prefersDark) {
  const value = String(colorScheme ?? "").toLowerCase();
  return value.includes("dark") && (!value.includes("light") || prefersDark()) ? "dark" : "light";
}

export function detectTheme(
  element,
  getStyle = getComputedStyle,
  prefersDark = () => matchMedia("(prefers-color-scheme: dark)").matches,
) {
  const values = [];
  let root = element;
  for (let node = element; node; node = node.parentElement) {
    root = node;
    values.push(getStyle(node).backgroundColor);
  }
  return themeFromBackgrounds(values) ?? canvasTheme(getStyle(root).colorScheme, prefersDark);
}
