import { CHECK_LABELS } from "./pipeline";
import { REASONS } from "./reasons";
import { shortAddr } from "./explorer";
import type { Decision } from "./decision";

const ACTION_WORD: Record<string, string> = { allow: "allowed it", block: "blocked it", rate_limit: "rate-limited it", require_attribute: "asked for an owner proof", charge: "charged it" };

/** The plain-words sentence at the top of the decision detail (PRD §13.4), generated only from the decision. */
export function plainSentence(d: Decision): string {
  const agent = d.agent?.name ?? "The agent";
  const owner = d.owner ? shortAddr(d.owner.account) : "";
  if (d.reason === "unsigned") return `No signature. The site's rule for unsigned traffic applied: ${d.action === "allow" ? "allow" : "block"}.`;
  if (d.ban && d.owner) return `${agent}'s owner ${owner} is blocked on this site (${d.ban.reason}). Refused.`;
  if (d.outcome === "unverified") return `The check couldn't complete: ${REASONS[d.reason].title}. The request was not allowed.`;
  if (d.outcome === "invalid") {
    const failed = d.checks.find((c) => !c.ok);
    const check = failed ? CHECK_LABELS[failed.step] : "Signature";
    return `A signed request failed the check '${check}': ${REASONS[d.reason].title}. It was refused.`;
  }
  const base = `${agent} (owner ${owner}) signed this request; Concordium confirms the key belongs to that owner's verified account and the agent is active with a valid badge.`;
  if (d.action === "charge" && d.payment) {
    if (d.payment.status === "settled") {
      const wallet = d.payment.walletMatch ? "the agent's registered wallet" : "another account (refused)";
      return `${base} Rule '${d.ruleName}' charged ${d.payment.amount} ${d.payment.asset}, paid by ${wallet}.`;
    }
    if (d.payment.status === "failed") return `${base} Rule '${d.ruleName}' asked for ${d.payment.amount} ${d.payment.asset}; the payment was not accepted (${REASONS[d.reason].title}).`;
    return `${base} Rule '${d.ruleName}' asked for ${d.payment.amount} ${d.payment.asset} before answering.`;
  }
  if (d.reason === "rate_limited") return `${base} Rule '${d.ruleName}' rate-limited the owner: ${REASONS.rate_limited.title.toLowerCase()}.`;
  if (d.reason === "attribute_required") return `${base} Rule '${d.ruleName}' needs an owner proof that hasn't been given yet.`;
  if (d.reason === "replayed") return `A signed request reused a nonce that was already seen. It was refused.`;
  return `${base} Rule '${d.ruleName}' ${ACTION_WORD[d.action] ?? d.action}.`;
}
