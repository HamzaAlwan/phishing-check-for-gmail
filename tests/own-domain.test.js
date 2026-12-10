import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { parseOwnAddress } from "../src/providers/gmail.js";

const run = (address, options) =>
  analyzeMessage({ sender: { name: "Boss", address }, links: [], text: "hello", attachments: [] }, options);
const codes = (result) => result.findings.map(({ code }) => code);

for (const address of ["boss@apify-hq.com", "ceo@apifly.com", "ceo@apify.co", "a@apif.com"]) {
  test(`${address} resembles the user's own domain`, () => {
    const result = run(address, { ownAddress: "me@apify.com" });
    assert.deepEqual(codes(result), ["sender-lookalike"]);
    assert.equal(result.findings[0].points, 28);
    assert.match(result.findings[0].details[0], /apify\.com/u);
  });
  test(`${address} scores 0 without own address`, () => {
    assert.equal(run(address, {}).score, 0);
  });
}

test("own domain and its subdomains are not flagged", () => {
  assert.deepEqual(codes(run("ceo@apify.com", { ownAddress: "me@apify.com" })), []);
  assert.deepEqual(codes(run("ceo@mail.apify.com", { ownAddress: "me@apify.com" })), []);
});

test("free-mail own address adds nothing", () => {
  for (const address of ["a@gmai1.org", "a@gmial.com", "a@gmailx.com"]) {
    assert.deepEqual(run(address, { ownAddress: "me@gmail.com" }), run(address, {}));
  }
});

test("trusted allowlist entries seed known domains", () => {
  assert.deepEqual(codes(run("x@acme-c0rp.com", { allowlist: ["billing@acme-corp.com"] })), ["sender-lookalike"]);
  assert.deepEqual(codes(run("x@acme-corp.com", { allowlist: ["acme-corp.com"] })), []);
});

test("unrelated domains are not flagged", () => {
  assert.deepEqual(codes(run("x@example.org", { ownAddress: "me@apify.com", allowlist: ["acme-corp.com"] })), []);
});

test("short own labels do not cause false positives", () => {
  for (const address of ["x@abc.com", "x@ab-news.com", "x@ac.com", "x@abe.com"]) {
    assert.deepEqual(codes(run(address, { ownAddress: "me@ab.com" })), [], address);
  }
});

test("catalog lookalike takes precedence and is not duplicated", () => {
  const result = run("x@paypa1.com", { ownAddress: "me@apify.com" });
  assert.equal(codes(result).filter((code) => code === "sender-lookalike").length, 1);
});

test("parseOwnAddress reads the account from the Gmail title", () => {
  assert.equal(parseOwnAddress("Inbox (3) - name@company.com - Company Mail"), "name@company.com");
  assert.equal(parseOwnAddress("Inbox - First.Last+tag@Sub.Example.co.uk - Gmail"), "first.last+tag@sub.example.co.uk");
  assert.equal(parseOwnAddress("Inbox - Gmail"), null);
  assert.equal(parseOwnAddress(""), null);
  assert.equal(parseOwnAddress(undefined), null);
});

// The sender name is folded ("rn" reads as "m", "1" as "l"), so the own address and organisation are folded too.
const named = (name, address, ownAddress) =>
  codes(analyzeMessage({ sender: { name, address }, links: [], text: "hello", attachments: [] }, { ownAddress }));

test("an own address with letters that fold is still recognised in the sender name", () => {
  for (const own of ["jane@acme.example", "jane1@acme.example", "bernd@acme.example"]) {
    assert.ok(named(own, "x@evil.example", own).includes("sender-own-address"), own);
  }
});

test("an own organisation with letters that fold is still recognised in the sender name", () => {
  assert.ok(
    named("Northernbank IT Support", "x@evil.example", "me@northernbank.example").includes("sender-own-organization"),
  );
  assert.ok(named("Acmecorp IT Support", "x@evil.example", "me@acmecorp.example").includes("sender-own-organization"));
});

test("parseOwnAddress takes the account after the subject, so a subject address can't pose as the account", () => {
  assert.equal(parseOwnAddress("Reset for ceo@apifly.com - name@apify.com - Apify Mail"), "name@apify.com");
});

// Folding is for a sender who spells the name with look-alike letters. An ordinary word that only folds to the same
// skeleton ("Modem" and "modern", "Tom" and "torn", "com" and "corn") is not the user's organisation.
test("an ordinary word that only folds like the own organisation is not a match", () => {
  for (const [name, own] of [
    ["Modem Support", "me@modern.example"],
    ["Tom Baker", "me@torn.example"],
    ["Stem Cell Clinic", "me@stern.example"],
    ["Amazon.com", "me@corn.example"],
  ]) {
    assert.ok(!named(name, "x@evil.example", own).includes("sender-own-organization"), `${name} / ${own}`);
  }
});

test("the own organisation written plainly or with look-alike letters is still a match", () => {
  for (const [name, own] of [
    ["Modern Support", "me@modern.example"],
    ["Mоdern Support", "me@modern.example"],
    ["Modem Support", "me@modem.example"],
    ["Tom Baker", "me@tom-baker.example"],
  ]) {
    assert.ok(named(name, "x@evil.example", own).includes("sender-own-organization"), `${name} / ${own}`);
  }
});

test("an ordinary address that only folds like the own address is not a match; a look-alike spelling is", () => {
  assert.ok(!named("tom@corp.example", "x@evil.example", "torn@corp.example").includes("sender-own-address"));
  assert.ok(named("tоrn@corp.example", "x@evil.example", "torn@corp.example").includes("sender-own-address"));
  assert.ok(named("torn@corp.example", "x@evil.example", "torn@corp.example").includes("sender-own-address"));
  assert.ok(named("IT (Torn@Corp.example)", "x@evil.example", "torn@corp.example").includes("sender-own-address"));
});

// The sender name is read through cleanText (NFKC, format characters removed), as the rule did before the fold
// change: a full-width or small "@", or a zero-width character inside the address, still shows the own address.
const FULL_WIDTH_AT = "\uFF20";
const SMALL_AT = "\uFE6B";
const ZERO_WIDTH = "\uFEFF";
const CYRILLIC_O = "\u043E";

test("the own address written with a full-width or small @, or with a zero-width character, is recognised", () => {
  for (const name of [
    "jane" + FULL_WIDTH_AT + "gmail.com",
    "jane" + SMALL_AT + "gmail.com",
    "ja" + ZERO_WIDTH + "ne@gmail.com",
    "Jane (jane@gmail.com" + ZERO_WIDTH + ")",
  ]) {
    assert.ok(named(name, "x@evil.example", "jane@gmail.com").includes("sender-own-address"), JSON.stringify(name));
  }
});

test("an own address with an apostrophe in its local part, spelled with look-alike letters, is recognised", () => {
  const own = "o'brien@acme.example";
  assert.ok(named(CYRILLIC_O + "'brien@acme.example", "x@evil.example", own).includes("sender-own-address"));
  assert.ok(
    named("Help (" + CYRILLIC_O + "'brien@acme.example)", "x@evil.example", own).includes("sender-own-address"),
  );
  assert.ok(named(own, "x@evil.example", own).includes("sender-own-address"));
  // An ordinary address that only folds like the own one ("tom" and "torn") is still not a match.
  assert.ok(!named("o'tom@corp.example", "x@evil.example", "o'torn@corp.example").includes("sender-own-address"));
  assert.ok(
    named("o't" + CYRILLIC_O + "rn@corp.example", "x@evil.example", "o'torn@corp.example").includes(
      "sender-own-address",
    ),
  );
});

// Single look-alike characters (0 and o, 1 and l, capital I and l) are folded on both sides for the own label, so a
// label with a digit ("acme1") or a name with capital I for l ("BeII") still matches.
const ownFindings = (name, own) => {
  const result = analyzeMessage(
    { sender: { name, address: "x@evil.example" }, links: [], text: "hello", attachments: [] },
    {
      ownAddress: own,
    },
  );
  return [result.score, result.findings.map(({ code }) => code)];
};

test("an own label with a digit, or a name with capital I for l, is recognised", () => {
  assert.deepEqual(ownFindings("Acmel", "me@acme1.example"), [15, ["sender-own-organization"]]);
  assert.deepEqual(ownFindings("Acmel IT Support", "me@acme1.example"), [15, ["sender-own-organization"]]);
  assert.deepEqual(ownFindings("BeII", "me@bell.example"), [15, ["sender-own-organization"]]);
  assert.deepEqual(ownFindings("Acme0 Desk", "me@acmeo.example"), [15, ["sender-own-organization"]]);
});

test("an ordinary word in capitals is not the own label with l in place of its I", () => {
  assert.deepEqual(ownFindings("BAIL BONDS", "me@ball.com"), [0, []]);
  assert.deepEqual(ownFindings("CITY MAIL", "me@city-mall.com"), [0, []]);
  assert.deepEqual(ownFindings("WAIT LIST", "me@walt.com"), [0, []]);
  assert.deepEqual(ownFindings("Bail Bonds", "me@ball.com"), [0, []]);
  // A capital I after a lower-case letter still reads as l, and a digit still folds.
  assert.deepEqual(ownFindings("BeII", "me@bell.example"), [15, ["sender-own-organization"]]);
  assert.deepEqual(ownFindings("Acmel", "me@acme1.example"), [15, ["sender-own-organization"]]);
});

test("the single look-alike fold adds no new match for ordinary names (results as before it)", () => {
  for (const [name, own, before] of [
    ["Bell Canada", "me@bell.example", [15, ["sender-own-organization"]]],
    ["IT Support", "me@it.example", [0, []]],
    ["Bill", "me@bill.example", [15, ["sender-own-organization"]]],
    ["Ill", "me@ill.example", [0, []]],
    ["Acme1", "me@acmel.example", [15, ["sender-own-organization"]]],
    ["BeII", "me@beii.example", [15, ["sender-own-organization"]]],
    // The minimum label length still holds: "b1l" is three characters.
    ["Bil", "me@b1l.example", [0, []]],
    // The multi-letter folds stay out of this comparison: "rn" is not "m".
    ["Modem", "me@modern.example", [0, []]],
  ]) {
    assert.deepEqual(ownFindings(name, own), before, `${name} / ${own}`);
  }
});

test("a capital I after the leading capital reads as l, and all-caps words still do not match", () => {
  for (const [name, own] of [
    ["BIue Team", "me@blue.example"],
    ["GIobex Billing", "me@globex.example"],
    ["CIoud Support", "me@cloud.example"],
    ["AIlianz", "me@allianz.example"],
    ["AIIianz", "me@allianz.example"],
    ["AIlen Office", "me@a1len.example"],
  ])
    assert.deepEqual(ownFindings(name, own), [15, ["sender-own-organization"]], name);
  for (const [name, own] of [
    ["BAIL BONDS", "me@ball.com"],
    ["CITY MAIL", "me@city-mall.com"],
    ["WAIT LIST", "me@walt.com"],
    ["FILE Transfer", "me@flle.example"],
    ["OpenAI", "me@openal.example"],
    ["Bail Bonds", "me@ball.com"],
  ])
    assert.deepEqual(ownFindings(name, own), [0, []], name);
});
