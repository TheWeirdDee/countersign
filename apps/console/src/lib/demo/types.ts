/** Shared between the demo runner (server) and the Try it / Compare pages (client). */
export type Scenario = "compare" | "pay" | "ban" | "plan" | "age";
export const SCENARIOS: Record<Scenario, { title: string; blurb: string; action: string; note?: string }> = {
  compare: { title: "Ada vs an impostor", blurb: "Ada signs her requests. The impostor copies Ada's public badge but can't sign with her key. Watch who gets through.", action: "Send Ada and the impostor", note: "Start here" },
  pay: { title: "Pay per request", blurb: "Ada calls a paid stock API and pays 0.01 test CCD with x402; the network fee is sponsored. Then Cleo pays Ada 0.02 test CCD for a quote.", action: "Pay for a stock check" },
  ban: { title: "Block the owner account", blurb: "Bram, registered to the same owner account as Ada, scrapes too fast. Block that owner account and watch both agents stop while an agent of another account carries on. It runs on an isolated copy of the store and lifts its block when it ends.", action: "Block Bram's owner account" },
  plan: { title: "Ada plans and buys", blurb: "Give Ada a shopping goal. Her language model picks the calls; every call is signed, checked and, when the store asks, paid in test CCD.", action: "Ask Ada to shop" },
  age: { title: "Age check with Concordium ID", blurb: "Ada asks for an 18+ product. Until her owner account proves it is 18 or older, with a zero-knowledge proof from the Concordium Browser Wallet, she is refused with a link to prove it. After the proof, the same request is allowed.", action: "Send Ada to the 18+ shelf" },
};

export interface StepResult {
  agent: string;
  label: string;
  request: string;
  status: number | null;
  /** Slug of the Countersign site that made the decision (the trace lives under it). */
  site?: string;
  decisionId?: string;
  outcome?: string;
  reason?: string;
  action?: string;
  owner?: string;
  baseline?: { verdict: "allowed" | "refused"; detail: string };
  payment?: { transaction?: string; amount?: string; asset?: string; payer?: string; payTo?: string };
  /** For a refusal that a proof can lift: where the agent's owner proves the attribute. */
  proofUrl?: string;
  /** For a placed order: the store's confirmation page for it. */
  orderUrl?: string;
  error?: string;
  /** Ada's own words (her plan or closing summary), not an HTTP request. Never judged as a request. */
  narration?: boolean;
  /** The first attempt hit a registry outage and this is the single bounded retry (read-only steps only). */
  retried?: boolean;
  ms: number;
}

/**
 * How a finished run ended, judged against what the scenario is meant to show. Only "as_expected" is reported
 * as done; a run that streamed every step but hit a Concordium outage, or got other answers, says so instead.
 */
export type RunOutcome = "as_expected" | "unavailable" | "unexpected";

export const isUnavailable = (s: StepResult) => s.reason === "registry_unavailable" || s.status === 503;

const statuses = (steps: StepResult[]) => steps.map((s) => s.status);
const same = (a: Array<number | null>, b: number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

export function assessRun(scenario: Scenario, all: StepResult[]): { outcome: RunOutcome; note: string } {
  // Only HTTP requests are judged; Ada's narration (plan, closing summary) is not a request.
  const steps = all.filter((s) => !s.narration);
  if (steps.some(isUnavailable)) {
    const n = steps.filter(isUnavailable).length;
    return { outcome: "unavailable", note: `Concordium's registry was temporarily unavailable for ${n} of ${steps.length} request${steps.length === 1 ? "" : "s"}, so ${n === 1 ? "it was" : "they were"} refused (Countersign fails closed). Try again shortly.` };
  }
  const st = statuses(steps);
  const ok = (() => {
    switch (scenario) {
      case "compare":
        return same(st, [200, 403]);
      case "pay":
        return same(st, [200, 200]) && steps.every((s) => !!s.payment?.transaction);
      case "ban":
        return same(st, [200, 200, 200, 200, 200, 429, 403, 403, 200]);
      case "age":
        // Either state is the scenario working: refused until the owner proves, allowed after.
        return steps.length === 1 && ((steps[0]!.status === 403 && steps[0]!.reason === "attribute_required") || steps[0]!.status === 200);
      case "plan":
        // Done only when the order was actually placed: a 201 checkout with its order link, and no server errors.
        return steps.every((s) => s.status != null && s.status < 500 && !s.error) && steps.some((s) => s.status === 201 && !!s.orderUrl);
    }
  })();
  if (ok) return { outcome: "as_expected", note: "" };
  const expected: Record<Scenario, string> = {
    compare: "Ada 200, then the impostor 403",
    pay: "two paid 200s, each with a settled transaction",
    ban: "five 200s, a 429, two 403s for the blocked owner account, then 200 for Cleo",
    age: "403 attribute_required before the proof, or 200 after it",
    plan: "an order placed (checkout 201 with its order link) and no server errors",
  };
  return { outcome: "unexpected", note: `Expected ${expected[scenario]}; got ${st.map((s) => s ?? "no answer").join(", ")}.` };
}


export const DEFAULT_GOAL = "Restock the workshop: we need sandpaper and a pack of wood glue, budget 40 euros.";

/**
 * One bounded retry for a read-only request that met a registry outage (503 registry_unavailable). Each attempt is
 * a fresh signed request with its own decision; a second outage is returned as is, never reported as a result.
 * Only for requests with no side effects: never for paid or rate-limited steps.
 */
export async function retryOnceIfUnavailable(send: () => Promise<StepResult>, waitMs = 1500): Promise<StepResult> {
  const first = await send();
  if (!isUnavailable(first)) return first;
  await new Promise((r) => setTimeout(r, waitMs));
  return { ...(await send()), retried: true };
}
