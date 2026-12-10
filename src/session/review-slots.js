// One AI review slot per message (key "tabId/messageId"). A slot holds the review's AbortController and request id.
// - begin: takes the slot, or returns null while another review holds it ("already in progress").
// - cancel: the page's cancel aborts with reason "canceled" and frees the slot at once, so the same message can be
//   sent again without waiting for the canceled review to unwind.
// - finish: frees the slot only if it is still this review's.
// - abortAll: a connection change aborts every running review with "connection-changed".
export function createReviewSlots() {
  const running = new Map();

  return {
    begin(key, requestId) {
      if (running.has(key)) return null;
      const controller = new AbortController();
      running.set(key, { controller, requestId });
      return controller;
    },
    cancel(key, requestId) {
      const slot = running.get(key);
      if (!slot || slot.requestId !== requestId) return false;
      running.delete(key);
      slot.controller.abort("canceled");
      return true;
    },
    finish(key, controller) {
      if (running.get(key)?.controller === controller) running.delete(key);
    },
    abortAll() {
      for (const { controller } of running.values()) controller.abort("connection-changed");
    },
    size() {
      return running.size;
    },
  };
}
