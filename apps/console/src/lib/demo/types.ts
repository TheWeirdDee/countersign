/** Shared between the demo runner (server) and the Try it / Compare pages (client). */
export type Scenario = "compare" | "pay" | "ban" | "plan";
export const SCENARIOS: Record<Scenario, { title: string; blurb: string; action: string; note?: string }> = {
  compare: { title: "Ada vs an impostor", blurb: "Ada signs her requests. The impostor copies Ada's public badge but can't sign with her key. Watch who gets through.", action: "Send Ada and the impostor", note: "Start here" },
  pay: { title: "Pay per request", blurb: "Ada calls a paid stock API and pays 0.01 test CCD with x402; the network fee is sponsored. Then Cleo pays Ada 0.02 test CCD for a quote.", action: "Pay for a stock check" },
  ban: { title: "Block the owner account", blurb: "Bram, registered to the same owner account as Ada, scrapes too fast. Block that owner account and watch both agents stop while an agent of another account carries on. It runs on an isolated copy of the store and lifts its block when it ends.", action: "Block Bram's owner account" },
  plan: { title: "Ada plans and buys", blurb: "Give Ada a shopping goal. Her language model picks the calls; every call is signed, checked and, when the store asks, paid in test CCD.", action: "Ask Ada to shop" },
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
  /** For a placed order: the store's confirmation page for it. */
  orderUrl?: string;
  error?: string;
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

export function assessRun(scenario: Scenario, steps: StepResult[]): { outcome: RunOutcome; note: string } {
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
      case "plan":
        return steps.length > 0 && steps.every((s) => s.status != null && s.status < 500 && !s.error);
    }
  })();
  if (ok) return { outcome: "as_expected", note: "" };
  const expected: Record<Scenario, string> = {
    compare: "Ada 200, then the impostor 403",
    pay: "two paid 200s, each with a settled transaction",
    ban: "five 200s, a 429, two 403s for the blocked owner account, then 200 for Cleo",
    plan: "every call answered without a server error",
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
