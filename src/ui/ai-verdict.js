import { EVIDENCE, VERDICTS } from "../session/review.js";
import { element } from "./report.js";
import { displayRiskLabel, RESULT_ACTIONS } from "./guidance.js";
import { icon } from "./icons.js";
import { LABELS, UNVOUCHED_LABEL } from "../settings.js";

export { ICONS, icon } from "./icons.js";

const LOCAL = { [LABELS.safe]: "low-risk", [LABELS.suspicious]: "suspicious", [LABELS.likely]: "likely-phishing" };

const AI_LOW_RISK_CAVEAT = "An opinion on the data it was sent, not a guarantee.";

const reviewTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function verdictView({ verdict, reason, evidence, localLabel }) {
  const local = LOCAL[localLabel] ?? (localLabel === UNVOUCHED_LABEL ? "unvouched" : undefined);
  // "Can't vouch for this sender" says nothing about the message, so the AI's low risk neither matches nor contradicts it.
  const isIncomparable = !local || (local === "unvouched" && verdict === "low-risk");
  const agreement =
    verdict === "uncertain" || isIncomparable
      ? null
      : local === verdict
        ? { agrees: true, text: "Matches the local check" }
        : { agrees: false, text: `Local check: ${displayRiskLabel(localLabel)}` };
  // Only the extension's own labels reach the page; an id outside the fixed set is dropped.
  const tags = (Array.isArray(evidence) ? evidence : [])
    .filter((id) => Object.hasOwn(EVIDENCE, id))
    .map((id) => ({ id, label: EVIDENCE[id] }));
  return { label: VERDICTS[verdict], reason, agreement, evidence: tags };
}

export function renderAiVerdict(
  container,
  { verdict, reason, evidence, localLabel, note, review, previous = false, animate = false },
) {
  const { ownerDocument: document } = container;
  const view = verdictView({ verdict, reason, evidence, localLabel });
  const card = element(document, "div", { className: "gpc-ai-verdict" });
  card.dataset.verdict = verdict;
  card.dataset.animate = String(animate);
  if (view.agreement?.agrees === false) {
    card.dataset.conflict = "true";
    card.append(element(document, "strong", { className: "gpc-ai-conflict", text: "The checks disagree" }));
    card.append(
      element(document, "p", {
        className: "gpc-ai-verdict-note",
        text: note ? `${note} ${RESULT_ACTIONS[0].text}` : RESULT_ACTIONS[0].text,
      }),
    );
  }
  const head = element(document, "div", { className: "gpc-ai-verdict-head" });
  // A plain circle-check for the AI's low risk, never a shield that reads as "safe"; a disagreement shows "differ".
  const shape = view.agreement?.agrees === false ? "differ" : verdict === "low-risk" ? "circle-check" : verdict;
  head.append(
    icon(document, shape, "gpc-icon gpc-ai-verdict-icon"),
    element(document, "strong", { className: "gpc-ai-verdict-label", text: view.label }),
  );
  if (view.agreement) {
    const chip = element(document, "span", { className: "gpc-ai-agreement" });
    chip.dataset.agrees = String(view.agreement.agrees);
    chip.append(icon(document, view.agreement.agrees ? "agree" : "differ"), view.agreement.text);
    head.append(chip);
  }
  card.append(head, element(document, "p", { className: "gpc-ai-reason", text: view.reason }));
  if (view.evidence.length) {
    // Not a ul: Gmail's own list styles indent every li on its pages.
    const list = element(document, "div", { className: "gpc-ai-evidence" });
    list.setAttribute("role", "list");
    list.setAttribute("aria-label", "Evidence the AI named");
    const lead = element(document, "span", { className: "gpc-ai-evidence-lead", text: "Based on" });
    lead.setAttribute("aria-hidden", "true");
    list.append(lead);
    for (const { id, label } of view.evidence) {
      const item = element(document, "span", { text: label });
      item.setAttribute("role", "listitem");
      item.dataset.evidence = id;
      list.append(item);
    }
    card.append(list);
  }
  if (verdict === "low-risk")
    card.append(element(document, "p", { className: "gpc-ai-caveat", text: AI_LOW_RISK_CAVEAT }));
  if (review?.startedAt)
    card.append(
      element(document, "p", {
        className: "gpc-note gpc-review-scope",
        text: `${previous ? "Previous review" : "Reviewed"} · ${review.includeEmail ? "Check summary and email" : "Check summary only"} · ${reviewTime.format(review.startedAt)}`,
      }),
    );
  container.append(card);
}
