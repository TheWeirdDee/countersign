import type { Metadata } from "next";
import { publicNetwork } from "@countersign/core";
import { Card, Chip, Empty, Eyebrow, Mono, PageTitle } from "@/components/ui";
import { reasonTitle } from "@/components/step";
import { currentOwner, ownerAgents, ownerInbox } from "@/lib/owner";
import { OwnerSignIn, OwnerSignOut } from "./sign-in-client";
import { SetupWizard } from "./setup-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your agents", description: "Agent owners: see your registered agents, where they were refused, and add a new agent with your Browser Wallet.", robots: { index: false } };

export default async function OwnerPage() {
  const owner = await currentOwner();
  if (!owner)
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 md:py-16">
        <PageTitle eyebrow="For agent owners" title="Your agents" sub="Sign in with the Concordium account that owns your agents. You'll see every agent registered to it, where sites refused them and why, and you can add a new agent from this page." />
        <Card className="mb-4 p-6 text-sm text-ink-2">
          <h2 className="font-semibold text-ink">Before you sign in</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>
              Install the{" "}
              <a className="text-accent underline" href="https://chromewebstore.google.com/detail/concordium-wallet/mnnkpffndmickbiakofclnpoiajlegmg" target="_blank" rel="noreferrer">
                Concordium Browser Wallet
              </a>{" "}
              (Chrome, Brave or Edge on a computer).
            </li>
            <li>In the wallet, switch the network to <strong className="text-ink">Testnet</strong>.</li>
            <li>Create a testnet account with an identity (the wallet guides you; a test identity provider is fine), and request test CCD from the wallet&rsquo;s faucet.</li>
          </ol>
        </Card>
        <Card className="p-6">
          <OwnerSignIn net={publicNetwork()} />
          <p className="mt-4 text-xs text-muted">Testnet only. Signing in signs a one-time message with your wallet; it isn&rsquo;t a transaction and shares nothing but your account address.</p>
        </Card>
      </div>
    );

  const [{ agents, error }, inbox] = await Promise.all([ownerAgents(owner), ownerInbox(owner).catch(() => [])]);
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 md:py-16">
      <PageTitle
        eyebrow="For agent owners"
        title="Your agents"
        sub={
          <>
            Signed in as{" "}
            <a className="text-accent underline" href={publicNetwork().explorer ? `${publicNetwork().explorer}/account/${owner}` : undefined} target="_blank" rel="noreferrer">
              <Mono>{owner}</Mono>
            </a>
          </>
        }
      >
        <OwnerSignOut />
      </PageTitle>

      <section aria-labelledby="agents-h">
        <Eyebrow>Registered on Concordium</Eyebrow>
        <h2 id="agents-h" className="display mt-3 text-2xl">Agents</h2>
        {error && <p className="mt-3 text-sm text-warn">The registry index didn&rsquo;t answer: {error}</p>}
        {agents.length === 0 ? (
          <div className="mt-4"><Empty>No agents are registered to this account yet. Add one below.</Empty></div>
        ) : (
          <ul className="mt-4 grid gap-3 md:grid-cols-2">
            {agents.map((a) => (
              <li key={a.tokenAddress}>
                <Card className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                    <div className="min-w-0">
                      <p className="font-semibold break-anywhere">{a.name ?? `Agent #${a.tokenId}`}</p>
                      <p className="mt-0.5 font-mono text-xs text-muted break-anywhere">{a.tokenAddress}</p>
                    </div>
                    {a.badgeValid ? <Chip tone="ok">Badge valid</Chip> : <Chip tone="warn">Badge not valid</Chip>}
                  </div>
                  {!a.badgeValid && a.badgeIssue && <p className="mt-2 text-xs text-warn">{a.badgeIssue}</p>}
                  <dl className="mt-4 space-y-1 text-xs">
                    <div className="flex gap-2"><dt className="w-20 shrink-0 text-muted">Status</dt><dd>{a.status}</dd></div>
                    <div className="flex gap-2"><dt className="w-20 shrink-0 text-muted">Card</dt><dd className="break-anywhere">{a.agentUri ?? "not set"}</dd></div>
                    <div className="flex gap-2"><dt className="w-20 shrink-0 text-muted">Pays from</dt><dd className="font-mono break-anywhere">{a.agentWallet ?? "not set"}</dd></div>
                  </dl>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="proof-h" className="mt-16">
        <Eyebrow>Owner proof</Eyebrow>
        <h2 id="proof-h" className="display mt-3 text-2xl">Prove your age for a site</h2>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Some sites only let an agent use restricted pages once its owner has proved they are 18 or older. The proof comes from your Concordium identity; the site learns only
          yes or no.
        </p>
        <a className="mt-4 inline-flex min-h-11 items-center rounded-md border border-line bg-raised px-4 text-sm font-medium hover:bg-line-2" href={`/prove/northwind?owner=${owner}`}>
          Prove your age for the Northwind demo store
        </a>
      </section>

      <section aria-labelledby="inbox-h" className="mt-16">
        <Eyebrow>Last 7 days</Eyebrow>
        <h2 id="inbox-h" className="display mt-3 text-2xl">Inbox: where your agents were refused</h2>
        <p className="mt-2 max-w-2xl text-sm text-muted">Every refusal of your agents on sites that use this Countersign console, with the reason and the full trace.</p>
        {inbox.length === 0 ? (
          <div className="mt-4"><Empty>No refusals in the last 7 days.</Empty></div>
        ) : (
          <div className="panel mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr className="border-b border-line">
                  <th className="px-4 py-2 font-medium">Time (UTC)</th>
                  <th className="px-4 py-2 font-medium">Site</th>
                  <th className="px-4 py-2 font-medium">Agent</th>
                  <th className="px-4 py-2 font-medium">Request</th>
                  <th className="px-4 py-2 font-medium">Why</th>
                </tr>
              </thead>
              <tbody>
                {inbox.map((r) => (
                  <tr key={r.id} className="border-b border-line-2 last:border-b-0">
                    <td className="px-4 py-2 tabular text-muted">
                      {r.isDemo ? (
                        <a className="text-accent hover:underline" href={`/app/sites/${r.site}/decisions/${r.id}`}>{r.receivedAt.slice(5, 19).replace("T", " ")}</a>
                      ) : (
                        r.receivedAt.slice(5, 19).replace("T", " ")
                      )}
                    </td>
                    <td className="px-4 py-2">{r.siteName}</td>
                    <td className="px-4 py-2">{r.agent ?? "—"}</td>
                    <td className="px-4 py-2 font-mono text-xs">{r.method} {r.path}</td>
                    <td className="px-4 py-2">
                      <span className="text-ink">{r.status}</span> <span className="text-ink-2">{reasonTitle(r.reason)}</span>
                      {r.ruleName && <span className="text-muted"> · {r.ruleName}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="add-h" className="mt-16">
        <Eyebrow>With your Browser Wallet</Eyebrow>
        <h2 id="add-h" className="display mt-3 text-2xl">Add an agent</h2>
        <p className="mb-4 mt-2 max-w-2xl text-sm text-muted">Each on-chain step is built by Concordium&rsquo;s Agent Registry for your account; your wallet shows it and submits it. Testnet transactions cost a little test CCD.</p>
        <SetupWizard owner={owner} net={publicNetwork()} />
      </section>
    </div>
  );
}
