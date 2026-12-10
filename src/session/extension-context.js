// Whether this page's copy of the extension can still reach the extension. When the extension is reloaded or updated,
// Chrome keeps the old content script running in every open Gmail tab, but takes its extension context away:
// `chrome.runtime.id` becomes undefined and every `chrome.runtime` and `chrome.storage` call throws "Extension context
// invalidated". Every extension call the content script makes goes through one of these, so none can throw at the page.
//
// | State | Held as        | Enter                                                                  | Leave            |
// | ----- | -------------- | ---------------------------------------------------------------------- | ---------------- |
// | alive | `lost` false   | page load                                                              | the loss is seen |
// | lost  | `lost` true    | `alive()` reads no runtime id, or a call throws or rejects with the loss | never (reload) |
//
// `alive()` only reads `chrome.runtime.id`, which never throws, so it is cheap enough to ask on every pass.
export const CONTEXT_LOST = "Extension context invalidated.";

export function isContextLoss(error) {
  return /extension context invalidated/iu.test(String(error?.message ?? ""));
}

export function createExtensionContext(chromeOf = () => globalThis.chrome) {
  let lost = false;
  const listeners = new Set();

  function lose() {
    if (lost) return;
    lost = true;
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        // A listener's failure must not reach the extension call that noticed the loss.
      }
    }
  }

  function alive() {
    if (lost) return false;
    let id;
    try {
      id = chromeOf()?.runtime?.id;
    } catch {
      id = undefined;
    }
    if (typeof id !== "string" || id === "") lose();
    return !lost;
  }

  return {
    alive,
    get lost() {
      return lost;
    },
    // Hears the loss once, when it is first noticed.
    onLost(listener) {
      listeners.add(listener);
    },
    // A synchronous extension call: its value, or `fallback` when the context is lost (the call is then not made) or
    // the call throws the loss. Any other error is passed on.
    call(run, fallback) {
      if (!alive()) return fallback;
      try {
        return run(chromeOf());
      } catch (error) {
        if (!isContextLoss(error)) throw error;
        lose();
        return fallback;
      }
    },
    // An extension call that returns a promise. Never throws: a lost context rejects without making the call, and a
    // call that throws or rejects with the loss also marks the context lost.
    request(run) {
      if (!alive()) return Promise.reject(new Error(CONTEXT_LOST));
      const noticed = (error) => {
        if (isContextLoss(error)) lose();
        throw error;
      };
      try {
        return Promise.resolve(run(chromeOf())).catch(noticed);
      } catch (error) {
        return Promise.reject(error).catch(noticed);
      }
    },
  };
}

// The content script's one context.
export const extensionContext = createExtensionContext();
