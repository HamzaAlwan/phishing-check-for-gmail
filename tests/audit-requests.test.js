import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { checkContent } from "../src/detection/content.js";

const request = (text) =>
  checkContent(text, null, null, []).findings.find(({ code }) => code === "content-sensitive-request");
const flagged = (text) => Boolean(request(text));

test("requests after a name, a purpose clause or a click instruction are requests", () => {
  for (const text of [
    "John, I need you to purchase 5 gift cards today",
    "To keep your account active, confirm your password on the page below",
    "Click the link below and enter your password",
    "Click on the button below to verify your account password",
    "Veuillez confirmer votre mot de passe pour ne pas perdre l'accès à votre compte",
    "Por favor confirme su contraseña y no pierda el acceso",
    "Per favore conferma la tua password e non perdere l'accesso",
    "Por favor, confirme sua senha e não perca o acesso",
    "Bitte bestätigen Sie Ihr Passwort, damit Sie den Zugang nicht verlieren",
    "Inicie sesión para verificar su contraseña",
    "Acesse o portal para confirmar sua senha",
  ])
    assert.ok(flagged(text), text);
});

test("negations that govern the request verb still cancel it", () => {
  for (const text of [
    "We will never ask you to share your password",
    "Please do not share your password",
    "Bitte geben Sie Ihr Passwort nicht weiter",
    "Veuillez ne jamais communiquer votre mot de passe",
    "Por favor, nunca comparta su contraseña",
    "Teilen Sie niemals Ihr Passwort mit anderen",
    "Para más información sobre su contraseña, visite la ayuda",
    "Gracias por su pago para la factura 22",
    "To keep your account safe, never share your password",
  ])
    assert.ok(!flagged(text), text);
});

test("nouns at the start of a line are not imperatives", () => {
  for (const text of [
    "Purchase order and invoice attached for your records",
    "Transfer of funds completed successfully",
    "Update: your invoice for October is ready",
    "Informe de pagamentos de outubro",
    "Payment received, thank you",
    "Zahlungen und Rechnungen im Überblick",
    "Transfer complete. Your payment of 40 EUR was sent",
  ])
    assert.ok(!flagged(text), text);
  // A sentence-initial imperative with an object is still read as a request.
  for (const text of [
    "Purchase 5 gift cards today",
    "Transfer the funds to the new account",
    "Update your password here",
    "Informe seus dados bancários",
    "Confirme su contraseña",
  ])
    assert.ok(flagged(text), text);
});

test("an ordinary pay-this-invoice sentence alone stays below Suspicious", () => {
  const result = analyzeMessage({
    sender: { name: "Accounts", address: "ar@vendor.example" },
    links: [],
    attachments: ["inv-1042.pdf"],
    text: "Please pay invoice 1042 as soon as possible",
  });
  assert.equal(result.label, "Safe", String(result.score));
  assert.ok(request("Please pay invoice 1042").points < request("Please send your password").points);
  // Gift cards and bank changes keep their full weight.
  assert.equal(request("Please update our bank details for the next invoice payment").points, 30);
});

test("C1: a stated bank-detail change plus a payment request is the strong bank-change request", () => {
  const text =
    "Please find the attached invoice. Our bank account details have changed. Please update your records and make payment to the new account.";
  assert.equal(request(text).points, 30);
  assert.equal(request("Our bank details have been updated. Please pay invoice 7 to our new account.").points, 30);
  // A change notice with no request, and a request with no change, keep their ordinary weight.
  assert.equal(request("Our bank account details have changed."), undefined);
  assert.equal(request("Please pay invoice 7 by Friday.").points, 12);
});

test("C1: password-keeping link text is a sign-in cue", async () => {
  const { hasSignInCue } = await import("../src/detection/links.js");
  const url = new URL("https://x.example/a");
  for (const text of [
    "Keep my password",
    "Keep password",
    "Update your password",
    "Verify your mailbox",
    "Validate account",
  ])
    assert.ok(hasSignInCue(text, url), text);
  for (const text of ["Password tips", "Read more", "Keep shopping"]) assert.ok(!hasSignInCue(text, url), text);
});
