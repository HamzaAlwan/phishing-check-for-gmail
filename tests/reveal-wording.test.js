import assert from "node:assert/strict";
import test from "node:test";
import { revealWording } from "../src/detection/deobfuscate.js";
import { analyzeMessage } from "../src/detection/analyze.js";

const reply = (text) =>
  analyzeMessage({
    sender: { name: "IT Desk", address: "it@helpdesk-mail.example" },
    links: [],
    text,
    attachments: [],
  });
const codes = (result) => result.findings.map(({ code }) => code);

test("Cyrillic look-alike letters inside a Latin word are read as Latin; Cyrillic words stay as they are", () => {
  assert.equal(revealWording("Plеаsе cоnfirm yоur pаsswоrd"), "Please confirm your password");
  assert.equal(revealWording("Привет, как дела"), "Привет, как дела");
  assert.equal(revealWording("Café crème"), "Café crème");
  assert.equal(
    revealWording("Pоr fаvоr соnfirmе su соntrаsеñа у nо рiеrdа"),
    "Por favor confirme su contraseña y no pierda",
  );
});

test("letters spaced out one by one are joined back into a word", () => {
  assert.equal(revealWording("Please confirm your p a s s w o r d now"), "Please confirm your password now");
  assert.equal(revealWording("Plan A or B"), "Plan A or B");
});

test("a line that continues a sentence in lower case is joined to it", () => {
  assert.equal(
    revealWording("Please confirm\nyour password today.\nThanks"),
    "Please confirm your password today.\nThanks",
  );
  assert.match(revealWording("Please confirm   \n  your password"), /^Please confirm\s+your password$/u);
});

test("disguised wording is caught again; plain mail with the same features is not flagged", () => {
  assert.ok(codes(reply("Plеаsе cоnfirm yоur pаsswоrd tоdаy.")).includes("content-sensitive-request"));
  assert.ok(codes(reply("Please confirm your p a s s w o r d today.")).includes("content-sensitive-request"));
  assert.ok(codes(reply("Please confirm\nyour password today.")).includes("content-sensitive-request"));
  assert.ok(codes(reply("Please buy g i f t c a r d s for a client.")).includes("content-sensitive-request"));
  assert.ok(
    codes(reply("Following up on our call earlier, enter your password to keep the same one.")).includes(
      "content-sensitive-request",
    ),
  );
  assert.equal(reply("Tickets for rows A B C D are attached.\nsee you there").label, "Safe");
  assert.equal(reply("Наш офис закрыт в пятницу. Thanks for the update.").label, "Safe");
  assert.equal(reply("To continue, enter this one-time password: 842610. Do not share it with anyone.").score, 0);
  assert.equal(reply("Do not, under any circumstances, share your password with anyone.").label, "Safe");
  assert.equal(reply("Hi Anna, make sure the invoice template is attached.").label, "Safe");
  assert.equal(reply("If you forgot it, reset your password from the settings page you normally use.").label, "Safe");
});

test("the joins stay linear on long adversarial input", () => {
  for (const input of [
    "Purchase " + " ".repeat(60_000) + "x",
    " \t".repeat(30_000) + "\nx",
    "a ".repeat(50_000),
    "а".repeat(50_000) + "a",
    "x\n".repeat(50_000),
    ("ab" + "а").repeat(30_000),
  ]) {
    // Fastest of three runs, so a busy machine does not fail the test.
    let ms = Infinity;
    for (let attempt = 0; attempt < 3; attempt++) {
      const start = performance.now();
      revealWording(input);
      ms = Math.min(ms, performance.now() - start);
    }
    assert.ok(ms < 250, `took ${ms.toFixed(0)} ms`);
  }
});
