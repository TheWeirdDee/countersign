/**
 * Pricing, fees and the first pilot, in one place: the landing page, docs, roadmap and evidence page all render
 * from here (the README carries the same text). Every number is a measured testnet observation or a demo price,
 * and is labelled as one.
 */
import { REPO_URL } from "./site-url";

/** Observed on Concordium testnet, read from the chain with getBlockItemStatus on 8 December 2026. */
export const OBSERVED_FEE = {
  energy: 635,
  sponsorCcdMin: "7.132417",
  sponsorCcdMax: "7.138462",
  senderCcd: "0",
  txs: [
    ["Ada pays the store 0.01", "ff62ad88901b4158873c158603bfad45f43227832893715355a943c79c58b045"],
    ["Cleo pays Ada 0.02", "bae0bb5a0237fd6ce68efeb843d447809d7135b8a8db6ff445bae0b64fdf2f6e"],
    ["Replay test payment 0.01", "c04ceb53d592e375d577f39c4b706a539759e0af04799c04798b40fa9bfb916d"],
  ] as Array<[string, string]>,
};

export const PRICING = {
  title: "Who pays what",
  lead: "Operators set the price. Agents pay it. A sponsor pays the network fee. Countersign itself is open source.",
  rows: [
    {
      who: "The operator (your API)",
      what: "Sets a price per request in a charge rule: amount, asset, which paths. The price is paid to the operator's own Concordium account. Self-hosting Countersign costs nothing; there is no hosted plan yet.",
    },
    {
      who: "The agent",
      what: "Pays the price from the wallet registered for it on Concordium, within the per-request and per-day budget its owner set. Paying from any other account is refused. The agent pays no network fee.",
    },
    {
      who: "The sponsor (facilitator)",
      what: "Co-signs each payment and pays its network fee, within a daily fee budget, a per-merchant cap and a per-payer hourly cap. On this demo the sponsor is Countersign's own testnet account.",
    },
  ],
  demoPrices: [
    ["Live stock check on the demo store", "0.01 test CCD per request"],
    ["A quote from Ada's agent service", "0.02 test CCD per request"],
  ] as Array<[string, string]>,
  demoNote: "Demo prices, in test CCD, chosen to make the flow visible. They are not a pricing proposal.",
  feeNote: `Measured on testnet: each sponsored transfer used ${OBSERVED_FEE.energy} energy and cost the sponsor ${OBSERVED_FEE.sponsorCcdMin}–${OBSERVED_FEE.sponsorCcdMax} test CCD; the agent paid ${OBSERVED_FEE.senderCcd} in fees. That is far more than the demo prices. Concordium prices energy in euros and converts it with an on-chain exchange rate, and testnet's rate is not mainnet's, so this number says nothing about mainnet cost.`,
  gate: [
    "Measure the cost per successful paid request on mainnet, with the launch asset and facilitator, before setting any production price.",
    "Set a minimum price per request so the sponsor's fee is at most an agreed share of it, or pass the fee on.",
    "Cap the sponsor: a daily fee budget, a per-merchant cap and a per-payer cap, all enforced atomically at settlement (live in the facilitator now).",
    "Stop paid access automatically when the daily sponsor budget is reached; reconcile any payment whose response was lost against the chain before it is retried.",
  ],
};

export const PILOT = {
  title: "The first pilot",
  who: "An operator with one paid inventory or pricing endpoint: a parts supplier's stock API, a price-quote API, a data feed that agents already call and that the operator wants to charge for or limit.",
  setup: [
    "One endpoint, local mode, the Hono middleware from the quickstart (Express and Next.js work the same way).",
    "One rule: verified owners pay per request; everything else keeps today's behaviour.",
    "30 days on Concordium testnet, with the rollback rehearsed before day one.",
  ],
  measures: [
    "Time from clone to the first verified request on their endpoint (target: under 30 minutes).",
    "Share of agent traffic that arrives signed and verifies.",
    "Valid agents refused for anything other than their own rule (target: none).",
    "Payment success rate (target: 99% or more) and sponsor cost per paid request.",
    "Check time, p95 with a warm cache (target: 25 ms or less).",
    "Every place their developer got stuck, fixed in the docs.",
  ],
  quickstart: `${REPO_URL}/tree/main/examples/protect-hono`,
  contact: `${REPO_URL}/issues/new?title=Pilot%20enquiry&body=Endpoint%20(what%20it%20serves%2C%20who%20calls%20it)%3A%0AFramework%3A%0AWhat%20you%20want%20to%20do%20with%20agent%20traffic%20(charge%2C%20limit%2C%20block)%3A%0A`,
  contactNote: "Interested in piloting it on your API? Open a pilot enquiry on GitHub. Please don't include keys or private data.",
};
