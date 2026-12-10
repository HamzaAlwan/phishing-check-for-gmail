import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { checkAttachments } from "../src/detection/attachments.js";

const codes = (names, text = "") => checkAttachments(names, text).map(({ code }) => code);
const points = (names, text = "") => checkAttachments(names, text).reduce((sum, { points: value }) => sum + value, 0);

test("remote-desktop, console, installer and app-package files are risky", () => {
  for (const name of [
    "connect.rdp",
    "tool.msc",
    "Update.dmg",
    "Installer.pkg",
    "invoice.apk",
    "secure.ace",
    "scan.uue",
  ]) {
    assert.deepEqual(codes([name]), ["attachment-risky-type"], name);
  }
});

test("legacy and binary Office formats are a light, separate finding", () => {
  for (const name of ["report.doc", "budget.xls", "slides.ppt", "data.xlsb", "show.pps"]) {
    assert.deepEqual(codes([name]), ["attachment-legacy-office"], name);
    assert.ok(points([name]) < 25, name);
  }
  const alone = analyzeMessage({
    sender: { name: "Ann", address: "ann@partner.example" },
    links: [],
    text: "Figures attached.",
    attachments: ["budget.xls"],
  });
  assert.equal(alone.label, "Safe");
  for (const name of ["report.docx", "budget.xlsx", "deck.pptx", "scan.pdf", "photo.jpg"])
    assert.deepEqual(codes([name]), [], name);
});

test("compound and other archive forms count for the password claim", () => {
  for (const name of ["files.tar.gz", "files.tgz", "files.gz", "files.bz2", "files.xz", "files.tar"]) {
    assert.deepEqual(
      codes([name], "The archive is password protected. Password: 1234"),
      ["attachment-archive-claim"],
      name,
    );
    assert.deepEqual(codes([name], "Logs from last night."), [], name);
  }
});

test("the password-protected archive claim is read in six more languages", () => {
  for (const text of [
    "Das Archiv ist passwortgeschützt. Das Passwort lautet 4471.",
    "L'archive est protégée par mot de passe. Mot de passe : 4471",
    "El archivo está protegido con contraseña. La contraseña es 4471.",
    "O arquivo está protegido por senha. A senha é 4471.",
    "L'archivio è protetto da password. La password è 4471.",
    "Archiv je chráněn heslem. Heslo je 4471.",
  ])
    assert.deepEqual(codes(["docs.zip"], text), ["attachment-archive-claim"], text);
  for (const text of [
    "Das Archiv ist nicht passwortgeschützt.",
    "L'archive n'est pas protégée par mot de passe.",
    "El archivo no está protegido con contraseña.",
    "Archiv není chráněn heslem.",
    "Ihr Passwort für das Kundenportal bleibt unverändert.",
    "Ihr Passwort ist abgelaufen.",
    "Votre mot de passe est expiré.",
  ])
    assert.deepEqual(codes(["docs.zip"], text), [], text);
});
