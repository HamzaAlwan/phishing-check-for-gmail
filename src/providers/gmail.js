const MAIN = '[role="main"], main';
const MESSAGE = ".h7, .adn";
const BODY = ".a3s, .ii.gt, .adP";
const IDENTIFIER = "[data-message-id], [data-legacy-message-id]";
const SENDER = "td.gF span[email], h3.iw span[email], .gD[email], .gD[data-hovercard-id]";
// Gmail's own notice box (spam notice, security warnings): in the message, after the header, outside the body.
const ALERT = ".bzp";
const ALERT_HEADING = 'h2, [role="heading"]';
const ALERT_SENTENCE = "p";
const ATTACHMENTS = ".hq .aV3, .aQH .aV3, .hq [data-filename], .aQH [data-filename], .hq a[download], .aQH a[download]";

function visible(element) {
  return Boolean(
    element?.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
    !element.closest('[hidden], [aria-hidden="true"]'),
  );
}

export function getConversation(document) {
  return Array.from(document.querySelectorAll(MAIN)).find(visible) ?? null;
}

export function openMessages(conversation) {
  if (!conversation) return [];

  const messages = [];
  for (const root of conversation.querySelectorAll(MESSAGE)) {
    if (root.parentElement.closest(MESSAGE) || root.closest(BODY) || !visible(root)) continue;
    if (root.closest(".kv, .kQ, .kx")) continue;

    const wrapper = root.querySelector(".ii.gt, .adP");
    const body = wrapper?.querySelector(".a3s") ?? wrapper ?? root.querySelector(".a3s");
    const header = root.querySelector(".gE, h3.iw");
    if (body ? !visible(body) : !root.matches(".h7, .adn.ads") || !visible(header)) continue;

    const marker = root.matches(IDENTIFIER)
      ? root
      : Array.from(root.querySelectorAll(IDENTIFIER)).find((node) => node === wrapper || !body?.contains(node));
    const id = marker?.getAttribute("data-message-id") || marker?.getAttribute("data-legacy-message-id");
    messages.push({ root, body, header, id, legacyId: marker?.getAttribute("data-legacy-message-id") });
  }
  return messages;
}

export function readSender({ root }) {
  const senderNode = Array.from(root.querySelectorAll(SENDER)).find((node) => !node.closest(BODY) && visible(node));
  return senderNode
    ? {
        name: (senderNode.getAttribute("name") || senderNode.textContent).trim().slice(0, 200),
        address: (senderNode.getAttribute("email") || senderNode.getAttribute("data-hovercard-id") || "").trim(),
      }
    : null;
}

// Images of at least 100 by 100 pixels; smaller ones are icons, logos and tracking pixels.
const LARGE_IMAGE_AREA = 10000;
const HIDDEN_TEXT_MIN = 30;
const STYLED_SCAN_LIMIT = 400;

export function summarizeImages(sizes, visibleChars) {
  const count = sizes.filter(
    ({ width, height }) => width * height >= LARGE_IMAGE_AREA && Math.min(width, height) >= 40,
  ).length;
  return { count, mostlyImages: count > 0 && (visibleChars < 200 || visibleChars < count * 50) };
}

// Text that is in the page text but styled out of sight (tiny, transparent, same colour as its background, clipped to zero).
export function summarizeHiddenText(samples) {
  return samples.reduce((total, { chars }) => total + chars, 0) >= HIDDEN_TEXT_MIN;
}

const alphaOf = (color) => /^rgba\([^)]*,\s*([\d.]+)\)$/u.exec(color)?.[1];

function backgroundOf(element) {
  for (let node = element, depth = 0; node && depth < 12; node = node.parentElement, depth++) {
    const color = getComputedStyle(node).backgroundColor;
    if (color && alphaOf(color) !== "0" && color !== "transparent") return color;
  }
  return "rgb(255, 255, 255)";
}

function hiddenReason(element) {
  const style = getComputedStyle(element);
  if (parseFloat(style.fontSize) < 2) return "font-size";
  if (parseFloat(style.opacity) < 0.1) return "opacity";
  if (alphaOf(style.color) === "0" || style.color === "transparent") return "color";
  if ((style.maxHeight === "0px" || style.height === "0px") && style.overflow === "hidden") return "clipped";
  // Walking up for the background is the costly part, so only for elements that set their own colour.
  if ((element.style?.color || element.getAttribute("color")) && style.color === backgroundOf(element)) return "color";
  return null;
}

function hiddenSamples(body) {
  const samples = [];
  const counted = [];
  for (const element of Array.from(body.querySelectorAll("[style], font[color]")).slice(0, STYLED_SCAN_LIMIT)) {
    if (counted.some((outer) => outer.contains(element)) || !element.checkVisibility()) continue;
    // The style check first: counting the text of a large element is the costly part, so only for hidden ones.
    const reason = hiddenReason(element);
    if (!reason) continue;
    const chars = (element.textContent ?? "").replace(/\s+/gu, "").length;
    if (!chars) continue;
    counted.push(element);
    samples.push({ chars, reason });
  }
  return samples;
}

const alertText = (node, limit) => (node?.textContent ?? "").replace(/\s+/gu, " ").trim().slice(0, limit);

// Gmail's notice box on this message: its heading and first sentence. Anything inside the body, which the sender
// wrote, or inside this extension's banner is never read, so a sender can't fake the box. No box gives null.
export function readGmailAlert({ root }) {
  const box = Array.from(root.querySelectorAll(ALERT)).find(
    (node) => !node.closest(BODY) && !node.closest(".gpc-banner") && visible(node),
  );
  if (!box) return null;
  return {
    heading: alertText(box.querySelector(ALERT_HEADING), 200),
    sentence: alertText(box.querySelector(ALERT_SENTENCE), 300),
  };
}

export function readMessage({ root, body }) {
  const sender = readSender({ root });
  const links = body
    ? Array.from(body.querySelectorAll("a[href]"))
        .filter((anchor) => visible(anchor) && !anchor.closest('[contenteditable="true"]'))
        .map((anchor) => ({
          text: (anchor.innerText || anchor.getAttribute("aria-label") || "").trim().slice(0, 512),
          href: anchor.getAttribute("href"),
        }))
    : null;
  const attachments = Array.from(root.querySelectorAll(ATTACHMENTS))
    .filter((node) => visible(node) && !node.closest(BODY))
    // Keep the end of an over-long name, where the extension is.
    .map((node) =>
      (
        node.getAttribute("data-filename") ||
        node.getAttribute("download") ||
        node.getAttribute("title") ||
        node.textContent
      )
        .trim()
        .slice(-255),
    )
    .filter(Boolean);
  const text = body?.innerText ?? null;
  const media = body
    ? {
        images: summarizeImages(
          Array.from(body.querySelectorAll("img"))
            .filter(visible)
            .map((image) => {
              const { width, height } = image.getBoundingClientRect();
              return { width, height };
            }),
          (text ?? "").replace(/\s+/gu, "").length,
        ),
        hiddenText: summarizeHiddenText(hiddenSamples(body)),
      }
    : {};
  return {
    sender,
    links,
    text,
    attachments: body ? [...new Set(attachments)] : null,
    ...media,
    gmailAlert: readGmailAlert({ root }),
  };
}

export function readSubject(conversation) {
  const subject = Array.from(conversation?.querySelectorAll("h2.hP, h1") ?? []).find(
    (node) => !node.closest(BODY) && visible(node),
  );
  return subject?.innerText.trim() ?? "";
}

// Gmail titles look like "Inbox (3) - name@company.com - Company Mail".
export function parseOwnAddress(title) {
  // Gmail titles read "<subject> - <account> - <product>": the last address is the account, not one typed into a subject.
  const matches = String(title ?? "").match(/[^\s@<>()"',;]+@[^\s@<>()"',;]+\.[^\s@<>()"',;]+/gu);
  return matches ? matches.at(-1).toLowerCase() : null;
}

export function readHeaderIdentity({ root }, address) {
  const idNode = root.matches("[data-rfc-message-id]") ? root : root.querySelector("[data-rfc-message-id]");
  const rawId = idNode && !idNode.closest(BODY) ? idNode.getAttribute("data-rfc-message-id").trim() : "";
  const messageId = rawId && !rawId.startsWith("<") ? "<" + rawId + ">" : rawId;
  const dateNode = Array.from(root.querySelectorAll("time[datetime], .g3[title]")).find(
    (node) => visible(node) && !node.closest(BODY),
  );
  const iso = dateNode?.getAttribute("datetime") ?? "";
  const title = dateNode?.getAttribute("title")?.replace(/\s+at\s+/iu, " ") ?? "";
  let date = NaN;
  if (/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/u.test(iso)) date = Date.parse(iso);
  else if (
    /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},\s*\d{4}\b.*\d{1,2}:\d\d\s*[ap]m\b/iu.test(
      title,
    )
  ) {
    date = Date.parse(title);
  }
  return { address, messageId, date };
}

// Every selector this reader depends on, for the page health diagnostics.
export const SELECTORS = {
  MAIN,
  MESSAGE,
  BODY,
  IDENTIFIER,
  SENDER,
  ATTACHMENTS,
  ALERT,
  HEADER: ".gE, h3.iw",
  COLLAPSED: ".kv, .kQ, .kx",
  SUBJECT: "h2.hP, h1",
};
