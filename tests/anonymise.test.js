import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import {
  RECIPIENT_DOMAIN,
  SAMPLES,
  anonymise,
  checkInputPath,
  confirmAndSave,
  corpusEntry,
  insertEntry,
  inventDomain,
  parseCli,
  pickMessage,
  run,
  sideBySide,
} from "../scripts/anonymise.mjs";
import { parseEml } from "../scripts/eml.mjs";
import { analyzeMessage } from "../src/detection/analyze.js";

// Invented messages only: every name, address and number below was made up for this test.
const invoice = [
  "From: Accounts Team <billing@northwlnd.example>",
  "To: Jana Testova <jana.testova@acme-corp.example>",
  "Cc: Petr Vzorek <petr@acme-corp.example>",
  "Subject: Updated bank details for invoice 4471",
  "MIME-Version: 1.0",
  'Content-Type: multipart/mixed; boundary="b1"',
  "",
  "--b1",
  "Content-Type: text/html; charset=utf-8",
  "",
  "<p>Dear Jana,</p><p>Please note we changed bank details. Make the payment for invoice 4471 to IBAN CZ65 0800 0000 1920 0014 5399 today.</p>",
  "<p>Your reference code is AB12CD34. Petr already approved it. Write to petr@acme-corp.example or visit acme-corp.example if unsure.</p>",
  '<p><a href="https://northwlnd.example/pay/invoice?user=jana.testova%40acme-corp.example&amp;ref=99812345">Pay now</a></p>',
  "--b1",
  'Content-Type: application/octet-stream; name="invoice-4471.pdf.html"',
  'Content-Disposition: attachment; filename="invoice-4471.pdf.html"',
  "",
  "PGh0bWw+PC9odG1sPg==",
  "--b1--",
  "",
].join("\r\n");

const gmailRecipient = [
  "From: Shop <news@shop.example>",
  "To: Alex Sample <alex.sample@gmail.com>",
  "Content-Type: text/plain; charset=utf-8",
  "",
  "Hi Alex, your order 2231-9987 shipped. Questions? Reply to alex.sample@gmail.com is not needed; we never ask for your gmail.com password.",
].join("\r\n");

test("identity is removed while the evidence the rules use is kept exactly", () => {
  const { before, after } = anonymise(invoice);
  const text = JSON.stringify(after);
  for (const secret of ["Jana", "jana.testova", "Petr", "petr@", "acme-corp", "0800 0000", "AB12CD34", "99812345"]) {
    assert.equal(text.includes(secret), false, secret);
  }
  assert.equal(after.sender.address, "billing@northwlnd.example");
  assert.equal(after.sender.name, "Accounts Team");
  assert.deepEqual(after.attachments, ["invoice-4471.pdf.html"]);
  assert.match(after.text, /Dear PersonA,/u);
  assert.match(after.text, /Person[A-Z] already approved/u);
  assert.match(after.text, new RegExp(`visit ${RECIPIENT_DOMAIN.replace(".", "\\.")}`, "u"));
  assert.match(after.text, /Please note we changed bank details\. Make the payment for invoice 1234 to IBAN/u);
  const iban = /IBAN (\S+(?: \S+){5})/u;
  assert.equal(iban.exec(after.text)[1].length, iban.exec(before.text)[1].length, "same-length dummy");
  const link = new URL(after.links[0].href);
  assert.equal(link.origin + link.pathname, "https://northwlnd.example/pay/invoice");
  assert.equal(link.searchParams.get("user"), "recipient@" + RECIPIENT_DOMAIN);
  assert.equal(link.searchParams.get("ref").length, 8);
  assert.equal(after.links[0].text, "Pay now");
  const label = (snapshot) => analyzeMessage(snapshot).label;
  assert.equal(label(after), label(before));
});

test("a free-mail recipient keeps the provider's name but loses the address and the name", () => {
  const { after } = anonymise(gmailRecipient);
  assert.equal(after.text.includes("alex.sample"), false);
  assert.equal(after.text.includes("Alex"), false);
  assert.match(after.text, /gmail\.com password/u);
  assert.match(after.text, /order 1234-5678 shipped/u);
});

test("a victim's domain can be replaced by a structurally similar invented one", () => {
  assert.equal(inventDomain("acme-supplies.cz"), "qxzv-mbqxzvmb.example");
  const { after } = anonymise(invoice, {
    replaceDomains: { "northwlnd.example": "examplewlnd.example" },
    names: ["Accounts"],
  });
  assert.equal(after.sender.address, "billing@examplewlnd.example");
  assert.equal(new URL(after.links[0].href).hostname, "examplewlnd.example");
  assert.equal(after.sender.name.includes("Accounts"), false);
});

test("the diff shows real and anonymised lines side by side", () => {
  const { before, after } = anonymise(invoice);
  const diff = sideBySide(before, after);
  assert.match(diff, /^BEFORE \(real, not saved\)\s+\| AFTER \(would be saved\)/u);
  assert.match(diff, /Dear Jana,.*\| Text: Dear PersonA,/u);
  assert.match(diff, /unchanged/u);
});

test("nothing is written without typing save after the diff", async () => {
  const { before, after } = anonymise(invoice);
  const entry = corpusEntry({ id: "real-invoice-bank-change", kind: "phish" }, after);
  const file = await readFile(new URL("./fixtures/corpus-real.js", import.meta.url), "utf8");
  const printed = [];
  let written = null;
  const run = (answer) =>
    confirmAndSave({
      diff: sideBySide(before, after),
      entry,
      ask: async () => answer,
      read: async () => file,
      write: async (text) => {
        written = text;
      },
      print: (line) => printed.push(line),
    });
  for (const answer of ["", "yes", "y", "SAVE", "save it"]) assert.equal(await run(answer), false, answer);
  assert.equal(written, null);
  assert.match(printed[0], /^BEFORE/u, "the diff is shown first");
  assert.equal(await run("save"), true);
  assert.match(written, /"id": "real-invoice-bank-change"/u);
  assert.ok(written.indexOf("real-invoice-bank-change") < written.indexOf("END OF ENTRIES"));
  assert.throws(() => insertEntry(written, entry), /already exists/u);
  assert.throws(() => insertEntry("export const realCorpus = [];", entry), /end marker/u);
  assert.throws(() => corpusEntry({ id: "invoice", kind: "phish" }, after), /real-/u);
  assert.throws(() => corpusEntry({ id: "real-x-y", kind: "spam" }, after), /phish or legit/u);
});

test("real mail is read only from the gitignored mail-samples folder", async () => {
  assert.equal(checkInputPath(join(SAMPLES, "phish", "a.eml")), join(SAMPLES, "phish", "a.eml"));
  for (const path of ["tests/fixtures/a.eml", join(SAMPLES, "..", "tests", "a.eml"), SAMPLES, "/tmp/a.eml"]) {
    assert.throws(() => checkInputPath(path), /mail-samples/u, path);
  }
  const ignored = await readFile(new URL("../.gitignore", import.meta.url), "utf8");
  assert.match(ignored, /^mail-samples\/$/mu);
});

test("the command line refuses a file outside mail-samples and refuses to save without a terminal", async () => {
  const run = promisify(execFile);
  const script = new URL("../scripts/anonymise.mjs", import.meta.url).pathname;
  const outside = await run(process.execPath, [script, "/tmp/x.eml", "--kind", "phish", "--id", "real-x-y"]).catch(
    (error) => error,
  );
  assert.match(outside.stderr, /mail-samples/u);
  const noTerminal = await run(
    process.execPath,
    [script, join(SAMPLES, "phish", "absent.eml"), "--kind", "phish", "--id", "real-x-y"],
    { stdio: ["pipe", "pipe", "pipe"] },
  ).catch((error) => error);
  assert.match(noTerminal.stderr, /interactive terminal/u);
});

test("the anonymiser and the .eml reader never touch the network", async () => {
  for (const file of ["../scripts/anonymise.mjs", "../scripts/eml.mjs"]) {
    const source = await readFile(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(
      source,
      /\bfetch\s*\(|node:(?:https?|http2|net|tls|dns|dgram)|XMLHttpRequest|WebSocket|from "(?:https?|net|dns)"/u,
      file,
    );
  }
});

const memory = (fileText) => {
  const state = { written: null, printed: [] };
  return {
    state,
    io: {
      read: async () => fileText,
      write: async (text) => {
        state.written = text;
      },
      readMail: async () => invoice,
      ask: async () => {
        throw new Error("--yes and --preview never ask");
      },
      isTTY: false,
      print: (line) => state.printed.push(line),
    },
  };
};
const inSamples = join(SAMPLES, "phish", "invoice.eml");

test("--preview prints the diff and the entry and writes nothing, even without a terminal", async () => {
  const file = await readFile(new URL("./fixtures/corpus-real.js", import.meta.url), "utf8");
  const { state, io } = memory(file);
  assert.equal(await run([inSamples, "--kind", "phish", "--id", "real-invoice-x", "--preview"], io), false);
  assert.equal(state.written, null);
  assert.match(state.printed.join("\n"), /^BEFORE[\s\S]*preview, not saved[\s\S]*real-invoice-x/u);
});

test("--yes saves without a terminal after printing the diff, with the recipient as own address", async () => {
  const file = await readFile(new URL("./fixtures/corpus-real.js", import.meta.url), "utf8");
  const { state, io } = memory(file);
  const argv = [inSamples, "--kind", "phish", "--id", "real-invoice-x", "--yes", "--origin", "Test corpus, message 1"];
  assert.equal(await run(argv, io), true);
  assert.match(state.printed[0], /^BEFORE/u);
  // The new block sits just before the end marker, after everything the file already held.
  const marker = "  // END OF ENTRIES";
  const saved = state.written.slice(file.indexOf(marker), state.written.indexOf(marker));
  const entry = JSON.parse(saved.trim().replace(/,$/u, ""));
  assert.equal(entry.ownAddress, "recipient@" + RECIPIENT_DOMAIN);
  assert.equal(entry.origin, "Test corpus, message 1");
  assert.deepEqual(entry.expect, { atLeast: "Suspicious" });
  await assert.rejects(
    run([inSamples, "--kind", "phish", "--id", "real-invoice-x"], io),
    /interactive terminal/u,
    "without --yes or --preview a terminal is still required",
  );
});

test("--accepted records a real miss or false alarm under the true label, with a reason", () => {
  const snapshot = anonymise(invoice).after;
  assert.deepEqual(
    corpusEntry({ id: "real-a-b", kind: "phish", accepted: "lure only in the attachment" }, snapshot).expect,
    {
      atLeast: "Suspicious",
      acceptedMiss: "lure only in the attachment",
    },
  );
  assert.deepEqual(
    corpusEntry({ id: "real-a-b", kind: "legit", accepted: "newsletter link text shows a URL" }, snapshot).expect,
    {
      label: "Safe",
      acceptedFalseAlarm: "newsletter link text shows a URL",
    },
  );
  assert.throws(() => parseCli([inSamples, "--kind", "phish", "--id", "real-a-b", "--accepted", "short"]), /reason/u);
});

test("--message picks one message of an .mbox file, and is required exactly for .mbox files", () => {
  const box =
    "From a@b.example Mon Jan  6 04:37:05 2025\n" +
    invoice +
    "\nFrom c@d.example Tue Jan  7 04:37:05 2025\nFrom: Two <c@d.example>\n\nHi\n";
  assert.equal(parseEml(pickMessage(box, 2)).snapshot.sender.address, "c@d.example");
  assert.equal(parseEml(pickMessage(box, 1)).snapshot.sender.address, "billing@northwlnd.example");
  assert.throws(() => pickMessage(box, 3), /1 to 2/u);
  const mbox = join(SAMPLES, "phish", "year.mbox");
  assert.throws(() => parseCli([mbox, "--kind", "phish", "--id", "real-a-b"]), /--message/u);
  assert.throws(() => parseCli([inSamples, "--kind", "phish", "--id", "real-a-b", "--message", "2"]), /--message/u);
  assert.equal(parseCli([mbox, "--kind", "phish", "--id", "real-a-b", "--message", "2"]).message, 2);
});

test("--replace changes a word everywhere, including the sender's address and link paths", () => {
  const { after } = anonymise(invoice, { replaceWords: { billing: "accounts", invoice: "document" } });
  assert.equal(after.sender.address, "accounts@northwlnd.example");
  assert.equal(new URL(after.links[0].href).pathname, "/pay/document");
  assert.equal(after.text.includes("invoice"), false);
  assert.deepEqual(after.attachments, ["document-4471.pdf.html"]);
  assert.deepEqual(parseCli([inSamples, "--kind", "phish", "--id", "real-a-b", "--replace", "a=b=c"]).replaceWords, {
    a: "b=c",
  });
});

test("mailto and tel links lose the recipient's address and the number like the text does", () => {
  const mail = [
    "From: Desk <desk@helpdesk.example>",
    "To: Jana Testova <jana.testova@acme-corp.example>",
    "Content-Type: text/html; charset=utf-8",
    "",
    '<p>Hello</p><a href="mailto:jana.testova@acme-corp.example">jana.testova@acme-corp.example</a> <a href="tel:+420601234567">Call</a>',
  ].join("\r\n");
  const { after } = anonymise(mail);
  assert.deepEqual(
    after.links.map(({ href }) => href),
    ["mailto:recipient@" + RECIPIENT_DOMAIN, "tel:+123456789012"],
  );
  assert.equal(JSON.stringify(after).includes("jana"), false);
});

test("the recipient's address hidden in base64 or written with %40 in a link is replaced too", () => {
  const inner = Buffer.from('{"url":"https://evil.example/a#jana.testova@acme-corp.example"}').toString("base64url");
  const plain = Buffer.from("jana.testova@acme-corp.example").toString("base64");
  const mail = [
    "From: Desk <desk@helpdesk.example>",
    "To: Jana Testova <jana.testova@acme-corp.example>",
    "Content-Type: text/html; charset=utf-8",
    "",
    `<a href="https://evil.example/login#${plain}">Log in</a>`,
    `<a href="https://track.example/click?hash=abc.${inner}.sig">Update</a>`,
    `<a href="https://evil.example/p/#jana.testova%40acme-corp.example">Open</a>`,
  ].join("\r\n");
  const { after } = anonymise(mail);
  const [first, second, third] = after.links.map(({ href }) => href);
  assert.equal(Buffer.from(new URL(first).hash.slice(1), "base64").toString(), "recipient@" + RECIPIENT_DOMAIN);
  const payload = new URL(second).searchParams.get("hash").split(".")[1];
  assert.equal(
    Buffer.from(payload, "base64url").toString(),
    `{"url":"https://evil.example/a#recipient@${RECIPIENT_DOMAIN}"}`,
  );
  assert.equal(new URL(third).hash, "#recipient@" + RECIPIENT_DOMAIN);
  const everything = JSON.stringify(after);
  for (const secret of ["jana", "Jana", "acme-corp", plain.slice(0, 12)])
    assert.equal(everything.includes(secret), false, secret);
});

test("--replace of the recipient organisation's name does not stop its address and domain being replaced", () => {
  const { after } = anonymise(invoice, { replaceWords: { "acme-corp": "Recipient" } });
  assert.equal(new URL(after.links[0].href).searchParams.get("user"), "recipient@" + RECIPIENT_DOMAIN);
  assert.match(after.text, new RegExp(`visit ${RECIPIENT_DOMAIN.replace(".", "\\.")}`, "u"));
  assert.equal(after.text.includes("Recipient.example"), false);
});

test("a link host shown in the text keeps matching the host it links to, digits and all", () => {
  const mail = [
    "From: Wallet <chief@shop.example>",
    "To: Jana Testova <jana.testova@acme-corp.example>",
    "Content-Type: text/html; charset=utf-8",
    "",
    "<p>Go to https://pub-485c938c1a1b43b2.r2.dev/x.html now, ref 99812345.</p>",
    '<a href="https://pub-485c938c1a1b43b2.r2.dev/x.html">https://pub-485c938c1a1b43b2.r2.dev/x.html</a>',
    '<a href="https://webmail.acme-corp.example/login">webmail.acme-corp.example</a>',
  ].join("\r\n");
  const { before, after } = anonymise(mail);
  assert.equal(after.links[0].text, "https://pub-485c938c1a1b43b2.r2.dev/x.html");
  assert.match(after.text, /https:\/\/pub-485c938c1a1b43b2\.r2\.dev\/x\.html now, ref 12345678\./u);
  assert.equal(after.links[1].text, "webmail." + RECIPIENT_DOMAIN, "a host naming the recipient is not protected");
  assert.equal(new URL(after.links[1].href).hostname, "webmail." + RECIPIENT_DOMAIN, "nor kept in the link itself");
  const label = (snapshot) => analyzeMessage(snapshot).label;
  assert.equal(label(after), label(before));
});
