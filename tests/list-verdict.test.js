// Message-list markers: which senders a list row may be marked for, from the name and address alone.
import assert from "node:assert/strict";
import test from "node:test";
import { listVerdict, MARKING_FINDINGS } from "../src/detection/list-verdict.js";
import { analyzeMessage } from "../src/detection/analyze.js";
import { riskLabel } from "../src/settings.js";

const marked = [
  // A look-alike domain marks on its own, with or without a brand in the name.
  { name: "PayPal", address: "service@paypal-account-review.com", code: "sender-lookalike" },
  { name: "Billing", address: "alerts@we11sfargo.com", code: "sender-lookalike" },
  {
    name: "Microsoft account team",
    address: "account-security-noreply@micros0ft-online.com",
    code: "sender-lookalike",
  },
  // A brand name on a free mail address: the name claim plus the free provider reach Suspicious from the sender alone.
  { name: "PayPal Service", address: "paypal.help.desk@gmail.com", code: "sender-brand-mismatch" },
  { name: "Netflix", address: "netflix.billing.team@outlook.com", code: "sender-brand-mismatch" },
];

const notMarked = [
  ["newsletter through a mailing service", { name: "Local Bakery", address: "news@mail.localbakery.example" }],
  ["brand newsletter on its own mail domain", { name: "Netflix", address: "info@mailer.netflix.com" }],
  ["mailing list", { name: "Jane Doe via dev-announce", address: "dev-announce@googlegroups.com" }],
  ["help-desk tool", { name: "Acme Support", address: "support@acme.zendesk.com" }],
  ["colleague", { name: "Petra Novak", address: "petra.novak@company.example" }],
  ["brand's genuine domain", { name: "PayPal", address: "service@paypal.com" }],
  ["brand's genuine subdomain", { name: "Apple", address: "no_reply@email.apple.com" }],
  ["regional brand domain", { name: "Amazon.de", address: "bestellbestaetigung@amazon.de" }],
  ["regional brand domain, plain name", { name: "Amazon", address: "order-update@amazon.co.uk" }],
  // Rules the corpus never saw fire on legitimate mail can still meet a business name that only contains a brand word:
  // the name claim alone is 24 points, below a warning at Standard, so it never marks a row.
  [
    "display name that merely contains a brand word",
    { name: "Apple Valley Farm Market", address: "news@applevalleyfarm.com" },
  ],
  [
    "brand name on an unrelated domain, no other sign",
    { name: "DHL Express", address: "notice@parcel-tracking-center.com" },
  ],
  ["no address", { name: "Draft", address: "" }],
  ["the user's own address", { name: "me", address: "owner@company.example" }],
];

const options = { allowlist: [], ownAddress: "owner@company.example" };

test("only look-alike domains and brand claims from free mail are marking findings", () => {
  assert.deepEqual([...MARKING_FINDINGS].sort(), ["sender-brand-mismatch", "sender-lookalike"]);
});

for (const { name, address, code } of marked) {
  test(`marks ${name} <${address}> for ${code}`, () => {
    const verdict = listVerdict([{ name, address }], options);
    assert.equal(verdict?.code, code);
    assert.ok(verdict.label.length > 0 && verdict.tooltip.length > 0);
  });

  test(`the open message for ${address} shows the same finding at Suspicious or above`, () => {
    const result = analyzeMessage(
      { sender: { name, address }, links: [], text: "Hello", attachments: [] },
      { sensitivity: "standard", allowlist: [], ownAddress: options.ownAddress },
    );
    assert.ok(
      result.findings.some((finding) => finding.code === code),
      JSON.stringify(result.findings),
    );
    assert.notEqual(riskLabel(result.score, "standard"), "Safe");
  });
}

for (const [label, sender] of notMarked) {
  test(`does not mark a ${label}`, () => {
    assert.equal(listVerdict([sender], options), null);
  });
}

test("a trusted sender is never marked, by address or by domain", () => {
  const sender = { name: "Amazon", address: "order@amazon-orders.example" };
  assert.equal(listVerdict([sender], options)?.code, "sender-lookalike");
  assert.equal(listVerdict([sender], { ...options, allowlist: ["order@amazon-orders.example"] }), null);
  assert.equal(listVerdict([sender], { ...options, allowlist: ["amazon-orders.example"] }), null);
});

test("the wording names the reason, says it is about the sender only, and what to do", () => {
  const lookalike = listVerdict([{ name: "PayPal", address: "service@paypal-account-review.com" }], options);
  assert.equal(
    lookalike.tooltip,
    "Sender check only: the address is on paypal-account-review.com, which looks like PayPal but isn’t one of PayPal’s domains. Open the message to see the full check.",
  );
  assert.equal(lookalike.label, "Suspicious sender: the address looks like PayPal but isn’t one of its domains");
  const mismatch = listVerdict([{ name: "PayPal Service", address: "paypal.help.desk@gmail.com" }], options);
  assert.equal(
    mismatch.tooltip,
    "Sender check only: the name says PayPal, but the address is a free gmail.com address. Open the message to see the full check.",
  );
  assert.equal(mismatch.label, "Suspicious sender: the name says PayPal, but the address is a free email address");
  for (const text of [lookalike.tooltip, lookalike.label, mismatch.tooltip, mismatch.label]) {
    assert.doesNotMatch(text, /phishing|scam|malicious|fraud|safe|checked/iu);
  }
});

test("a conversation with several senders is marked for the one that qualifies, and says so", () => {
  const verdict = listVerdict(
    [
      { name: "me", address: "owner@company.example" },
      { name: "Petra Novak", address: "petra.novak@company.example" },
      { name: "PayPal", address: "service@paypal-account-review.com" },
    ],
    options,
  );
  assert.equal(verdict.code, "sender-lookalike");
  assert.match(verdict.tooltip, /^Sender check only, for one sender in this conversation \(PayPal\): /u);
  assert.equal(
    listVerdict(
      [
        { name: "me", address: "owner@company.example" },
        { name: "Petra Novak", address: "petra.novak@company.example" },
      ],
      options,
    ),
    null,
  );
});

test("a look-alike outranks a brand claim when a conversation has both", () => {
  const verdict = listVerdict(
    [
      { name: "PayPal Service", address: "paypal.help.desk@gmail.com" },
      { name: "Netflix", address: "support@netflix-billing.example" },
    ],
    options,
  );
  assert.equal(verdict.code, "sender-lookalike");
});

test("names and addresses that are not strings or are very long are handled quietly", () => {
  assert.equal(listVerdict([{ name: null, address: undefined }], options), null);
  assert.equal(listVerdict([], options), null);
  assert.equal(listVerdict(undefined, options), null);
  const long = listVerdict(
    [{ name: "PayPal " + "x".repeat(5000), address: "service@paypal-account-review.com" }],
    options,
  );
  assert.equal(long.code, "sender-lookalike");
});

test("no legitimate corpus sender would mark a row, and every marked phishing sender opens to the same finding", async (t) => {
  const { corpus, corpusOptions } = await import("./fixtures/corpus.js");
  let markedPhish = 0;
  let phish = 0;
  for (const entry of corpus) {
    const settings = corpusOptions(entry);
    const verdict = listVerdict([entry.snapshot.sender], {
      allowlist: settings.allowlist,
      ownAddress: settings.ownAddress,
    });
    if (entry.kind === "legit") {
      assert.equal(verdict, null, entry.id);
      continue;
    }
    phish++;
    if (!verdict) continue;
    markedPhish++;
    const result = analyzeMessage(entry.snapshot, settings);
    assert.ok(
      result.findings.some(({ code }) => code === verdict.code),
      entry.id,
    );
  }
  // Shown as a test diagnostic: how many phishing senders in the test set a row would be marked for.
  assert.ok(markedPhish > 0 && markedPhish < phish, `${markedPhish} of ${phish}`);
  t.diagnostic(`list markers on the corpus: ${markedPhish} of ${phish} phishing senders marked`);
});

// One sender whose check throws must not stop the list markers' batch: the row it is on gets no marker, as a row with
// no finding, and the other rows are still read (verdictOf in src/ui/list-markers.js uses markerVerdict).
test("a sender check that throws gives no marker instead of an error", async () => {
  const { markerVerdict, senderVerdict } = await import("../src/detection/list-verdict.js");
  const broken = { brands: [{ name: "PayPal" }] };
  const sender = { name: "PayPal", address: "x@paypa1.com" };
  assert.throws(() => senderVerdict(sender, { catalog: broken }));
  assert.equal(markerVerdict(sender, { catalog: broken }), null);
  // Otherwise it is the sender's verdict.
  assert.deepEqual(markerVerdict(sender), senderVerdict(sender));
  assert.notEqual(markerVerdict(sender), null);
});

test("the list markers read each sender through markerVerdict", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/ui/list-markers.js", import.meta.url), "utf8");
  assert.match(source, /markerVerdict\(sender, options\)/u);
  assert.doesNotMatch(source, /\bsenderVerdict\(/u);
});
