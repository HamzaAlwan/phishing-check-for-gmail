import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { summarizeImages, summarizeHiddenText } from "../src/providers/gmail.js";
import { presentResult } from "../src/ui/guidance.js";

const IMAGE_NOTE = "This message is mostly images; text inside images isn’t checked.";

test("the reader summary counts large images and flags messages that are mostly images", () => {
  assert.deepEqual(summarizeImages([{ width: 600, height: 800 }], 12), { count: 1, mostlyImages: true });
  assert.deepEqual(
    summarizeImages(
      [
        { width: 1, height: 1 },
        { width: 24, height: 24 },
      ],
      0,
    ),
    { count: 0, mostlyImages: false },
  );
  assert.deepEqual(summarizeImages([{ width: 600, height: 300 }], 2400), { count: 1, mostlyImages: false });
  assert.deepEqual(summarizeImages([], 5), { count: 0, mostlyImages: false });
  assert.deepEqual(summarizeImages(Array(6).fill({ width: 600, height: 300 }), 250), { count: 6, mostlyImages: true });
});

test("an image-only message gets a coverage note and a zero-point finding, not a clean bill", () => {
  const result = analyzeMessage({
    sender: { name: "Security", address: "security@staff-portal.example" },
    links: [],
    text: "",
    attachments: [],
    images: { count: 1, mostlyImages: true },
  });
  assert.ok(result.coverage.includes(IMAGE_NOTE));
  const finding = result.findings.find(({ code }) => code === "content-image-only");
  assert.equal(finding?.points, 0);
  assert.equal(result.label, "Safe");
  const view = presentResult(result);
  assert.equal(view.coverageNote, IMAGE_NOTE);
  assert.equal(view.emptyRules, false);
});

test("image-only adds weight only together with another signal", () => {
  const withLink = analyzeMessage({
    sender: { name: "Security", address: "security@staff-portal.example" },
    links: [{ text: "Open", href: "https://bit.ly/abc" }],
    text: "",
    attachments: [],
    images: { count: 1, mostlyImages: true },
  });
  assert.ok(withLink.findings.some(({ code }) => code === "combo-image-only"));
  const plain = analyzeMessage({
    sender: { name: "Ann", address: "ann@example.org" },
    links: [],
    text: "Photos from Sunday!",
    attachments: [],
    images: { count: 3, mostlyImages: true },
  });
  assert.ok(!plain.findings.some(({ code }) => code.startsWith("combo-")));
  assert.equal(plain.score, 0);
});

test("the reader reports text hidden by styling, ignoring short preheaders", () => {
  assert.deepEqual(summarizeHiddenText([{ chars: 40, reason: "font-size" }]), true);
  assert.deepEqual(summarizeHiddenText([{ chars: 8, reason: "color" }]), false);
  assert.deepEqual(summarizeHiddenText([]), false);
});
