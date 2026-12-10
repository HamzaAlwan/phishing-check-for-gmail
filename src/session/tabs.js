// The Gmail tab opens a port of this name so the worker learns the tab, and answers the worker's ping with true.
export const GMAIL_PRESENCE = "gmail-presence";
export const GMAIL_PING = "gmail-ping";

// What the Gmail tab does with its presence port on `pagehide` and `pageshow`: "disconnect", "connect" or "none".
// A page entering the back/forward cache closes its port, so the worker clears the badge; the restore opens it again,
// so the worker registers the tab and listens for its disconnect. Only a page without a live port connects, so one
// page never holds two.
export function presenceStep(connected, { type, persisted }) {
  if (!persisted) return "none";
  if (type === "pagehide") return connected ? "disconnect" : "none";
  if (type === "pageshow") return connected ? "none" : "connect";
  return "none";
}

export function createTabRegistry(area, { key = "gmailTabs", limit = 50 } = {}) {
  let chain = Promise.resolve();
  const read = async () => {
    const stored = (await area.get(key))?.[key];
    return Array.isArray(stored) ? stored.filter(Number.isInteger) : [];
  };
  const queue = (task) => {
    const run = chain.then(task);
    chain = run.catch(() => {});
    return run;
  };
  return {
    add: (tabId) =>
      Number.isInteger(tabId)
        ? queue(async () => {
            const next = [...(await read()).filter((id) => id !== tabId), tabId].slice(-limit);
            await area.set({ [key]: next });
          })
        : Promise.resolve(),
    remove: (tabId) =>
      queue(async () => {
        await area.set({ [key]: (await read()).filter((id) => id !== tabId) });
      }),
    list: () => queue(read),
  };
}

// A busy tab that misses the ping deadline still exists, so only a rejection or a wrong reply prunes it.
export function pruneDecision(outcome) {
  return outcome === "timeout" || outcome === true ? "keep" : "remove";
}
