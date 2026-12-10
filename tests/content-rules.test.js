import assert from "node:assert/strict";
import test from "node:test";
import { checkContent } from "../src/detection/content.js";

const codes = (text) => checkContent(text, null, null, []).findings.map((finding) => finding.code);
const flagged = (text) => codes(text).includes("content-sensitive-request");

test("request lead-ins such as 'I need you to' are recognised", () => {
  assert.ok(flagged("I need you to buy 5 Apple gift cards today."));
  assert.ok(flagged("We need you to send your password."));
  assert.ok(flagged("I’d like you to buy gift cards."));
});

test("a negation after the request verb does not excuse the request", () => {
  assert.ok(flagged("Please re-enter your password, we don’t store it."));
});

test("a negation before the request verb excludes the sentence", () => {
  assert.ok(!flagged("Never share your password."));
  assert.ok(!flagged("Do not send your password."));
  assert.ok(!flagged("We don’t ask you to send your password."));
});

test("PIN matches as a credential but bare lowercase pin does not", () => {
  assert.ok(flagged("Please send your PIN."));
  assert.ok(flagged("Please send your pin code."));
  assert.ok(!flagged("Please share the pin for the meeting spot."));
});

test("a negation only counts inside the clause that holds the request verb", () => {
  assert.ok(flagged("We will never ask, but please confirm your password."));
  assert.ok(flagged("We never ask; however please confirm your password."));
  assert.ok(flagged("We would never ask though please send your password."));
  assert.ok(!flagged("Never share your password."));
  assert.ok(!flagged("Do not reply with your PIN."));
  assert.ok(!flagged("Dont send your password."));
});

test("request edge cases: PIN word boundary and non-sensitive asks", () => {
  assert.ok(flagged("Please send the PIN."));
  assert.ok(!flagged("Please send your PINE."));
  assert.ok(!flagged("I need you to send me the slides."));
});

const points = (text) =>
  checkContent(text, null, null, []).findings.find((f) => f.code === "content-sensitive-request")?.points;

test("gift-card and bank-change requests reach 30 points", () => {
  assert.equal(
    points(
      "Hi, we have changed banks. Kindly update our bank details for the next invoice payment. I need this done today.",
    ),
    30,
  );
  assert.equal(points("Are you available? I need you to buy 5 gift cards for a client. Send me the codes asap."), 30);
  assert.equal(points("Please send your new bank account number."), 30);
});

test("other request types stay at 20 points; a payment request alone is 12", () => {
  assert.equal(points("Please send your password."), 20);
  assert.equal(points("Please confirm your bank details."), 20);
  assert.equal(points("Please pay the invoice."), 12);
});

test("request verbs count after click-to, you must, failure to, in order to, sign in to", () => {
  assert.ok(flagged("Your payment failed. Click here to update your payment details to avoid losing access."));
  assert.ok(flagged("You must confirm your password."));
  assert.ok(flagged("Failure to verify your bank details will close the account."));
  assert.ok(flagged("In order to continue, please log in to confirm your password."));
  assert.ok(flagged("Sign in to verify your password."));
});

test("urgency words add the urgency finding", () => {
  for (const text of [
    "Reply asap.",
    "Do it as soon as possible.",
    "This is urgent.",
    "Act immediately.",
    "Respond right away.",
    "Pay by end of day.",
    "Send it before the end of the day.",
    "Needed by today.",
  ]) {
    assert.ok(codes(text).includes("content-urgency"), text);
  }
});

test("false-positive guards", () => {
  assert.ok(!flagged("Remember to update your app."));
  assert.ok(!flagged("We never ask you to share your password."));
  assert.ok(!flagged("You must never share your password."));
  assert.deepEqual(codes("Today we launched a new feature."), []);
  // Current behaviour: a plain invoice-attached mail has no request verb, so nothing fires.
  assert.deepEqual(codes("Please find the invoice attached."), []);
});

const check = (text) => checkContent(text, null, null, []);
const phishing = {
  de: ["Ihr Konto wurde gesperrt. Bitte bestätigen Sie Ihre Daten innerhalb von 24 Stunden.", "personal-data"],
  fr: ["Votre compte a été suspendu. Veuillez confirmer votre mot de passe dans les 24 heures.", "credentials"],
  es: ["Su cuenta ha sido bloqueada. Por favor, confirme su contraseña de inmediato.", "credentials"],
  pt: ["Sua conta foi bloqueada. Por favor, confirme sua senha imediatamente.", "credentials"],
  it: ["Il tuo account è stato sospeso. Per favore conferma i tuoi dati bancari entro 24 ore.", "personal-data"],
};

for (const [lang, [text, type]] of Object.entries(phishing)) {
  test(`${lang}: phishing sample hits urgency and a sensitive request`, () => {
    const result = check(text);
    const found = result.findings.map((finding) => finding.code);
    assert.ok(found.includes("content-urgency"), text);
    assert.ok(found.includes("content-sensitive-request"), text);
    assert.deepEqual(result.requests, [type]);
  });
}

test("the Sparkasse phishing reaches a non-zero content score", () => {
  const total = check(phishing.de[0]).findings.reduce((sum, finding) => sum + finding.points, 0);
  assert.equal(total, 28);
});

test("non-English request types, bank change and accent-less spellings", () => {
  assert.deepEqual(check("Bitte kaufen Sie Geschenkkarten und senden Sie mir die Codes.").requests, ["gift-cards"]);
  assert.deepEqual(check("Veuillez acheter des cartes cadeaux.").requests, ["gift-cards"]);
  assert.deepEqual(check("Por favor compre tarjetas de regalo.").requests, ["gift-cards"]);
  assert.deepEqual(check("Por favor compre cartões presente.").requests, ["gift-cards"]);
  assert.deepEqual(check("Per favore acquista carte regalo.").requests, ["gift-cards"]);
  assert.deepEqual(check("Bitte überweisen Sie den Betrag.").requests, ["payment"]);
  assert.deepEqual(check("Bitte ueberweisen Sie den Betrag.").requests, ["payment"]);
  assert.deepEqual(check("Veuillez payer la facture.").requests, ["payment"]);
  assert.deepEqual(check("Sie müssen Ihr Passwort innerhalb von 24 Stunden bestätigen.").requests, ["credentials"]);
  assert.deepEqual(check("Cliquez ici pour mettre à jour votre mot de passe.").requests, ["credentials"]);
  assert.deepEqual(check("Haga clic aquí para verificar su contraseña.").requests, ["credentials"]);
  assert.deepEqual(check("Clique aqui para confirmar sua senha.").requests, ["credentials"]);
  assert.deepEqual(check("Clicca qui per confermare la tua password.").requests, ["credentials"]);
  assert.deepEqual(check("¡Confirme su contraseña!").requests, ["credentials"]);
  assert.equal(points("Bitte aktualisieren Sie unsere neue Bankverbindung."), 30);
  assert.equal(points("Veuillez mettre à jour nos coordonnées bancaires."), 30);
  assert.equal(points("Por favor actualice nuestros datos bancarios."), 30);
  assert.equal(points("Por favor atualize os dados bancários."), 30);
  assert.equal(points("Per favore aggiorna le nostre coordinate bancarie."), 30);
});

test("non-English generic greetings", () => {
  for (const text of [
    "Sehr geehrter Kunde,",
    "Sehr geehrte Damen und Herren,",
    "Cher client,",
    "Estimado cliente,",
    "Prezado cliente,",
    "Gentile cliente,",
    "Caro cliente,",
  ]) {
    assert.deepEqual(codes(text), ["content-greeting"], text);
  }
  assert.deepEqual(codes("Sehr geehrter Herr Müller,"), []);
});

test("non-English false-positive guards", () => {
  const benign = [
    // newsletters
    "Unser Newsletter: neue Angebote diese Woche mit bis zu 20% Rabatt.",
    "Notre newsletter du mois : de nouvelles recettes et des conseils de saison.",
    "Nuestro boletín de esta semana trae nuevas ofertas y noticias.",
    "Nossa newsletter desta semana traz novidades e ofertas.",
    "La nostra newsletter di questa settimana porta novità e offerte.",
    // "we will never ask for your password"
    "Wir werden Sie niemals nach Ihrem Passwort fragen. Geben Sie Ihr Passwort niemals weiter.",
    "Teilen Sie niemals Ihr Passwort mit anderen.",
    "Nous ne vous demanderons jamais votre mot de passe. Ne communiquez jamais votre mot de passe.",
    "Nunca le pediremos su contraseña. Nunca comparta su contraseña.",
    "Nunca vamos pedir a sua senha. Nunca compartilhe sua senha.",
    "Non ti chiederemo mai la tua password. Non condividere mai la tua password.",
    // ordinary invoice attached
    "Im Anhang finden Sie die Rechnung für Oktober.",
    "Veuillez trouver ci-joint la facture d'octobre.",
    "Adjunto encontrará la factura de octubre.",
    "Segue em anexo a fatura de outubro.",
    "In allegato trovi la fattura di ottobre.",
  ];
  for (const text of benign) assert.deepEqual(codes(text), [], text);
});
