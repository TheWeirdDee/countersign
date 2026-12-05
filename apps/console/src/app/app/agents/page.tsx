import type { Metadata } from "next";
import { PageTitle } from "@/components/ui";
import { AgentCheck } from "./check-client";

export const metadata: Metadata = { title: "Set up your agent", description: "Give your AI agent a verifiable owner on Concordium testnet so sites can let it in." };

const STEPS: Array<[string, React.ReactNode]> = [
  ["Get a verified testnet account", <>Install the Concordium Browser Wallet, create a testnet identity and account, and request test CCD from the wallet. This account is the owner sites will see.</>],
  ["Create the agent's key", <>From a clone of the Countersign repository, run <code>pnpm countersign init --name my-agent</code> (the packages are not on npm yet). The private key stays on your machine (file mode 0600).</>],
  ["Publish the key directory", <>Serve the signed directory at <code>/.well-known/http-message-signatures-directory</code> on a host you control. <code>buildDirectoryResponse()</code> from <code>@countersign/agent</code> produces the exact response.</>],
  ["Bind, register and badge", <>Run <code>pnpm countersign setup</code> with your wallet export. It binds the key to your account (CIS-8), registers the agent in Concordium&rsquo;s Agent Registry (CIS-8004), writes the Agent Card whose hash goes on-chain, sets the agent&rsquo;s payment wallet, and checks the badge. Every step is a testnet transaction you can see on CCDExplorer.</>],
  ["Sign every request", <>Use <code>createSignedFetch()</code> from <code>@countersign/agent</code>. Add a wallet and a budget to pay x402 prices automatically; prices above your limits are refused before anything is signed.</>],
];

export default function AgentsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 md:py-16">
      <PageTitle eyebrow="For agent owners" title="Set up your agent" sub="Sites running Countersign let an agent in when a verified person answers for it. This is how you become that person for your agent, on Concordium testnet." />
      <ol className="space-y-4">
        {STEPS.map(([t, d], i) => (
          <li key={t} className="flex gap-4">
            <span aria-hidden="true" className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent tabular">{i + 1}</span>
            <div>
              <h2 className="font-semibold">{t}</h2>
              <p className="text-sm text-ink-2">{d}</p>
            </div>
          </li>
        ))}
      </ol>
      <h2 className="mb-2 mt-10 text-lg font-semibold">Check your agent</h2>
      <p className="mb-3 text-sm text-ink-2">Runs the same directory and Concordium checks a site would, so you can see which step is missing. The demo agents&rsquo; directories work here too.</p>
      <AgentCheck />
      <p className="mt-6 text-sm">Prefer your Browser Wallet? <a className="text-accent underline" href="/app/owner">Sign in as an owner</a> to see your agents, where they were refused, and add one from the browser.</p>
      <p className="mt-2 text-sm">Full reference: <a className="text-accent underline" href="/docs#agents">For agent builders</a>.</p>
    </div>
  );
}
