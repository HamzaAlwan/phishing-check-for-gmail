import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { gmailReported, inspectHeaders, extractHeaderBlock } from "../src/detection/headers.js";

const sender = { name: "Jamie", address: "jamie@shop.example" };
const binding = {
  address: sender.address,
  messageId: "<test-1@shop.example>",
  date: Date.parse("Sun, 22 Nov 2026 06:00:00 +0000"),
};
const received =
  "Received: from relay.shop.example (relay.shop.example [192.0.2.10]) by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000";

function original(auth, extra = []) {
  return [
    "Delivered-To: test@recipient.example",
    received,
    "Received-SPF: fail",
    "Authentication-Results: mx.google.com;\r\n  " + auth,
    ...extra,
    'From: "Jamie, Team" (sender) <jamie@shop.example>',
    "Reply-To: Desk <desk@other.example>",
    "Date: Sun, 22 Nov 2026 06:00:00 +0000",
    "Message-ID: <test-1@shop.example>",
    "",
    "Text in body must stay out of the header block.",
  ].join("\r\n");
}

function check(source, identity = binding) {
  const imported = inspectHeaders(source, identity);
  return analyzeMessage({ sender, links: [], text: "", attachments: [] }, { headers: imported.headers });
}

test("a matching Gmail receiver block reports authentication and caps correlated failure points", () => {
  const source = original("spf=fail (test; reason); dkim=fail; dmarc=fail header.from=shop.example");
  const preview = inspectHeaders(source, binding);
  assert.equal(preview.status, "strong");
  const result = check(source);
  assert.equal(result.score, 40);
  assert.equal(result.authentication.source, "User-imported");
  assert.deepEqual(
    result.findings.map(({ code }) => code),
    ["header-reply-to", "header-spf", "header-dkim", "header-dmarc"],
  );
  assert.deepEqual(
    result.authentication.methods.map(({ status }) => status),
    ["fail", "fail", "fail"],
  );
  assert.equal(check(source, { address: sender.address, date: binding.date }).score, 40);
});

test("message matching rejects clear differences and keeps weak imports informational", () => {
  const source = original("spf=fail; dkim=pass; dmarc=fail");
  assert.equal(inspectHeaders(source, { ...binding, messageId: "<wrong@shop.example>" }).status, "rejected");
  assert.equal(inspectHeaders(source, { ...binding, address: "other@shop.example" }).status, "rejected");
  assert.equal(inspectHeaders(source, { address: sender.address, date: binding.date + 3600000 }).status, "rejected");
  assert.equal(inspectHeaders(source, { address: sender.address }).status, "weak");
  assert.equal(check(source, { address: sender.address }).score, 0);
  assert.equal(inspectHeaders(original("spf=pass", ["Message-ID: <wrong@shop.example>"]), binding).status, "rejected");
});

test("a Reply-To on the sender's own domain adds nothing and is not a finding; another organisation's adds fifteen", () => {
  const source = original("spf=pass; dkim=pass; dmarc=pass");
  const codes = (result) => result.findings.map(({ code }) => code);
  const same = check(source.replace("desk@other.example", "desk@help.shop.example"));
  assert.equal(same.score, 0);
  assert.deepEqual(codes(same), []);
  assert.equal(same.authentication.replyTo, "same-organization");
  assert.equal(check(source.replace("desk@other.example", "jamie@shop.example")).score, 0);
  const other = check(source);
  assert.equal(other.score, 15);
  assert.deepEqual(codes(other), ["header-reply-to"]);
  assert.equal(other.authentication.replyTo, "different-organization");
});

test("a notification that takes replies on a subdomain of the sender's domain scores zero", () => {
  const source = [
    "Delivered-To: test@recipient.example",
    "Received: from out.github.com (out.github.com [192.0.2.20]) by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
    "Authentication-Results: mx.google.com;\r\n  spf=pass; dkim=pass; dmarc=pass",
    "From: Octo Cat <notifications@github.com>",
    "Reply-To: example/repo <reply+ABC123TOKEN@reply.github.com>",
    "Date: Sun, 22 Nov 2026 06:00:00 +0000",
    "Message-ID: <example/repo/pull/1@github.com>",
    "",
    "Body",
  ].join("\r\n");
  const inspected = inspectHeaders(source, { address: "notifications@github.com" }, { fromGmail: true });
  assert.equal(inspected.status, "strong", inspected.error);
  const result = analyzeMessage(
    {
      sender: { name: "Octo Cat", address: "notifications@github.com" },
      links: [],
      text: "Octo Cat commented on your pull request.",
      attachments: [],
    },
    { headers: inspected.headers, allowlist: [] },
  );
  assert.equal(result.score, 0);
  assert.deepEqual(result.findings, []);
});

test("direct Gmail source requires the sender match and honors conflicting message identifiers", () => {
  const source = original("spf=pass; dkim=pass; dmarc=pass");
  assert.equal(inspectHeaders(source, { address: sender.address }, { fromGmail: true }).headers.source, "From Gmail");
  assert.equal(
    inspectHeaders(source, { ...binding, address: "other@shop.example" }, { fromGmail: true }).status,
    "rejected",
  );
  assert.equal(
    inspectHeaders(source, { ...binding, messageId: "<other@shop.example>" }, { fromGmail: true }).status,
    "rejected",
  );
});

test("headers carry where they came from beside the label shown for them", () => {
  const source = original("spf=pass; dkim=pass; dmarc=pass");
  const fetched = inspectHeaders(source, binding, { fromGmail: true }).headers;
  assert.equal(fetched.origin, "gmail");
  assert.equal(fetched.source, "From Gmail");
  const imported = inspectHeaders(source, binding).headers;
  assert.equal(imported.source, undefined);
  const result = (headers) => analyzeMessage({ sender, links: [], text: "", attachments: [] }, { headers });
  assert.deepEqual(
    [result(fetched).authentication.origin, result(fetched).authentication.source],
    ["gmail", "From Gmail"],
  );
  assert.deepEqual(
    [result(imported).authentication.origin, result(imported).authentication.source],
    ["imported", "User-imported"],
  );
  // Headers from before `origin` existed are read by their label, as before.
  const { origin: _drop, ...legacy } = fetched;
  assert.equal(result(legacy).authentication.origin, "gmail");
  assert.equal(result({ ...legacy, source: "Pasted" }).authentication.origin, "imported");
});

test("gmailReported is strong binding and Gmail's own report, nothing else", () => {
  assert.equal(gmailReported({ binding: "strong", context: "gmail" }), true);
  assert.equal(gmailReported({ binding: "weak", context: "gmail" }), false);
  assert.equal(gmailReported({ binding: "strong", context: "unavailable" }), false);
  assert.equal(gmailReported(null), false);
  assert.equal(gmailReported(undefined), false);
});

test("a directly retrieved Gmail message can have a different delivery time from its Date header", () => {
  const source = original("spf=pass; dkim=pass; dmarc=pass");
  const identity = { address: sender.address, date: binding.date + 3600000 };
  assert.equal(inspectHeaders(source, identity, { fromGmail: true }).headers?.source, "From Gmail");
  assert.equal(inspectHeaders(source, identity).status, "rejected");
});

test("indeterminate, repeated, and ambiguous reports add no authentication points", () => {
  const mixed = check(original("spf=softfail; dkim=fail; dkim=pass; dmarc=temperror"));
  assert.equal(mixed.score, 15);
  assert.deepEqual(
    mixed.authentication.methods.map(({ status }) => status),
    ["softfail", "pass", "temperror"],
  );
  const contradictory = check(original("spf=pass; spf=fail; dkim=none; dmarc=fail header.from=unrelated.example"));
  assert.deepEqual(
    contradictory.authentication.methods.map(({ status }) => status),
    ["unavailable", "none", "unavailable"],
  );
  const ambiguous = check(original("dmarc=fail", ["Authentication-Results: mx.google.com; dmarc=pass"]));
  assert.equal(ambiguous.score, 15);
  assert.equal(ambiguous.authentication.context, "unavailable");
  const unknown = check(
    original("dmarc=fail").replace(received, "Received: from relay.shop.example by mail.other.example; Sunday"),
  );
  assert.equal(unknown.score, 15);
  assert.equal(unknown.authentication.context, "unavailable");
});

test("header import bounds the header block and rejects malformed or duplicate identity fields", () => {
  const source = original("spf=pass");
  assert.ok(!extractHeaderBlock(source + "x".repeat(150000)).includes("Text in body"));
  assert.throws(() => extractHeaderBlock("Subject: " + "x".repeat(70000)), /too large/u);
  assert.equal(inspectHeaders(original("dkim=pass", ["From: second@shop.example"]), binding).status, "rejected");
  assert.equal(inspectHeaders("not email source", binding).status, "rejected");
});

function viaSource(replyTo) {
  return [
    "Delivered-To: test@recipient.example",
    "Received: from out.surveytool.example (out.surveytool.example [192.0.2.30]) by mx.google.com with ESMTPS id fixture; Sun, 22 Nov 2026 06:00:02 +0000",
    "Authentication-Results: mx.google.com;\r\n  spf=pass; dkim=pass; dmarc=pass",
    'From: "feedback@bank.example via SurveyTool" <member@surveytool.example>',
    ...(replyTo ? ["Reply-To: " + replyTo] : []),
    "Date: Sun, 22 Nov 2026 06:00:00 +0000",
    "Message-ID: <survey-1@surveytool.example>",
    "",
    "Body",
  ].join("\r\n");
}

function checkVia(replyTo, name = "feedback@bank.example via SurveyTool") {
  const address = "member@surveytool.example";
  const inspected = inspectHeaders(viaSource(replyTo), { address }, { fromGmail: true });
  assert.notEqual(inspected.status, "rejected", inspected.error);
  return analyzeMessage(
    { sender: { name, address }, links: [], text: "Tell us how we did in two questions.", attachments: [] },
    { headers: inspected.headers, allowlist: [], sensitivity: "high" },
  );
}

test("a Reply-To equal to the address the sender name shows is not a second finding", () => {
  const result = checkVia("feedback@bank.example");
  const codes = result.findings.map(({ code }) => code);
  assert.ok(codes.includes("sender-name-address"), String(codes));
  assert.ok(!codes.includes("header-reply-to"), String(codes));
  assert.equal(result.score, 8);
  assert.equal(result.label, "Safe");
  // Same address written with a display name and different letter case.
  assert.ok(!checkVia("Bank Feedback <Feedback@Bank.Example>").findings.some(({ code }) => code === "header-reply-to"));
});

test("a Reply-To at a third organisation, or with no address in the sender name, still counts", () => {
  const third = checkVia("collect@elsewhere.example");
  assert.equal(third.findings.find(({ code }) => code === "header-reply-to")?.points, 15);
  const plainName = checkVia("feedback@bank.example", "Bank Feedback via SurveyTool");
  assert.equal(plainName.findings.find(({ code }) => code === "header-reply-to")?.points, 15);
  // Another mailbox on the shown address's domain is still a different address.
  const sibling = checkVia("refunds@bank.example");
  assert.equal(sibling.findings.find(({ code }) => code === "header-reply-to")?.points, 15);
});

// Gmail names the internationalised-mail protocols of RFC 6531 (seen on a GitHub notification in November 2026).
test("Gmail's receiving line is recognised under every SMTP protocol name, including the UTF8 ones", () => {
  const auth = "spf=pass; dkim=pass; dmarc=pass header.from=shop.example";
  for (const protocol of ["SMTP", "ESMTP", "ESMTPS", "ESMTPSA", "UTF8SMTP", "UTF8SMTPS", "UTF8SMTPSA"]) {
    const source = original(auth).replace("with ESMTPS id", `with ${protocol} id`);
    const { headers } = inspectHeaders(source, binding);
    assert.equal(headers.context, "gmail", protocol);
    assert.deepEqual(
      headers.methods.map(({ status }) => status),
      ["pass", "pass", "pass"],
      protocol,
    );
  }
  for (const protocol of ["HTTP", "UTF8", "UTF8HTTP"]) {
    const source = original(auth).replace("with ESMTPS id", `with ${protocol} id`);
    assert.equal(inspectHeaders(source, binding).headers.context, "unavailable", protocol);
  }
});

// Gmail names the domain whose DMARC policy applied, which for a subdomain sender is the organisation's domain
// (seen on a newsletter sent from a subdomain in October 2023).
test("a DMARC result reported for the organisation's domain counts for a sender on its subdomain", () => {
  const news = { name: "Shop", address: "deals@news.shop.example" };
  const source = original(
    "spf=pass; dkim=pass; dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=shop.example",
  ).replace(/^From: .*$/mu, "From: Shop <deals@news.shop.example>");
  const { headers } = inspectHeaders(source, { ...binding, address: news.address });
  assert.deepEqual(
    headers.methods.map(({ status }) => status),
    ["pass", "pass", "pass"],
  );
  // Another organisation's domain, a public suffix, or a deeper subdomain than the sender's is not the sender's.
  for (const reported of ["other.example", "example", "x.news.shop.example", "notshop.example"]) {
    const other = source.replace("header.from=shop.example", "header.from=" + reported);
    assert.equal(
      inspectHeaders(other, { ...binding, address: news.address }).headers.methods[2].status,
      "unavailable",
      reported,
    );
  }
});

// Gmail's report names the domain each passing check was for. Shapes from real mail (2026-11-25), domains invented.
const SHAPE_SERVICE =
  'dkim=pass header.i=@sendservice.example header.s=smtpapi header.b=X; spf=pass (google.com: domain of bounces+1-a=b.example@sendservice.example designates 192.0.2.1 as permitted sender) smtp.mailfrom="bounces+1-a=b.example@sendservice.example"';
const SHAPE_TWO_SIGNATURES =
  "dkim=pass header.i=@gmail.campaigns.example header.s=k1 header.b=X; dkim=pass header.i=@campaignapp.example header.s=k2 header.b=X; spf=pass (google.com: domain of bounce-x@mail81.atl111.relaymail.example designates 192.0.2.1 as permitted sender) smtp.mailfrom=bounce-x@mail81.atl111.relaymail.example";
const SHAPE_OWN =
  'dkim=pass header.i=@my.shop.example header.s=s1 header.b=X; spf=pass (google.com: domain of x@bounces.shop.example designates 192.0.2.1 as permitted sender) smtp.mailfrom="x@bounces.shop.example"; dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=shop.example';

const passedFor = (auth, identity = binding) => inspectHeaders(original(auth), identity).headers.passedFor;

test("the report's passing checks name the domains they passed for", () => {
  assert.deepEqual(passedFor(SHAPE_SERVICE), { dkim: ["sendservice.example"], spf: "sendservice.example" });
  assert.deepEqual(passedFor(SHAPE_TWO_SIGNATURES), {
    dkim: ["gmail.campaigns.example", "campaignapp.example"],
    spf: "mail81.atl111.relaymail.example",
  });
  assert.deepEqual(passedFor(SHAPE_OWN), { dkim: ["my.shop.example"], spf: "bounces.shop.example" });
  // No passing check, or no report at all: nothing.
  assert.deepEqual(passedFor("spf=pass; dkim=pass; dmarc=pass"), { dkim: [], spf: null });
  const unidentified = original(SHAPE_SERVICE).replace(
    received,
    "Received: from relay.shop.example by mail.other.example; Sunday",
  );
  assert.deepEqual(inspectHeaders(unidentified, binding).headers.passedFor, { dkim: [], spf: null });
});

test("a signing domain is read from header.d or from a full header.i address, in lower case", () => {
  assert.deepEqual(passedFor("dkim=pass header.d=Mailer.Example header.s=s1; spf=pass smtp.mailfrom=Relay.Example"), {
    dkim: ["mailer.example"],
    spf: "relay.example",
  });
  assert.deepEqual(passedFor("dkim=pass header.i=news@Letters.Example header.s=s1").dkim, ["letters.example"]);
  assert.deepEqual(passedFor('dkim=pass header.i="@quoted.example"').dkim, ["quoted.example"]);
  // The same domain twice is listed once.
  assert.deepEqual(passedFor("dkim=pass header.i=@a.example; dkim=pass header.d=a.example").dkim, ["a.example"]);
});

test("checks that did not pass, and values that are not host names, name no domain", () => {
  assert.deepEqual(
    passedFor(
      "dkim=fail header.i=@forged.example; dkim=neutral header.d=other.example; spf=softfail smtp.mailfrom=x@relay.example",
    ),
    { dkim: [], spf: null },
  );
  assert.deepEqual(passedFor("dkim=pass header.i=@sendservice.example; dkim=fail header.i=@forged.example").dkim, [
    "sendservice.example",
  ]);
  for (const junk of [
    "@",
    "@localhost",
    "@192.0.2.1",
    "@-bad.example",
    "@bad..example",
    "@a_b.example",
    '@"x"',
    "@x.123",
  ]) {
    assert.deepEqual(
      passedFor("dkim=pass header.i=" + junk + "; spf=pass smtp.mailfrom=" + junk),
      { dkim: [], spf: null },
      junk,
    );
  }
  assert.deepEqual(passedFor("dkim=pass header.s=s1; spf=pass"), { dkim: [], spf: null });
});

test("weakly bound pasted headers still carry the domains but stay weak", () => {
  const { headers } = inspectHeaders(original(SHAPE_SERVICE), { address: sender.address });
  assert.equal(headers.binding, "weak");
  assert.deepEqual(headers.passedFor, { dkim: ["sendservice.example"], spf: "sendservice.example" });
});

const OTHER_DOMAIN_TAIL =
  " A mailing service may have sent this email for the sender. These results do not confirm the From address.";

function checkFrom(auth, address = sender.address, options = {}) {
  const source = original(auth)
    .replace(/^From: .*$/mu, "From: Shop <" + address + ">")
    .replace(/^Reply-To: .*\r\n/mu, "");
  const inspected = inspectHeaders(source, { ...binding, address }, options.identity ?? {});
  assert.notEqual(inspected.status, "rejected", inspected.error);
  return analyzeMessage(
    { sender: { name: "Shop", address }, links: [], text: options.text ?? "", attachments: [] },
    { headers: inspected.headers, allowlist: options.allowlist ?? [] },
  );
}
const otherDomain = (result) => result.findings.find(({ code }) => code === "header-other-domain");

test("passing checks only for other organisations' domains are a zero-point finding with the domains named", () => {
  const service = otherDomain(checkFrom(SHAPE_SERVICE));
  assert.equal(service.points, 0);
  assert.deepEqual(service.details, [
    "SPF and DKIM passed for sendservice.example, not for shop.example." + OTHER_DOMAIN_TAIL,
  ]);
  const two = otherDomain(checkFrom(SHAPE_TWO_SIGNATURES));
  assert.deepEqual(two.details, [
    "SPF and DKIM passed for campaigns.example and campaignapp.example, not for shop.example." + OTHER_DOMAIN_TAIL,
  ]);
  assert.deepEqual(two.domains, ["campaigns.example", "campaignapp.example"]);
  assert.equal(two.fromDomain, "shop.example");
  // Only the checks that passed are named.
  assert.equal(
    otherDomain(checkFrom("dkim=pass header.d=sendservice.example; spf=fail smtp.mailfrom=x@relay.example")).details[0],
    "DKIM passed for sendservice.example, not for shop.example." + OTHER_DOMAIN_TAIL,
  );
  assert.equal(
    otherDomain(checkFrom("dkim=fail header.d=shop.example; spf=pass smtp.mailfrom=x@relay.example")).details[0],
    "SPF passed for relay.example, not for shop.example." + OTHER_DOMAIN_TAIL,
  );
});

test("no finding when any passing check is the sender's own organisation, DMARC passed, or the report is not Gmail's", () => {
  assert.equal(otherDomain(checkFrom(SHAPE_OWN, "news@my.shop.example")), undefined);
  // One aligned check is enough.
  assert.equal(
    otherDomain(checkFrom("dkim=pass header.i=@mail.shop.example; spf=pass smtp.mailfrom=x@relay.example")),
    undefined,
  );
  // A DMARC pass means something aligned, even when the parsed domains do not show it.
  assert.equal(otherDomain(checkFrom(SHAPE_SERVICE + "; dmarc=pass header.from=shop.example")), undefined);
  assert.ok(otherDomain(checkFrom(SHAPE_SERVICE + "; dmarc=fail header.from=shop.example")));
  // No domain read, no finding.
  assert.equal(otherDomain(checkFrom("dkim=pass; spf=pass")), undefined);
  // Gmail's report could not be identified.
  const unidentified = original(SHAPE_SERVICE).replace(
    received,
    "Received: from relay.example by mail.other.example; Sunday",
  );
  const inspected = inspectHeaders(unidentified, binding);
  assert.equal(inspected.headers.context, "unavailable");
  assert.equal(
    otherDomain(analyzeMessage({ sender, links: [], text: "", attachments: [] }, { headers: inspected.headers })),
    undefined,
  );
  // Pasted headers that could not be tied to this message are informational only.
  const weak = inspectHeaders(original(SHAPE_SERVICE), { address: sender.address });
  assert.equal(weak.headers.binding, "weak");
  assert.equal(
    otherDomain(analyzeMessage({ sender, links: [], text: "", attachments: [] }, { headers: weak.headers })),
    undefined,
  );
});

test("the finding changes no score, label or trusted-sender discount", () => {
  const options = { text: "Dear customer, your order shipped.", allowlist: ["shop.example"] };
  for (const auth of [SHAPE_SERVICE, SHAPE_TWO_SIGNATURES]) {
    const result = checkFrom(auth, sender.address, options);
    assert.ok(otherDomain(result), auth);
    const plain = checkFrom(auth.replace(/header\.i=\S+|smtp\.mailfrom=\S+/gu, ""), sender.address, options);
    assert.equal(otherDomain(plain), undefined);
    assert.equal(result.score, plain.score);
    assert.equal(result.label, plain.label);
    assert.equal(result.label, "Safe");
    assert.deepEqual(result.trust, plain.trust);
    assert.ok(result.trust.discount > 0, "the greeting's discount still applies");
  }
});
