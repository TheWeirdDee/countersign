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
  ms: number;
}


export const DEFAULT_GOAL = "Restock the workshop: we need sandpaper and a pack of wood glue, budget 40 euros.";
