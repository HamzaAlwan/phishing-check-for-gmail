const risky = new Set([
  "exe",
  "scr",
  "js",
  "jse",
  "html",
  "htm",
  "bat",
  "cmd",
  "ps1",
  "vbs",
  "msi",
  "lnk",
  "svg",
  "shtml",
  "shtm",
  "xhtml",
  "xht",
  "mht",
  "mhtml",
  "url",
  "one",
  "onenote",
  "onepkg",
  "vhd",
  "vhdx",
  "iso",
  "img",
  "hta",
  "jar",
  "jnlp",
  "wsf",
  "wsh",
  "wsc",
  "sct",
  "vbe",
  "vb",
  "cpl",
  "chm",
  "reg",
  "scf",
  "inf",
  "pif",
  "com",
  "msp",
  "mst",
  "xll",
  "appx",
  "appxbundle",
  "msix",
  "msixbundle",
  "dll",
  "cab",
  // Remote-desktop and console files, macOS and Android installers, and archive formats seen almost only in malware mail.
  "rdp",
  "msc",
  "dmg",
  "pkg",
  "mpkg",
  "apk",
  "xapk",
  "iqy",
  "slk",
  "ace",
  "uue",
  "arj",
]);
const macros = new Set(["docm", "xlsm", "pptm", "dotm", "xltm", "potm", "ppam", "xlam", "ppsm"]);
// Binary Office formats that can carry macros. Still common from older office setups, so they weigh less.
const legacyOffice = new Set(["doc", "dot", "xls", "xlt", "xlsb", "ppt", "pot", "pps"]);
const archives = new Set(["zip", "7z", "rar", "gz", "tgz", "tar", "bz2", "tbz", "xz", "txz", "lzh", "lha", "zipx"]);
const archiveClaim =
  /\b(?:password[- ]protected|encrypted) (?:archive|zip|rar|7z)\b|\b(?:archive|zip|rar|7z)\b[^.!?\n]{0,35}\b(?:password[- ]protected|encrypted|password\s*(?:is\b|:))|\bpassword (?:for|to open) (?:the )?(?:archive|zip|rar|7z)\s*(?:is\b|:)/iu;
const deniedEncryption = /\b(?:not|never)\s+(?:password[- ]protected|encrypted)\b/iu;
// The same claim in German, French, Spanish, Portuguese, Italian and Czech.
const B = "(?<![\\p{L}\\p{N}])";
const E = "(?![\\p{L}\\p{N}])";
const protectedI18n = new RegExp(
  B +
    "(?:passwortgeschützt|kennwortgeschützt|mit (?:einem )?(?:passwort|kennwort) geschützt|verschlüsselt|" +
    "protégée?s? par (?:un )?mot de passe|chiffrée?|cryptée?|protegid[oa] (?:con|por|com) (?:contraseña|senha)|cifrad[oa]|encriptad[oa]|" +
    "criptografad[oa]|protett[oa] da password|crittografat[oa]|cifrat[oa]|chráněn[ýáo]? heslem|zašifrovan[ýáéo]?)" +
    E,
  "iu",
);
const archiveNounI18n = new RegExp(
  B +
    "(?:archiv|archive|archivo|arquivo|archivio|zip|rar|7z|datei|fichier|soubor|anhang|adjunto|anexo|allegato|příloh\\p{L}*|pièce jointe)" +
    E,
  "iu",
);
const passwordLabelI18n = new RegExp(
  B +
    "(?:(?:passwort|kennwort) (?:lautet|ist)|mot de passe\\s?(?:est|:)|contraseña (?:es|:)|senha (?:é|:)|password (?:è|:)|heslo (?:je|zní|:))" +
    E,
  "iu",
);
const negationBefore = new RegExp(B + "(?:nicht|pas|no|não|nao|non|není|nejsou|not|never)" + E, "iu");

function archiveClaimI18n(sentence) {
  const found = protectedI18n.exec(sentence);
  if (
    found &&
    archiveNounI18n.test(sentence) &&
    !negationBefore.test(sentence.slice(Math.max(0, found.index - 25), found.index))
  )
    return true;
  // "Das Passwort lautet 4471", not "Ihr Passwort ist abgelaufen".
  const label = passwordLabelI18n.exec(sentence);
  return (
    Boolean(label) &&
    (archiveNounI18n.test(sentence) ||
      /^:?\s{0,3}\S{0,20}\d/u.test(sentence.slice(label.index + label[0].length).trimStart()))
  );
}

// A loop, not /[. ]+$/: that regex backtracks quadratically on a long dot-and-space run before the last character.
function withoutTrailingDots(name) {
  let end = name.length;
  while (end > 0 && (name[end - 1] === "." || name[end - 1] === " ")) end--;
  return name.slice(0, end);
}

// The same type lists read from the last part of a link's path. Web pages and scripts are ordinary on the web, so they
// only count when the link is labelled as a document; ".com" in a path is usually a domain name, not a file.
const PAGE_TYPES = new Set(["html", "htm", "shtml", "shtm", "xhtml", "xht", "mht", "mhtml", "svg"]);
const SCRIPT_TYPES = new Set(["js", "jse", "vbs", "vbe", "vb", "ps1", "bat", "cmd", "wsf", "wsh", "wsc", "sct"]);
const NOT_LINK_FILES = new Set(["com"]);

export function linkFileKind(segment) {
  const type = /\.([a-z0-9]{1,12})$/iu.exec(withoutTrailingDots(String(segment ?? "")))?.[1].toLowerCase();
  if (!type || NOT_LINK_FILES.has(type)) return null;
  if (PAGE_TYPES.has(type)) return { type, kind: "page" };
  if (SCRIPT_TYPES.has(type)) return { type, kind: "script" };
  return risky.has(type) || macros.has(type) ? { type, kind: "program" } : null;
}

export function checkAttachments(names, text) {
  const files = Array.from(new Set(names.map((name) => name.replace(/\p{Cf}/gu, "").trim()).filter(Boolean)));
  const extension = (name) => /\.([a-z0-9]+)$/iu.exec(withoutTrailingDots(name))?.[1].toLowerCase();
  const riskyFiles = files.filter((name) => risky.has(extension(name)));
  const macroFiles = files.filter((name) => macros.has(extension(name)));
  const legacyFiles = files.filter((name) => legacyOffice.has(extension(name)));
  const archiveFiles = files.filter((name) => archives.has(extension(name)));
  const findings = [];
  if (riskyFiles.length) {
    findings.push({
      code: "attachment-risky-type",
      points: 25,
      details: riskyFiles.map((name) => 'Attachment "' + name + '" has a risky file extension.'),
    });
  }
  if (macroFiles.length) {
    findings.push({
      code: "attachment-macro",
      points: 25,
      details: macroFiles.map((name) => 'Attachment "' + name + '" uses a macro-enabled Office format.'),
    });
  }
  if (legacyFiles.length) {
    findings.push({
      code: "attachment-legacy-office",
      points: 10,
      details: legacyFiles.map(
        (name) => 'Attachment "' + name + '" uses an older Office format that can carry macros.',
      ),
    });
  }
  const protectedArchive =
    archiveFiles.length &&
    (text ?? "")
      .split(/\.(?=\s|$)|[!?\n]+/u)
      .some(
        (sentence) => (archiveClaim.test(sentence) && !deniedEncryption.test(sentence)) || archiveClaimI18n(sentence),
      );
  if (protectedArchive) {
    findings.push({
      code: "attachment-archive-claim",
      points: 15,
      details: ["The message claims an attached archive is password-protected or encrypted."],
    });
  }
  return findings;
}
