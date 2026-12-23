// Whether a message's banner stays out of the page. A result with nothing for the reader to act on draws no banner:
// a line that says "no strong warning signs" on every message reads as "safe", also on the phishing the rules miss.
// `view` is presentResult's; its risk is "safe" only for a checked result with no warning that is neither a new
// sender's ("unvouched") nor partly unread ("not-checked"). The banner shows for a check the reader asked for
// (`hasAsked`: the shortcut, Manual mode's button) and in Manual mode, where it holds that button.
export function isBannerSilent(view, { mode, hasAsked }) {
  return view.risk === "safe" && mode === "automatic" && !hasAsked;
}
