import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { hasSignInCue, inspectLink } from "../src/detection/links.js";
import { defaultCatalog } from "../src/detection/catalog.js";

const url = new URL("https://example.test/x");
const codes = (result) => result.findings.map(({ code }) => code);

test("sign-in link text is read in six more languages", () => {
  for (const text of [
    "Jetzt anmelden",
    "Einloggen",
    "Se connecter",
    "Connectez-vous",
    "Iniciar sesión",
    "Inicie sesión",
    "Fazer login",
    "Iniciar sessão",
    "Accedi",
    "Effettua l'accesso",
    "Přihlásit se",
    "Přihlaste se",
    "Passwort zurücksetzen",
    "Réinitialiser le mot de passe",
    "Restablecer contraseña",
    "Redefinir senha",
    "Reimposta password",
    "Obnovit heslo",
  ]) {
    assert.ok(hasSignInCue(text, url), text);
  }
  for (const text of [
    "Zum Newsletter",
    "Lire la suite",
    "Ver pedido",
    "Ver mais",
    "Scopri di più",
    "Více informací",
    "Abmelden vom Newsletter",
  ]) {
    assert.ok(!hasSignInCue(text, url), text);
  }
});

test("download link text is read in six more languages", () => {
  for (const text of [
    "Dokument herunterladen",
    "Télécharger la facture",
    "Descargar factura",
    "Baixar documento",
    "Scarica il documento",
    "Stáhnout dokument",
    "Anhang öffnen",
    "Ouvrir le document",
    "Abrir el documento",
    "Apri il documento",
    "Otevřít dokument",
  ]) {
    assert.ok(inspectLink({ text, href: "https://example.test/a" }, defaultCatalog).download, text);
  }
  assert.ok(!inspectLink({ text: "Mehr erfahren", href: "https://example.test/a" }, defaultCatalog).download);
});

test("a body brand claim is read in six more languages", () => {
  for (const text of [
    "Wir sind das Sicherheitsteam von PayPal.",
    "Nous sommes PayPal.",
    "Le escribimos en nombre de PayPal.",
    "Em nome de PayPal, informamos que sua conta foi limitada.",
    "Le scriviamo per conto di PayPal.",
    "Píšeme vám jménem PayPal.",
  ]) {
    const result = analyzeMessage({
      sender: { name: "Service", address: "info@service-desk.example" },
      links: [],
      text,
      attachments: [],
    });
    assert.ok(codes(result).includes("content-brand-claim"), text);
  }
  for (const text of [
    "Wir sind ein kleiner Laden. Bezahlung auch mit PayPal möglich.",
    "Nous acceptons PayPal et les cartes.",
    "Aceptamos pagos con PayPal.",
    "Pague com PayPal ou cartão.",
    "Puoi pagare con PayPal.",
    "Platit můžete přes PayPal.",
  ]) {
    const result = analyzeMessage({
      sender: { name: "Shop", address: "info@shop.example" },
      links: [],
      text,
      attachments: [],
    });
    assert.ok(!codes(result).includes("content-brand-claim"), text);
  }
});

test("a German brand claim with a password request and an off-domain Anmelden link is caught", () => {
  const result = analyzeMessage({
    sender: { name: "Kundenservice", address: "info@service-desk.example" },
    links: [{ text: "Jetzt anmelden", href: "https://konto-check.example/login" }],
    text: "Wir sind das Sicherheitsteam von PayPal. Bitte bestätigen Sie Ihr Passwort.",
    attachments: [],
  });
  assert.ok(codes(result).includes("link-unrelated-login"), codes(result).join());
  assert.notEqual(result.label, "Safe");
});
