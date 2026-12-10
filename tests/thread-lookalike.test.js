import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";

const reply = (address, text = "Thanks, see the attached statement.") => ({
  sender: { name: "Accounts", address },
  links: [],
  text,
  attachments: [],
});
// Only the thread-specific look-alike; the catalog's own look-alike rules may also fire on a brand name.
const lookalikes = (result) =>
  result.findings.filter(
    ({ code, details }) => code === "sender-lookalike" && /earlier message in this conversation/u.test(details[0]),
  );

test("a sender one letter away from an earlier participant gets a thread-specific look-alike finding", () => {
  const result = analyzeMessage(reply("billing@northwlnd.com"), {
    threadAddresses: ["anna@northwind.com", "me@contoso.example"],
  });
  const [finding] = lookalikes(result);
  assert.equal(finding.points, 28);
  assert.match(
    finding.details[0],
    /northwlnd\.com resembles northwind\.com, which an earlier message in this conversation came from/u,
  );
  assert.equal(result.label, "Suspicious");
});

test("a one-letter change of ending counts, a country ending of the same name does not", () => {
  assert.equal(
    lookalikes(analyzeMessage(reply("billing@northwind.co"), { threadAddresses: ["anna@northwind.com"] })).length,
    1,
  );
  assert.equal(
    lookalikes(analyzeMessage(reply("billing@northwind.de"), { threadAddresses: ["anna@northwind.com"] })).length,
    0,
  );
});

test("a merely different domain, the same domain, or a sibling brand name is never a thread look-alike", () => {
  for (const [address, earlier] of [
    ["ops@fabrikam.com", ["anna@northwind.com"]],
    ["bob@northwind.com", ["anna@northwind.com", "x@northwlnd.com"]],
    ["team@northwind-group.com", ["anna@northwind.com"]],
    ["bob@mail.northwind.com", ["anna@northwind.com"]],
  ]) {
    const result = analyzeMessage(reply(address), { threadAddresses: earlier });
    assert.equal(lookalikes(result).length, 0, address);
    assert.equal(result.label, "Safe", address);
  }
});

test("free mail, catalog brands and very short names are not used as thread references", () => {
  assert.equal(
    lookalikes(analyzeMessage(reply("someone@gmaii.com"), { threadAddresses: ["friend@gmail.com"] })).length,
    0,
  );
  assert.equal(lookalikes(analyzeMessage(reply("bob@abd.com"), { threadAddresses: ["anna@abc.com"] })).length, 0);
});

test("without earlier messages nothing changes", () => {
  const result = analyzeMessage(reply("billing@northwlnd.com"));
  assert.equal(lookalikes(result).length, 0);
  assert.equal(result.label, "Safe");
});

// An invalid punycode host (xn--0.com, which Chrome's URL parser accepts) as an earlier sender is the reference of the
// next message's thread look-alike check; as the current sender it is compared with every earlier one.
test("an earlier or current sender with invalid punycode is checked by the thread look-alike path without throwing", async () => {
  const { checkThreadLookalike } = await import("../src/detection/thread.js");
  const { senderDomain } = await import("../src/detection/domains.js");
  const { defaultCatalog } = await import("../src/detection/catalog.js");
  for (const host of ["xn--0.com", "xn--a-b.com", "xn--99999999999.com", "xn--abcd.com"]) {
    assert.ok(senderDomain(`x@${host}`), `${host} reaches the check as a sender domain`);
    for (const [current, earlier] of [
      ["anna@northwind.com", `x@${host}`],
      [`x@${host}`, "anna@northwind.com"],
      [`y@${host}`, `x@${host}`],
    ]) {
      assert.deepEqual(
        checkThreadLookalike(senderDomain(current), defaultCatalog, [earlier]),
        [],
        `${current} after ${earlier}`,
      );
      const result = analyzeMessage(reply(current), { threadAddresses: [earlier] });
      assert.equal(result.status, "checked", `${current} after ${earlier}`);
    }
  }
});

test("a thread look-alike asking to change bank details, pay or buy gift cards reaches Likely phishing through a combination", () => {
  for (const text of [
    "Please note we changed bank details. Make the payment for invoice 4471 to the new account today.",
    "Please make the payment for invoice 4471 today.",
    "Please buy three gift cards and send me the codes.",
  ]) {
    const result = analyzeMessage(reply("billing@northwlnd.com", text), { threadAddresses: ["anna@northwind.com"] });
    assert.equal(lookalikes(result).length, 1, text);
    assert.ok(
      result.findings.some(({ code }) => code === "combo-thread-lookalike-payment"),
      text,
    );
    assert.equal(result.label, "Likely phishing", text);
  }
});

test("a genuine second domain in the thread asking for a payment gets no thread combination", () => {
  const result = analyzeMessage(reply("ops@fabrikam.com", "Please make the payment for invoice 4471 today."), {
    threadAddresses: ["anna@northwind.com"],
  });
  assert.equal(
    result.findings.some(({ code }) => code.startsWith("combo-")),
    false,
  );
  assert.notEqual(result.label, "Likely phishing");
  const plain = analyzeMessage(reply("billing@northwlnd.com"), { threadAddresses: ["anna@northwind.com"] });
  assert.equal(
    plain.findings.some(({ code }) => code === "combo-thread-lookalike-payment"),
    false,
  );
});

test("the thread look-alike reaches the AI only as a fixed category, never as the earlier domain", async () => {
  const { buildPayload, validatePayload } = await import("../src/ai/payload.js");
  const snapshot = reply("billing@northwlnd.com");
  const payload = buildPayload({
    result: analyzeMessage(snapshot, { threadAddresses: ["anna@northwind.com"] }),
    snapshot,
  });
  assert.deepEqual(
    payload.findings.find(({ code }) => code === "sender-lookalike"),
    { code: "sender-lookalike", count: "one", resembles: "earlier-thread-participant" },
  );
  assert.equal(JSON.stringify(payload).includes("northwind.com"), false);
  assert.equal(validatePayload(payload), true);
});

test("Trust this sender is not offered for a thread look-alike", async () => {
  const { presentLocal } = await import("../src/session/present.js");
  const result = analyzeMessage(reply("billing@northwlnd.com"), { threadAddresses: ["anna@northwind.com"] });
  assert.equal(presentLocal({ result }, "manual").trustAction, null);
  const genuine = analyzeMessage(reply("ops@fabrikam.com"), { threadAddresses: ["anna@northwind.com"] });
  assert.equal(presentLocal({ result: genuine }, "manual").trustAction, "add");
});

test("the AI prompt explains the earlier-thread-participant category", async () => {
  const { systemPrompt } = await import("../src/ai/opinion.js");
  assert.ok(systemPrompt(new Date(Date.UTC(2026, 10, 24))).includes("earlier-thread-participant"));
});
