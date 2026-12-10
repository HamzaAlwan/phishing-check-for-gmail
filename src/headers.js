import { connectHeaderImport, returnToHeaderSource } from "./browser.js";
import { extractHeaderBlock } from "./detection/headers.js";
import { element, renderAuthentication } from "./ui/report.js";
import {
  GMAIL_ANSWER_LIMIT_MS,
  IMPORT_COPY,
  awaitingCancelAnswer,
  createImportSession,
  importChrome,
  reduceImport,
} from "./session/present.js";

const field = (id) => document.getElementById(id);
const form = document.querySelector("form");
const instructions = field("import-steps");
const fields = field("source-fields");
const paste = field("source");
const notice = field("import-notice");
const status = field("import-status");
const nextStep = field("import-next");
const closeTab = field("close-tab");
const returnGmail = field("return-gmail");
const preview = field("preview");
const confirmation = field("confirm");
const confirmationRow = field("confirm-row");
const apply = field("apply");
const sourceError = field("source-error");
const applyReason = field("apply-reason");
const MISMATCH = "These headers do not match the selected Gmail message.";
let pastedFrom = "";

// The From address in a pasted header block, for naming a mismatch; display only, the check itself is unchanged.
function fromOf(block) {
  const line = /^from:[^\S\r\n]*((?:.*)(?:\r?\n[ \t].*)*)/imu.exec(block)?.[1] ?? "";
  return /<([^<>\s]+@[^<>\s]+)>/u.exec(line)?.[1] ?? /([^\s<>"]+@[^\s<>"]+)/u.exec(line)?.[1] ?? "";
}

// A mismatch names what was found against what was expected, and what to do.
function sourceProblem(message) {
  if (message !== MISMATCH) return message;
  const expected = session.senderAddress ?? "";
  const next = " Copy the source of the selected message (More, then Show original) and paste it again.";
  if (pastedFrom && expected && pastedFrom.toLowerCase() !== expected.toLowerCase()) {
    return `This source is from ${pastedFrom}, but the selected message is from ${expected}.${next}`;
  }
  return "This source is from the same sender, but from a different message." + next;
}
let session = createImportSession();
let port;

// Runs exactly while a Cancel clicked during the import waits for Gmail's answer (awaitingCancelAnswer).
let cancelTimer;
function waitForCancelAnswer() {
  if (!awaitingCancelAnswer(session)) {
    clearTimeout(cancelTimer);
    cancelTimer = undefined;
  } else if (cancelTimer === undefined) {
    cancelTimer = setTimeout(() => {
      cancelTimer = undefined;
      paint(reduceImport(session, { type: "cancel-timeout" }));
      if (session.name === "lost") port?.disconnect();
    }, GMAIL_ANSWER_LIMIT_MS);
  }
}

function paint(next, { focus = false } = {}) {
  const previous = session.name;
  session = next;
  waitForCancelAnswer();
  const view = importChrome(session);
  field("selected-message").textContent = view.senderText;
  // A rejected paste is shown inside the form, under the field it is about, in the warning colour.
  const fieldProblem = session.name === "rejected" && !session.terminal;
  sourceError.textContent = fieldProblem ? sourceProblem(session.message) : "";
  status.textContent = fieldProblem ? "" : view.status;
  nextStep.textContent = view.nextStep;
  nextStep.hidden = !view.nextStep;
  closeTab.hidden = !view.closeVisible;
  returnGmail.hidden = session.name !== "done";
  notice.classList.toggle("notice", view.closeVisible);
  notice.hidden = !status.textContent && !view.closeVisible;
  fields.disabled = view.fieldsDisabled;
  paste.setAttribute("aria-invalid", String(session.name === "rejected" && !session.terminal));
  if (view.formHidden) paste.value = "";
  instructions.hidden = form.hidden = view.formHidden;
  preview.hidden = view.previewHidden;
  confirmationRow.hidden = view.confirmHidden;
  confirmation.checked = view.confirmed;
  apply.disabled = view.applyDisabled;
  // A disabled Import button always says why.
  applyReason.textContent = session.name === "preview" && !session.confirmed ? IMPORT_COPY.confirm : "";
  if (previous !== session.name) {
    if (session.name === "done") returnGmail.focus();
    else if (
      session.name === "reviewing" ||
      session.name === "applying" ||
      (view.closeVisible && previous !== "connecting")
    )
      status.focus();
    else if (session.name === "rejected" && !session.terminal) paste.focus();
  }
  const reports = field("authentication");
  reports.replaceChildren();
  if (!view.headers) return;
  renderAuthentication(reports, { ...view.headers, source: "User-imported", origin: "imported" });
  if (view.headers.replyTo) {
    reports.append(
      element(document, "p", {
        className: "gpc-note",
        text: "Replies go to " + view.headers.replyTo.address + ", which differs from the From address.",
      }),
    );
  }
  if (focus) (view.applyDisabled ? confirmation : apply).focus();
}

function send(request) {
  try {
    port.postMessage(request);
  } catch {
    paint(reduceImport(session, { type: "lost" }));
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (fields.disabled || !port) return;
  let source;
  try {
    source = extractHeaderBlock(paste.value);
    pastedFrom = fromOf(source);
  } catch (error) {
    paint(reduceImport(session, { type: "error", message: error.message, terminal: false }));
    return;
  }
  const reviewing = reduceImport(session, { type: "inspect" });
  if (reviewing === session) return;
  paint(reviewing);
  send({ type: "inspect", source });
});

confirmation.addEventListener("change", () => {
  paint(reduceImport(session, { type: "confirm", checked: confirmation.checked }));
});
apply.addEventListener("click", () => {
  const applying = reduceImport(session, { type: "commit" });
  if (applying === session) return;
  paint(applying);
  send({ type: "commit", confirmWeak: applying.confirmed });
});
closeTab.addEventListener("click", () => window.close());
returnGmail.addEventListener("click", async () => {
  try {
    if (await returnToHeaderSource(location.hash)) return;
  } catch {
    // The originating tab may have been closed or moved to another message.
  }
  paint(reduceImport(session, { type: "source-gone" }));
});
// While importing, Cancel is a request and the port stays open for Gmail's answer (reduceImport), for at most
// GMAIL_ANSWER_LIMIT_MS (waitForCancelAnswer).
field("cancel").addEventListener("click", () => {
  paint(reduceImport(session, { type: "cancel" }));
  if (session.name === "canceled") port?.disconnect();
});

try {
  port = connectHeaderImport(location.hash);
  if (!port) {
    paint(reduceImport(session, { type: "lost" }));
  }
  port?.onMessage.addListener((event) => {
    const previous = session.name;
    if (event.type === "ready") paint(reduceImport(session, event));
    else if (event.type === "preview") {
      paint(reduceImport(session, { type: "preview", headers: event.headers }), { focus: previous !== "preview" });
    } else if (event.type === "done") {
      paint(reduceImport(session, { type: "done" }));
      port.disconnect();
    } else if (event.type === "error") {
      paint(reduceImport(session, { type: "error", message: event.message, terminal: event.terminal }));
      if (session.name === "canceled") port.disconnect();
    }
  });
  port?.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    paint(reduceImport(session, { type: "lost" }));
  });
} catch {
  paint(reduceImport(session, { type: "lost" }));
}
