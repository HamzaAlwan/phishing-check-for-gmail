// Speed budget: the whole check and the AI payload stay fast on the largest corpus entries
// and on generated worst cases. Limits are generous on purpose (shared CI machines); the slowest part is named so a
// regression points at its rule. A relative budget at the end of this file catches a doubling.
import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { checkAttachments } from "../src/detection/attachments.js";
import { defaultCatalog } from "../src/detection/catalog.js";
import { checkContent } from "../src/detection/content.js";
import { checkLinks } from "../src/detection/links.js";
import { checkSender } from "../src/detection/sender.js";
import { buildPayload } from "../src/ai/payload.js";
import { sensitivities } from "../src/settings.js";
import { corpus, corpusOptions } from "./fixtures/corpus.js";

const CHECK_LIMIT_MS = 1500;
const RUNS = 3;

const lure =
  "Please confirm your password within 24 hours or your account will be suspended. Make the payment to our new bank account. ";
const filler =
  "Our quarterly newsletter covers office news, parking, the canteen menu and a reminder about the summer party. ";
const hosts = [
  "paypa1.com",
  "evil-site.example",
  "192.0.2.10",
  "bit.ly",
  "example.r.us-west-1.awstrack.me",
  "shop.example",
];

const worstCases = {
  "25,000 characters": {
    sender: { name: "PayPal Security", address: "alert@paypal-verify.example" },
    links: [{ text: "paypal.com", href: "https://evil-site.example/login" }],
    text: (filler.repeat(120) + lure.repeat(40)).slice(0, 25_000),
    attachments: ["invoice.pdf.html", "statement.docm"],
  },
  "1,000 links": {
    sender: { name: "Newsletter", address: "news@list.example" },
    links: Array.from({ length: 1000 }, (_, index) => ({
      text: index % 3 ? "Read more" : `shop${index}.example/offer`,
      href: `https://${index % 7 ? `${hosts[index % hosts.length]}` : `tracker${index}.example`}/item/${index}?ref=${"x".repeat(index % 50)}`,
    })),
    text: filler.repeat(200),
    attachments: [],
  },
  "multilingual claim lead-in": {
    sender: { name: "x", address: "x@x.example" },
    links: [],
    text: "wir sind " + "das ".repeat(15000),
    attachments: [],
  },
  "both at once": {
    sender: { name: "Microsoft Account Team", address: "security@micr0soft.example" },
    links: Array.from({ length: 1000 }, (_, index) => ({
      text: "Sign in to microsoft.com",
      href: `https://login-${index}.example/signin`,
    })),
    text: (lure + filler).repeat(120).slice(0, 25_000),
    attachments: Array.from({ length: 50 }, (_, index) => `file-${index}.zip`),
  },
};

function best(run) {
  let fastest = Infinity;
  for (let index = 0; index < RUNS; index++) {
    const start = performance.now();
    run();
    fastest = Math.min(fastest, performance.now() - start);
  }
  return fastest;
}

function parts(snapshot) {
  const domainBrand = checkSender(snapshot.sender, defaultCatalog);
  return {
    sender: best(() => checkSender(snapshot.sender, defaultCatalog)),
    wording: best(() =>
      checkContent(snapshot.text, domainBrand.domain, domainBrand.brand, defaultCatalog.brands, {
        freeMail: defaultCatalog.freeMail,
      }),
    ),
    links: best(() =>
      checkLinks(snapshot.links, defaultCatalog, domainBrand.brand, {
        senderOrganization: domainBrand.domain?.organization,
      }),
    ),
    files: best(() => checkAttachments(snapshot.attachments, snapshot.text)),
  };
}

const largest = [...corpus]
  .sort((a, b) => JSON.stringify(b.snapshot).length - JSON.stringify(a.snapshot).length)
  .slice(0, 5);
const cases = [
  ...largest.map((entry) => [entry.id, entry.snapshot, corpusOptions(entry)]),
  ...Object.entries(worstCases).map(([name, snapshot]) => [name, snapshot, {}]),
];

for (const [name, snapshot, options] of cases) {
  test(`speed budget: ${name}`, (t) => {
    for (const sensitivity of Object.keys(sensitivities)) {
      const result = analyzeMessage(snapshot, { ...options, sensitivity });
      const total = best(() =>
        buildPayload({ result: analyzeMessage(snapshot, { ...options, sensitivity }), snapshot }),
      );
      const timings = parts(snapshot);
      const [slowest, slowestMs] = Object.entries(timings).sort(([, a], [, b]) => b - a)[0];
      t.diagnostic(
        `${sensitivity}: ${total.toFixed(1)} ms (slowest part ${slowest} ${slowestMs.toFixed(1)} ms; label ${result.label})`,
      );
      assert.ok(
        total < CHECK_LIMIT_MS,
        `${name} at ${sensitivity} took ${total.toFixed(0)} ms; slowest part: ${slowest} (${slowestMs.toFixed(0)} ms)`,
      );
    }
  });
}

// Relative budget: the fixed limit above only catches a large slowdown, so each worst case is also
// timed against a reference workload measured in the same run. The reference uses only the language's own string,
// pattern and address parsing (no project code), so it follows the machine's speed and not the detector's. Each
// case may take at most RATIO_HEADROOM times the ratio it measured when the limit was set (BASELINE_RATIOS): a
// change that doubles a worst-case check fails, while the run-to-run spread (about 5% over twenty runs when this
// was set) stays well inside the headroom. Rerun with the diagnostics and update BASELINE_RATIOS when a deliberate
// change makes a case slower.
// Measured on 2026-11-25 after the mailbox-notice, redirect, download-link and Gmail-notice rules were added (they
// made each case about a quarter slower than the first baseline of 0.25, 1.75, 0.7 and 1.9).
const BASELINE_RATIOS = {
  "25,000 characters": 0.3,
  "1,000 links": 2.2,
  "multilingual claim lead-in": 0.82,
  "both at once": 2.42,
};
const RATIO_HEADROOM = 1.6;
// The build server (Node 24 on Linux) measures 1.2 to 1.66 times the ratios above, which left it too little headroom:
// one run failed at 1.64 times. These are the highest ratios of six CI runs on 2026-12-10, with the AI payload in the
// timed work. Even from the lowest of those runs, a doubling exceeds the headroom.
const LINUX_BASELINE_RATIOS = {
  "25,000 characters": 0.43,
  "1,000 links": 3.42,
  "multilingual claim lead-in": 1.21,
  "both at once": 4.02,
};
const platformBaselines = process.platform === "linux" ? LINUX_BASELINE_RATIOS : BASELINE_RATIOS;
const RELATIVE_RUNS = 9;
const referenceText = (filler.repeat(150) + lure.repeat(30)).slice(0, 25_000);
const referencePatterns = [
  /\b(?:password|account|payment)\b/giu,
  /\b\w+ing\b/giu,
  /[^\p{L}\p{N}\s]/gu,
  /\b(?:the|a|an) \w+/giu,
  /(?:https?:\/\/)?[\w-]+(?:\.[\w-]+)+/giu,
  /\s{2,}/gu,
];

function referenceRound() {
  let total = 0;
  for (const pattern of referencePatterns) total += (referenceText.match(pattern) ?? []).length;
  total += referenceText.normalize("NFKD").toLowerCase().split(/\s+/u).length;
  for (let index = 0; index < 1000; index++)
    total += new URL(`https://host${index % 50}.example/item/${index}?ref=${index}`).hostname.length;
  return total;
}

// About fifteen milliseconds on a current laptop: long enough for the timer, short enough to repeat.
function reference() {
  let total = 0;
  for (let round = 0; round < 20; round++) total += referenceRound();
  return total;
}

const checkCase = (snapshot) => () =>
  buildPayload({ result: analyzeMessage(snapshot, { sensitivity: "standard" }), snapshot });

function speedRatios() {
  const runs = Object.entries(worstCases).map(([name, snapshot]) => [name, checkCase(snapshot)]);
  reference();
  for (const [, run] of runs) run();
  let referenceMs = Infinity;
  const caseMs = Object.fromEntries(runs.map(([name]) => [name, Infinity]));
  // Interleaved, so a slow moment on the machine affects both sides alike.
  for (let index = 0; index < RELATIVE_RUNS; index++) {
    referenceMs = Math.min(referenceMs, best(reference));
    for (const [name, run] of runs) caseMs[name] = Math.min(caseMs[name], best(run));
  }
  return { referenceMs, ratios: Object.fromEntries(runs.map(([name]) => [name, caseMs[name] / referenceMs])) };
}

test("speed budget: each worst case stays within its multiple of a reference workload", (t) => {
  const { referenceMs, ratios } = speedRatios();
  t.diagnostic(
    `reference ${referenceMs.toFixed(2)} ms; ratios ${JSON.stringify(Object.fromEntries(Object.entries(ratios).map(([name, ratio]) => [name, Number(ratio.toFixed(3))])))}`,
  );
  for (const [name, ratio] of Object.entries(ratios)) {
    const baseline = platformBaselines[name];
    const limit = baseline * RATIO_HEADROOM;
    assert.ok(
      ratio < limit,
      `${name} took ${ratio.toFixed(2)} times the reference workload (limit ${limit.toFixed(2)}, ` +
        `${(ratio / baseline).toFixed(2)} times its baseline on this platform)`,
    );
  }
});
