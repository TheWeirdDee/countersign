/** Shared between the demo runner (server) and the Try it / Compare pages (client). */
export type Scenario = "compare" | "pay" | "ban" | "plan";
export const SCENARIOS: Record<Scenario, { title: string; blurb: string }> = {
  compare: { title: "Ada vs an impostor", blurb: "Ada signs her requests. The impostor copies Ada's badge. Watch who gets through." },
  pay: { title: "Pay per request", blurb: "Ada calls a paid stock API, pays with x402 on Concordium, and gets her answer. Then Cleo pays Ada for a quote." },
  plan: { title: "Ada plans and buys", blurb: "Give Ada a shopping goal. Her language model picks the calls; every call is signed, checked and, when the store asks, paid." },
  ban: { title: "Block the owner", blurb: "Ada's sibling agent scrapes too fast. Block their owner and watch both agents stop." },
};

export interface StepResult {
  agent: string;
  label: string;
  request: string;
  status: number | null;
  decisionId?: string;
  outcome?: string;
  reason?: string;
  action?: string;
  owner?: string;
  baseline?: { verdict: "allowed" | "refused"; detail: string };
  payment?: { transaction?: string; amount?: string; asset?: string; payer?: string };
  error?: string;
  ms: number;
}


export const DEFAULT_GOAL = "Restock the workshop: we need sandpaper and a pack of wood glue, budget 40 euros.";
