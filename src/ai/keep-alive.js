// Chrome stops an extension's background script when a fetch() reply takes over 30 seconds, and an extension API call
// resets that timer, so a slow model reply is awaited while a cheap API call runs more often than that. The idle clock
// starts at the last event, not at this call, so the first ping runs at once; the interval leaves margin for drift.
export const KEEP_ALIVE_INTERVAL_MS = 10000;

export async function withKeepAlive(
  task,
  { intervalMs = KEEP_ALIVE_INTERVAL_MS, ping = () => chrome.runtime.getPlatformInfo() } = {},
) {
  const sendPing = () => {
    // A failed ping must never decide the outcome of the request it protects.
    Promise.resolve()
      .then(ping)
      .catch(() => {});
  };
  sendPing();
  const timer = setInterval(sendPing, intervalMs);
  try {
    return await task;
  } finally {
    clearInterval(timer);
  }
}
