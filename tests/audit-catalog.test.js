import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";

const codes = (name, address, links = []) =>
  analyzeMessage({ sender: { name, address }, links, text: "", attachments: [] }).findings.map(({ code }) => code);

test("Czech banks, carriers and shops are recognised when impersonated", () => {
  for (const [name, address] of [
    ["Česká spořitelna", "info@csas-overeni.example"],
    ["Komerční banka", "kb@secure-notice.example"],
    ["Fio banka", "info@fio-ucet.example"],
    ["Zásilkovna", "info@zasilkovna-platba.example"],
    ["Packeta", "noreply@parcel-desk.example"],
    ["Česká pošta", "info@posta-balik.example"],
    ["Alza.cz", "objednavky@alza-vyhra.example"],
  ])
    assert.ok(codes(name, address).includes("sender-brand-mismatch"), name);
  assert.ok(codes("Support", "x@zasilkovna-doruceni.example").includes("sender-lookalike"));
});

test("their genuine domains are not flagged", () => {
  for (const [name, address, href] of [
    ["Česká spořitelna", "info@csas.cz", "https://www.csas.cz/cs/"],
    ["Komerční banka", "info@kb.cz", "https://www.kb.cz/"],
    ["Fio banka", "info@fio.cz", "https://www.fio.cz/"],
    ["Zásilkovna", "info@zasilkovna.cz", "https://tracking.packeta.com/cs/?id=Z123"],
    ["Packeta", "info@packeta.com", "https://www.packeta.com/"],
    ["Česká pošta", "info@cpost.cz", "https://www.postaonline.cz/trackandtrace"],
    ["Alza.cz", "objednavky@alza.cz", "https://www.alza.sk/"],
  ]) {
    assert.deepEqual(codes(name, address, [{ text: "Sledovat", href }]), [], name);
  }
});

test("Czech free-mail providers count as free mail", () => {
  for (const address of ["x@seznam.cz", "x@email.cz", "x@post.cz", "x@centrum.cz"]) {
    assert.ok(codes("PayPal", address).includes("sender-free-mail"), address);
    assert.deepEqual(codes("Jana Nováková", address), [], address);
  }
});
