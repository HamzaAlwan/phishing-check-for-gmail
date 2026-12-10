// Measured WCAG contrast from computed styles. Colours are resolved through a 1x1 canvas, so any CSS colour
// syntax a computed style can return (rgb, color(srgb), oklab, color-mix results) is compared the same way, and
// translucent backgrounds are composited over their ancestors down to the first opaque one (white if none).
import { thread } from "./harness.js";

export async function installContrast(page) {
  await page.evaluate(() => {
    if (window.gpcContrast) return;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    const rgba = (color) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = "#000";
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = ([r, g, b, a], [R, G, B]) => [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a)];
    const background = (node) => {
      const layers = [];
      for (let item = node; item; item = item.parentElement) {
        const color = rgba(getComputedStyle(item).backgroundColor);
        if (color[3] > 0) layers.push(color);
        if (color[3] >= 1) break;
      }
      return layers.reverse().reduce((below, layer) => over(layer, below), [255, 255, 255]);
    };
    const luminance = (rgb) => {
      const [r, g, b] = rgb.map((value) => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (one, two) => {
      const [high, low] = [luminance(one), luminance(two)].sort((a, b) => b - a);
      return Math.round(((high + 0.05) / (low + 0.05)) * 100) / 100;
    };
    window.gpcContrast = {
      background,
      // Text (or an SVG stroke, or a border) against the composited background behind `node`.
      text: (node, property = "color") => {
        const back = background(node);
        return ratio(over(rgba(getComputedStyle(node)[property]), back), back);
      },
      // A colour against the background of another element, for borders against the page around them.
      against: (color, node) => {
        const back = background(node);
        return ratio(over(rgba(color), back), back);
      },
      rgb: (color) => rgba(color),
    };
  });
}

export const contrastOf = (page, selector, property = "color", index = 0) =>
  page.evaluate(
    ({ selector, property, index }) => {
      const node = document.querySelectorAll(selector)[index];
      return node ? window.gpcContrast.text(node, property) : null;
    },
    { selector, property, index },
  );

export async function paintGmailTheme(gmail, dark) {
  await gmail.emulateMedia({ colorScheme: dark ? "dark" : "light" });
  await gmail.evaluate((isDark) => {
    for (const node of [document.body, document.querySelector("[role=main]")])
      node.style.background = isDark ? "rgb(31, 31, 31)" : "rgb(255, 255, 255)";
    const probe = document.createElement("span");
    document.querySelector("[role=main]").append(probe);
    probe.remove();
  }, dark);
  await gmail.waitForFunction(
    (expected) => [...document.querySelectorAll(".gpc-banner")].every((node) => node.dataset.gpcTheme === expected),
    dark ? "dark" : "light",
  );
  // Colours ease between themes on buttons; measure the settled state.
  await gmail.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== "running" || animation.effect?.getComputedTiming().iterations === Infinity,
      ),
  );
}

// One Gmail message: sender name and address, body HTML and message id.
export const article = (name, email, body, id) =>
  `<article class="adn ads"><header class="gE"><span class="gD" name="${name}" email="${email}">${name}</span></header>` +
  `<div class="ii gt" data-message-id="#msg-f:${id}"><div class="a3s aiL">${body}</div></div></article>`;
export const withArticles = (...articles) => thread.replace(/<article[\s\S]*<\/article>/u, articles.join(""));

export const MESSAGES = {
  low: article(
    "Dana Reyes",
    "dana@northwind.example",
    "<p>Hi, attached is the invoice for October. Thanks, Dana</p>",
    "3001",
  ),
  suspicious: article(
    "Example Support",
    "help@shop.example",
    '<p>Read the guide at <a href="https://different.example/login">shop.example</a>.</p>',
    "3002",
  ),
  likely: article(
    "PayPal Support",
    "alerts@mail-secure.example",
    "<p>Dear customer,</p><p>Your account will be suspended. Act within 24 hours. Please verify your password now.</p>" +
      '<p><a id="bad" href="https://evil-site.example/login">paypal.com</a> &nbsp; <a id="signin" href="https://signin.other.example/login">Sign in to PayPal</a></p>' +
      '<p>If you did not request this, reply to this message. <a id="good" href="https://www.paypal.com/help">Help centre</a></p>',
    "3003",
  ),
};
