import type { Metadata } from "next";
import { Card, Chip, PageTitle } from "@/components/ui";
import { REPO_URL } from "@/lib/site-url";
import { PilotBlock, PricingBlock } from "@/components/business";

export const metadata: Metadata = {
  title: "Roadmap",
  description: "Countersign's rollout stages, from the live testnet demo to mainnet, and what has to be true before each next stage starts.",
};

type Stage = {
  n: number;
  name: string;
  status: "done" | "next" | "later";
  goal: string;
  scope: string[];
  exit: string[];
};

const STAGES: Stage[] = [
  {
    n: 1,
    name: "Live testnet",
    status: "done",
    goal: "Show the whole loop working in public, on Concordium testnet, with nothing simulated.",
    scope: [
      "Console, demo store and agent host deployed; anyone can run the checks from Compare and Try it.",
      "Signed requests checked against the Concordium Agent Registry (MCP, with a gRPC fallback).",
      "x402 payments in test CCD with a sponsored fee; owner bans; age proofs from Concordium ID.",
      "Decision records hash-chained and anchored on chain.",
    ],
    exit: [
      "A verified agent gets 200 and a copied badge gets 403, live, on every run. Done.",
      "A paid request settles on testnet with a transaction you can open in the explorer. Done.",
      "An owner signs in, registers an agent and proves their age with a real Browser Wallet. Done (agent #1808).",
      "End-to-end tests run against the live site daily and after every change. Done.",
    ],
  },
  {
    n: 2,
    name: "Private testnet pilot",
    status: "next",
    goal: "One outside API operator protects one real endpoint for 30 days, still on testnet.",
    scope: [
      "One paid data API, one endpoint, local mode, one rule: verified owners pay per request; everything else keeps today's behaviour.",
      "Their developer onboards from the examples and quickstart without our help; we note every place they get stuck.",
      "Rollback rehearsed before day one: paid access switched off and their previous protection restored, without removing the middleware.",
    ],
    exit: [
      "Clone to first verified request on their endpoint in under 30 minutes.",
      "99% or more of attempted payments settle.",
      "Verification p95 of 25 ms or less with a warm cache.",
      "No verified owner refused for anything other than their own rule.",
      "The rollback rehearsal worked and was timed.",
    ],
  },
  {
    n: 3,
    name: "Mainnet canary",
    status: "later",
    goal: "The same pilot endpoint on mainnet, with real identities and capped real payments.",
    scope: [
      "Production identity and Agent Registry configuration: one switch, CONCORDIUM_NETWORK=mainnet with the mainnet contracts, key namespace and x402 network given explicitly (no built-in values, so a missing one stops start-up instead of falling back to testnet).",
      "Payments capped per request and per day, in the launch asset (a mainnet stablecoin).",
      "Separate production credentials, sponsor and anchor keys in a KMS, and separate tenant data.",
    ],
    exit: [
      "Cost gate passed: cost per successful paid request measured on mainnet, a minimum price set from it, and the sponsor's daily fee budget and stop threshold agreed.",
      "Payments reconcile exactly under retries and delayed finality: no double charge, no unpaid 200 (sponsor budget reserved atomically at settlement and interrupted settlements reconciled by transaction hash, both in place on testnet).",
      "Tested and passed: registry outage (fails closed), stale revocation (a revoked agent is refused within the cache window), sponsor account running low, and an operator pausing payments.",
      "An external security review of the verifier is done and its findings fixed.",
      "On-call contact and incident steps agreed with the operator.",
    ],
  },
  {
    n: 4,
    name: "Controlled expansion",
    status: "later",
    goal: "More operators, added one at a time, through packages and edge templates.",
    scope: [
      "npm packages for Node and Next.js; the Cloudflare Worker template for sites without a backend change.",
      "A second pilot with an online store, measuring agent requests that were blocked before and are allowed now.",
      "Decision log export to SIEM tools; multi-region storage or an edge cache.",
    ],
    exit: [
      "Each new operator onboards from the docs alone, measured the same way as stage 2.",
      "SLOs hold across all tenants for 30 days.",
      "Standards work started: the Agent Card service entry and CIS-8 key binding proposed to Concordium, and the payer-must-be-the-agent's-wallet check proposed for x402.",
      "Agent IDP: once Concordium publishes it on testnet, attribute rules also accept a credential the agent proves itself, so an owner can grant \"over 18\" to one agent instead of all of them. Today the owner account proves it once for all its agents.",
    ],
  },
];

const STATUS = { done: { tone: "ok", label: "Done" }, next: { tone: "accent", label: "Next" }, later: { tone: "info", label: "Later" } } as const;

export default function RoadmapPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 md:py-16">
      <PageTitle
        eyebrow="Roadmap"
        title="From testnet to mainnet, in four gated stages"
        sub="Each stage has exit criteria. The next stage starts only when all of them are met. Stage 1 is live today on Concordium testnet; nothing on this page is running on mainnet."
      />
      <ol className="space-y-6">
        {STAGES.map((s) => (
          <li key={s.n}>
            <Card className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="font-mono text-sm text-muted">Stage {s.n}</span>
                <h2 className="text-xl font-semibold">{s.name}</h2>
                <Chip tone={STATUS[s.status].tone}>{STATUS[s.status].label}</Chip>
              </div>
              <p className="mt-2 text-ink-2">{s.goal}</p>
              <div className="mt-5 grid gap-6 md:grid-cols-2">
                <div className="min-w-0 break-anywhere">
                  <h3 className="text-sm font-medium text-ink">Scope</h3>
                  <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-ink-2">
                    {s.scope.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
                <div className="min-w-0 break-anywhere">
                  <h3 className="text-sm font-medium text-ink">Exit criteria</h3>
                  <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-ink-2">
                    {s.exit.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </Card>
          </li>
        ))}
      </ol>
      <section id="pilot" className="mt-14 scroll-mt-20" aria-labelledby="pilot-h">
        <h2 id="pilot-h" className="text-2xl font-semibold tracking-tight">Stage 2 in detail: the first pilot</h2>
        <div className="mt-5">
          <PilotBlock />
        </div>
      </section>
      <section id="pricing" className="mt-14 scroll-mt-20" aria-labelledby="pricing-h">
        <h2 id="pricing-h" className="text-2xl font-semibold tracking-tight">Pricing, fees and the cost gate for stage 3</h2>
        <p className="mt-2 text-sm text-ink-2">No production price is set until the mainnet canary has measured what a paid request really costs.</p>
        <div className="mt-5">
          <PricingBlock />
        </div>
      </section>
      <p className="mt-8 text-sm text-ink-2">
        The configuration changes for mainnet, the first pilot in detail, and the rollback plan are in{" "}
        <a className="text-accent underline" href={`${REPO_URL}/blob/main/docs/path-to-mainnet.md`}>
          path-to-mainnet.md
        </a>
        . Measured results so far are in{" "}
        <a className="text-accent underline" href={`${REPO_URL}/blob/main/RESULTS.md`}>
          RESULTS.md
        </a>
        .
      </p>
    </div>
  );
}
