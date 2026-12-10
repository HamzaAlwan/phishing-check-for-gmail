import assert from "node:assert/strict";
import test from "node:test";
import { inspectHeaders } from "../src/detection/headers.js";
import { sanitizeExcerpt } from "../src/ai/signals.js";
import { loadGmailHeaders } from "../src/providers/gmail-original.js";
import { checkAttachments } from "../src/detection/attachments.js";

// Keeps the fastest of three runs. A slow pattern is slow every time;
// a busy machine during the parallel test run slows only some of them.
function timed(run) {
  let result;
  let ms = Infinity;
  for (let attempt = 0; attempt < 3; attempt++) {
    const start = performance.now();
    result = run();
    ms = Math.min(ms, performance.now() - start);
  }
  return { result, ms };
}

function source(from) {
  return ["Received: from mail.example by mx.google.com", `From: ${from}`, "Subject: hi", "", "body"].join("\r\n");
}

test("From header with a long whitespace run inside angle brackets is parsed quickly", () => {
  const from = `"a" <${" ".repeat(4000)}x@y.example${" ".repeat(4000)}>`;
  const { ms } = timed(() => inspectHeaders(source(from), { address: "x@y.example" }, { fromGmail: true }));
  assert.ok(ms < 250, `took ${ms.toFixed(0)} ms`);
});

test("From header parsing still accepts the common mailbox shapes", () => {
  for (const from of ["Name <a@b.example>", '"Quoted, Name" <a@b.example>', "a@b.example", "Name < a@b.example >"]) {
    const result = inspectHeaders(source(from), { address: "a@b.example" }, { fromGmail: true });
    assert.equal(result.status, "strong", from);
  }
  assert.equal(
    inspectHeaders(source("Name <nobody>"), { address: "a@b.example" }, { fromGmail: true }).status,
    "rejected",
  );
});

test("sanitizeExcerpt handles a whitespace-heavy 64,000 character line quickly", () => {
  for (const line of [" ".repeat(64000), "a ".repeat(32000), "- ".repeat(32000), `x${" ".repeat(63998)}x`]) {
    const { ms } = timed(() => sanitizeExcerpt(line));
    assert.ok(ms < 250, `took ${ms.toFixed(0)} ms`);
  }
});

test("sanitizeExcerpt handles long dotted address-like runs quickly", () => {
  for (const line of ["a.".repeat(32000), `${"a.".repeat(16000)}@${"b.".repeat(16000)}`, `${"a".repeat(32000)}@`]) {
    const { ms } = timed(() => sanitizeExcerpt(line));
    assert.ok(ms < 250, `took ${ms.toFixed(0)} ms`);
  }
});

test("sanitizeExcerpt still masks emails", () => {
  assert.equal(sanitizeExcerpt("write to jo.smith+x@mail.example.com now").text, "write to [email] now");
});

test("the Gmail original reader scans streamed HTML without rescanning the prefix", async () => {
  const realFetch = globalThis.fetch;
  const realDocument = globalThis.document;
  globalThis.document = { querySelectorAll: () => [] };
  const total = 250 * 1024;
  const unit = "<pre ";
  const chunk = new TextEncoder().encode(unit.repeat(Math.floor(16384 / unit.length)));
  let sent = 0;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    redirected: false,
    url: "",
    headers: new Headers({ "content-type": "text/html; charset=utf-8" }),
    body: {
      getReader: () => ({
        read: async () => (sent >= total ? { done: true } : ((sent += chunk.length), { done: false, value: chunk })),
        cancel: async () => {},
      }),
    },
  });
  try {
    const start = performance.now();
    const result = await loadGmailHeaders(
      { id: "msg-f:123", legacyId: "" },
      { origin: "https://mail.google.com", pathname: "/mail/u/0/" },
      new AbortController().signal,
    );
    const ms = performance.now() - start;
    assert.equal(result.status, "unreadable");
    assert.ok(ms < 500, `took ${ms.toFixed(0)} ms`);
  } finally {
    globalThis.fetch = realFetch;
    globalThis.document = realDocument;
  }
});

test("the Gmail original reader returns the first complete pre block", async () => {
  const realFetch = globalThis.fetch;
  const realDocument = globalThis.document;
  globalThis.document = { querySelectorAll: () => [] };
  const page = "<html><pre>Subject: x\nFrom: a@b.example\n\nbody</pre><pre>From: later@b.example\n\n</pre></html>";
  const bytes = new TextEncoder().encode(page);
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    redirected: false,
    url: "",
    headers: new Headers({ "content-type": "text/html" }),
    body: {
      getReader: () => {
        let done = false;
        return {
          read: async () => (done ? { done: true } : ((done = true), { done: false, value: bytes })),
          cancel: async () => {},
        };
      },
    },
  });
  try {
    const result = await loadGmailHeaders(
      { id: "msg-f:123" },
      { origin: "https://mail.google.com", pathname: "/mail/u/0/" },
      new AbortController().signal,
    );
    assert.equal(result.status, "loaded");
    assert.match(result.source, /^Subject: x\nFrom: a@b\.example$/u);
  } finally {
    globalThis.fetch = realFetch;
    globalThis.document = realDocument;
  }
});

test("multi-mailbox and malformed angle forms stay rejected", () => {
  const cases = [
    ["Real Bank <alerts@bank.example>, x <attacker@evil.example>", "attacker@evil.example"],
    ["Real Bank <alerts@bank.example>, x <attacker@evil.example>", "alerts@bank.example"],
    ["x <attacker@evil.example>, Real Bank <alerts@bank.example>", "alerts@bank.example"],
    ["Real, Bank <alerts@bank.example>", "alerts@bank.example"],
    ["Name <<a@b.example>", "a@b.example"],
    ["Name <x@y.example> <a@b.example>", "a@b.example"],
  ];
  for (const [from, address] of cases) {
    assert.equal(inspectHeaders(source(from), { address }, { fromGmail: true }).status, "rejected", from);
  }
  const reply = inspectHeaders(
    ["Received: x", "From: A <a@b.example>", "Reply-To: Real <r@x.example>, <evil@e.example>", "", "b"].join("\r\n"),
    { address: "a@b.example" },
    { fromGmail: true },
  );
  assert.equal(reply.headers.replyTo, null);
});

test("the Gmail original reader loads a block split at every byte offset", async () => {
  const realFetch = globalThis.fetch;
  const realDocument = globalThis.document;
  globalThis.document = { querySelectorAll: () => [] };
  const bytes = new TextEncoder().encode(
    "<html><p>x</p><pre>Subject: x\nFrom: a@b.example\n\nbody</pre><textarea>q</textarea></html>",
  );
  const bytesB = new TextEncoder().encode("<html><textarea>Subject: x\nFrom: a@b.example\n\nbody</textarea></html>");
  try {
    for (const data of [bytes, bytesB]) {
      for (let cut = 1; cut < data.length; cut++) {
        const chunks = [data.slice(0, cut), data.slice(cut)];
        globalThis.fetch = async () => ({
          ok: true,
          status: 200,
          redirected: false,
          url: "",
          headers: new Headers({ "content-type": "text/html" }),
          body: {
            getReader: () => {
              let i = 0;
              return {
                read: async () => (i >= 2 ? { done: true } : { done: false, value: chunks[i++] }),
                cancel: async () => {},
              };
            },
          },
        });
        const result = await loadGmailHeaders(
          { id: "msg-f:123" },
          { origin: "https://mail.google.com", pathname: "/mail/u/0/" },
          new AbortController().signal,
        );
        assert.equal(result.status, "loaded", `cut at ${cut}`);
      }
    }
  } finally {
    globalThis.fetch = realFetch;
    globalThis.document = realDocument;
  }
});

test("sanitizeExcerpt masks long addresses fully", () => {
  assert.equal(sanitizeExcerpt(`x@${"a".repeat(300)}.com`).text, "[email]");
  assert.equal(sanitizeExcerpt(`${"x".repeat(70)}@ex.com`).text, "[email]");
  assert.equal(sanitizeExcerpt(`me@x.${"a".repeat(30)}`).text, "[email]");
});

test("a long attachment name of dots and spaces is checked quickly", () => {
  // A trailing run that ends before the last character is the slow shape for a backtracking regex.
  for (const name of ["a" + ". ".repeat(32000), ". ".repeat(32000) + "a"]) {
    const { result, ms } = timed(() => checkAttachments([name], ""));
    assert.deepEqual(result, []);
    assert.ok(ms < 50, `took ${ms.toFixed(0)} ms`);
  }
  assert.equal(checkAttachments(["invoice.exe. . ."], "")[0]?.code, "attachment-risky-type");
});

// New wording, link and attachment rules from the audit: each must stay linear on long hostile input.
test("audit wording rules handle long hostile sentences quickly", async () => {
  const { checkContent } = await import("../src/detection/content.js");
  const inputs = [
    "to keep " + "a ".repeat(30000),
    "to keep " + "x".repeat(60000) + ",",
    "click the link below and ".repeat(2000),
    "Purchase " + " ".repeat(60000) + "x",
    "por favor confirme " + "y no ".repeat(10000),
    "John, ".repeat(10000) + "I need you to",
    "call " + "1 ".repeat(30000),
    "renewed charge " + "+1 (".repeat(15000),
    "code " + "1".repeat(60000),
  ];
  for (const text of inputs) {
    const { ms } = timed(() => checkContent(text, null, null, []));
    assert.ok(ms < 250, `took ${ms.toFixed(0)} ms for ${text.slice(0, 20)}`);
  }
});

test("mailbox-notice wording and the reader's address are read in linear time", async () => {
  const { checkContent } = await import("../src/detection/content.js");
  const { analyzeMessage } = await import("../src/detection/analyze.js");
  const inputs = [
    "password " + "a ".repeat(30000),
    "password " + "x".repeat(60000) + " expires",
    "credentials" + " .".repeat(30000),
    "keep using your " + "email ".repeat(10000) + "same password",
    "pending " + "(1) ".repeat(15000),
    "incoming ".repeat(7000) + "pending messages",
    "re-validat" + "e".repeat(60000),
    "your mailbox is " + "99% ".repeat(15000) + "full",
    "messages are " + "held ".repeat(12000),
  ];
  for (const text of inputs) {
    const { ms } = timed(() => checkContent(text, null, null, []));
    assert.ok(ms < 250, `took ${ms.toFixed(0)} ms for ${text.slice(0, 20)}`);
  }
  const snapshot = {
    sender: { name: "x", address: "a@elsewhere.example" },
    links: [{ text: "x", href: "https://site.example/" }],
    text: "your mailbox is full " + "me@own.example".repeat(4000),
    attachments: [],
  };
  const { ms } = timed(() => analyzeMessage(snapshot, { ownAddress: "me@own.example" + "e".repeat(5000) }));
  assert.ok(ms < 250, `took ${ms.toFixed(0)} ms`);
});

test("audit archive-claim rules handle long hostile text quickly", () => {
  for (const text of [
    "heslo je " + " ".repeat(60000),
    "mot de passe" + " :".repeat(30000),
    "nicht ".repeat(10000) + "verschlüsselt archiv",
    "passwort lautet " + "x".repeat(60000),
  ]) {
    const { ms } = timed(() => checkAttachments(["a.zip"], text));
    assert.ok(ms < 250, `took ${ms.toFixed(0)} ms`);
  }
});

test("audit multilingual link and claim cues handle long hostile text quickly", async () => {
  const { hasSignInCue, inspectLink } = await import("../src/detection/links.js");
  const { analyzeMessage } = await import("../src/detection/analyze.js");
  const long = [
    "wir sind " + "das ".repeat(15000),
    "jmenem ".repeat(8000),
    "anmelden".repeat(7000),
    "abrir " + "o ".repeat(30000),
  ];
  for (const text of long) {
    let { ms } = timed(() => hasSignInCue(text, new URL("https://x.example/")));
    assert.ok(ms < 250, `sign-in took ${ms.toFixed(0)} ms`);
    ({ ms } = timed(() => inspectLink({ text, href: "https://x.example/" }, { brands: [] })));
    assert.ok(ms < 250, `download took ${ms.toFixed(0)} ms`);
    // Best of three, so a garbage-collection pause while the whole suite runs in parallel doesn't fail a linear pattern.
    ms = Math.min(
      ...[0, 1, 2].map(
        () =>
          timed(() =>
            analyzeMessage({ sender: { name: "x", address: "x@x.example" }, links: [], text, attachments: [] }),
          ).ms,
      ),
    );
    // One combined pattern scans the text once; the old one-pattern-per-alias loop took 270-520 ms here.
    assert.ok(ms < 100, `claim took ${ms.toFixed(0)} ms`);
  }
});

test("AI redaction and reason cleaning stay linear on long hostile text", async () => {
  const { redactSecrets } = await import("../src/ai/payload.js");
  const { cleanReason } = await import("../src/ai/opinion.js");
  for (const text of [
    "password " + " ".repeat(60000),
    "code: ".repeat(10000),
    "PIN " + "1 ".repeat(30000),
    "heslo je ".repeat(7000),
    "verification code " + "1234-".repeat(12000),
    "a".repeat(60000),
  ]) {
    const { ms } = timed(() => redactSecrets(text));
    assert.ok(ms < 250, `redaction took ${ms.toFixed(0)} ms`);
  }
  for (const text of ["a.".repeat(250), "1 ".repeat(250), "www." + "a".repeat(496), "+(".repeat(250)]) {
    const { ms } = timed(() => cleanReason(text));
    assert.ok(ms < 50, `cleaning took ${ms.toFixed(0)} ms`);
  }
});

test("display-name addresses and mixed-alphabet labels are read in linear time", async () => {
  const { nameAddressFinding } = await import("../src/detection/sender.js");
  const { mixedScript } = await import("../src/detection/scripts.js");
  const { senderDomain } = await import("../src/detection/domains.js");
  const domain = senderDomain("x@elsewhere.example");
  for (const name of [
    "a@".repeat(30000),
    "@".repeat(60000),
    "a".repeat(60000) + "@",
    "via ".repeat(15000),
    "a@b.".repeat(15000),
    " ".repeat(60000) + "x",
  ]) {
    const { ms } = timed(() => nameAddressFinding(name, domain));
    assert.ok(ms < 250, `name took ${ms.toFixed(0)} ms`);
  }
  for (const host of [
    "а".repeat(60) + "a.example",
    "a-".repeat(30) + "о.example",
    ("а".repeat(60) + ".").repeat(4) + "com",
  ]) {
    const { ms } = timed(() => mixedScript(senderDomain("x@" + host)));
    assert.ok(ms < 250, `label took ${ms.toFixed(0)} ms`);
  }
});

test("carried addresses and redirect targets are read in linear time", async () => {
  const { carriedAddress, unwrapRedirect } = await import("../src/detection/trackers.js");
  for (const href of [
    "https://out.example/go?" + "a=http%3a&".repeat(4000),
    "https://out.example/go?u=" + "http%3A%2F%2F".repeat(5000),
    "https://l.facebook.com/l.php?u=" + "%25".repeat(20000),
    "https://out.example/?" + "x".repeat(60000),
  ]) {
    const url = new URL(href);
    const { ms } = timed(() => [carriedAddress(url), unwrapRedirect(url)]);
    assert.ok(ms < 250, `took ${ms.toFixed(0)} ms`);
  }
});

test("file types and document labels in links are read in linear time", async () => {
  const { linkFileKind } = await import("../src/detection/attachments.js");
  const { checkLinks } = await import("../src/detection/links.js");
  const { defaultCatalog } = await import("../src/detection/catalog.js");
  for (const name of [".".repeat(60000), "a.".repeat(30000), "a".repeat(60000) + ".exe", ". ".repeat(30000) + "x"]) {
    const { ms } = timed(() => linkFileKind(name));
    assert.ok(ms < 250, `type took ${ms.toFixed(0)} ms`);
  }
  for (const text of [
    "invoice".repeat(9000),
    "pay ".repeat(15000) + "slip",
    "a".repeat(60000),
    "voice ".repeat(10000),
  ]) {
    const { ms } = timed(() => checkLinks([{ text, href: "https://x.example/a.exe" }], defaultCatalog, null, {}));
    assert.ok(ms < 250, `label took ${ms.toFixed(0)} ms`);
  }
});

test("Typeform account labels are read in linear time", async () => {
  const { ACCOUNT_LABEL, userContentPage } = await import("../src/detection/platforms.js");
  for (const label of ["a".repeat(60000), "a-".repeat(30000) + "!", "-".repeat(60000) + "."]) {
    const { ms } = timed(() => ACCOUNT_LABEL.test(label));
    assert.ok(ms < 250, `label took ${ms.toFixed(0)} ms`);
  }
  const { ms } = timed(() =>
    userContentPage(new URL("https://" + "a".repeat(60) + ".typeform.com/to/" + "x".repeat(60000))),
  );
  assert.ok(ms < 250, `page took ${ms.toFixed(0)} ms`);
});

test("callback boilerplate wording is read in linear time", async () => {
  const { checkContent } = await import("../src/detection/content.js");
  const lead = "Charged $499.99, call 1-800-555-0100 to cancel. ";
  for (const text of [
    lead + "unauthorized use " + "x ".repeat(30000) + "is prohibited",
    lead + "unauthorized use ".repeat(4000),
    lead + "unauthorised access" + " is".repeat(20000),
    lead + "to cancel your subscription to " + "this ".repeat(12000),
    lead + "want to   cancel " + "\n".repeat(60000) + "subscription",
  ]) {
    const { ms } = timed(() => checkContent(text, null, null, []));
    assert.ok(ms < 250, `took ${ms.toFixed(0)} ms for ${text.slice(48, 70)}`);
  }
});

test("brand-opening link cues and the opening are read in linear time", async () => {
  const { actionLinksAway } = await import("../src/detection/links.js");
  const { defaultCatalog } = await import("../src/detection/catalog.js");
  const { analyzeMessage } = await import("../src/detection/analyze.js");
  const brand = defaultCatalog.brands[0];
  for (const text of ["sign ".repeat(12000), "log-".repeat(15000) + "x", "update".repeat(10000), " ".repeat(60000)]) {
    const { ms } = timed(() => actionLinksAway([{ text, href: "https://x.example/a" }], defaultCatalog, [], brand));
    assert.ok(ms < 250, `link took ${ms.toFixed(0)} ms`);
  }
  for (const text of ["amazon ".repeat(9000), "a".repeat(60000), "your amazon prime " + "netflix".repeat(8000)]) {
    const { ms } = timed(() =>
      analyzeMessage({
        sender: { name: "x", address: "x@elsewhere.example" },
        links: [{ text: "Update", href: "https://site.example/" }],
        text,
        attachments: [],
      }),
    );
    assert.ok(ms < 250, `opening took ${ms.toFixed(0)} ms`);
  }
});

test("look-alike name folding, relayed names and sharer addresses are read in linear time", async () => {
  const { sameShapeLatin, foldConfusables } = await import("../src/detection/normalize.js");
  const { checkSender } = await import("../src/detection/sender.js");
  const { defaultCatalog } = await import("../src/detection/catalog.js");
  for (const value of ["aI".repeat(30000), "a" + "I".repeat(60000), "Ll".repeat(30000), "В".repeat(60000)]) {
    const { ms } = timed(() => foldConfusables(sameShapeLatin(value)));
    assert.ok(ms < 250, `fold took ${ms.toFixed(0)} ms`);
  }
  for (const name of [
    " ".repeat(60000) + "x",
    "(via a) ".repeat(7000) + "x",
    "(via " + "a".repeat(60000),
    "MеtaMаsk ".repeat(6000),
  ]) {
    const { ms } = timed(() =>
      checkSender({ name, address: "drive-shares-dm-noreply@google.com" }, defaultCatalog, {
        text: "a".repeat(30000) + "@" + "b".repeat(30000),
      }),
    );
    assert.ok(ms < 250, `name took ${ms.toFixed(0)} ms`);
  }
});

test("a host with invalid punycode is checked without throwing, as link and as sender", async () => {
  const { analyzeMessage } = await import("../src/detection/analyze.js");
  const { senderVerdict } = await import("../src/detection/list-verdict.js");
  const { linkWarning } = await import("../src/detection/click-risk.js");
  for (const host of ["xn--0.com", "xn--a-b.com", "xn--99999999999.com"]) {
    const link = { text: "click", href: `https://${host}/` };
    const asLink = analyzeMessage({
      sender: { name: "Bob", address: "x@ok.example" },
      links: [link],
      text: "hi",
      attachments: [],
    });
    assert.equal(asLink.status, "checked", host);
    const warning = linkWarning(link, asLink, { senderAddress: "x@ok.example" });
    assert.ok(warning === null || typeof warning.kind === "string", host);
    const sender = { name: "Bob", address: `x@${host}` };
    const asSender = analyzeMessage({ sender, links: [], text: "hi", attachments: [] });
    assert.equal(asSender.status, "checked", host);
    assert.ok(senderVerdict(sender) !== undefined, host);
  }
  // The fallback reads an undecodable label as written, so a brand inside it is still caught: "xn--paypal-login-0"
  // does not decode, and its written tokens (PayPal plus a service word) make a combosquat. An empty fallback would
  // lose both findings.
  const host = "xn--paypal-login-0.com";
  const link = { text: "click", href: `https://${host}/` };
  const asLink = analyzeMessage({ sender: { name: "Bob", address: "x@ok.example" }, links: [link], text: "hi" });
  assert.ok(
    asLink.findings.some(({ code, brand }) => code === "link-lookalike" && brand === "PayPal"),
    JSON.stringify(asLink.findings.map(({ code }) => code)),
  );
  const asSender = analyzeMessage({ sender: { name: "Bob", address: `x@${host}` }, links: [], text: "hi" });
  assert.ok(
    asSender.findings.some(({ code }) => code === "sender-lookalike"),
    JSON.stringify(asSender.findings.map(({ code }) => code)),
  );
});
