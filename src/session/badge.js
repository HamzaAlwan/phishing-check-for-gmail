const BADGES = {
  likely: { text: "!!", color: "#8f2436", title: "Phishing Check: Likely phishing" },
  suspicious: { text: "!", color: "#8a5a12", title: "Phishing Check: Suspicious" },
};
// Gmail tab to worker: the badge level for this tab; the worker replies true once it is shown.
export const SET_BADGE = "set-badge";
export const NO_BADGE = { text: "", title: "Phishing Check" };

export function badgeAppearance(level) {
  return typeof level === "string" && Object.hasOwn(BADGES, level) ? BADGES[level] : NO_BADGE;
}

// Sends a badge level when it changes, and again after a send the worker did not confirm with `true`. `forget` drops
// the confirmed level, so the next publish sends it again: Chrome clears a tab's badge when the page leaves, and a
// page restored from the back/forward cache still holds the level it confirmed before.
export function createBadgePublisher(send) {
  let confirmed = null;
  const publish = (level) => {
    if (level === confirmed) return;
    // A send that throws at once (a tab whose extension was reloaded) counts as a failed send, never as the caller's.
    let sent;
    try {
      sent = Promise.resolve(send({ type: SET_BADGE, level }));
    } catch (error) {
      sent = Promise.reject(error);
    }
    sent.then(
      (reply) => {
        confirmed = reply === true ? level : null;
      },
      () => {
        confirmed = null;
      },
    );
  };
  publish.forget = () => {
    confirmed = null;
  };
  return publish;
}
