// Gmail's own notice box on a message (`.bzp`, read outside the body by the Gmail reader): its heading and sentence.
// Any box is shown as a 0-point note, so the two never silently disagree. Only Google's documented English danger
// wording scores; the spam notice ("Why is this message in spam?") does not, as a message in Spam is often genuine.
// Other interface languages get the note only.

// Each phrase is Google's own wording, confirmed on 2026-11-25:
export const DANGER_PHRASES = [
  // Gmail Help, "This message may not have been sent by..." (support.google.com/mail/answer/185812).
  "this message may not have been sent by",
  // Gmail Help, "This message could be a scam" warning (support.google.com/mail/answer/1074268).
  "this message could be a scam",
  // Google Workspace Status Dashboard, incident of 2026-01-24, which quotes the banner.
  "be careful with this message",
];
// The same yellow box also says when Gmail itself could not scan a message (the incident above): an outage, not a
// judgement of this message.
const NOT_SCANNED = /\bhas(?:n't| not) scanned this message\b/u;

const fold = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/[‘’]/gu, "'")
    .replace(/\s+/gu, " ")
    .trim();

export function isDangerAlert(alert) {
  const heading = fold(alert?.heading);
  const sentence = fold(alert?.sentence);
  if (NOT_SCANNED.test(sentence) || NOT_SCANNED.test(heading)) return false;
  return DANGER_PHRASES.some((phrase) => heading.includes(phrase) || sentence.includes(phrase));
}

const quoted = (text) => "“" + text + "”";

export function checkGmailAlert(alert) {
  if (!alert || typeof alert !== "object") return [];
  const heading = String(alert.heading ?? "").trim();
  const sentence = String(alert.sentence ?? "").trim();
  const shown = heading || sentence;
  const findings = [
    {
      code: "gmail-alert",
      points: 0,
      details: [
        shown
          ? "Gmail shows its own notice on this message: " + quoted(shown) + "."
          : "Gmail shows its own notice on this message.",
      ],
    },
  ];
  if (isDangerAlert({ heading, sentence })) {
    findings.push({
      code: "gmail-danger-alert",
      points: 25,
      details: ["Gmail itself warns about this message: " + quoted(sentence || heading) + "."],
    });
  }
  return findings;
}
