import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { q1 } from "@countersign/db";
import { publicNetwork } from "@countersign/core";
import { Card, Mono, PageTitle } from "@/components/ui";
import { ProveClient } from "./prove-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Prove an owner attribute", robots: { index: false } };

const ATTR: Record<string, string> = { ageOver18: "that you are 18 or older" };

export default async function ProvePage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<{ owner?: string; attribute?: string }> }) {
  const { site } = await params;
  const { owner = "", attribute = "ageOver18" } = await searchParams;
  const s = await q1<{ name: string; hostname: string }>("select name, hostname from sites where slug = $1", [site]);
  if (!s || !ATTR[attribute] || (owner && !/^[1-9A-HJ-NP-Za-km-z]{50}$/.test(owner))) notFound();
  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6 md:py-16">
      <PageTitle eyebrow="Owner proof · Concordium ID" title={`Prove ${ATTR[attribute]}`} sub={`${s.name} (${s.hostname}) asks the owner of an agent to prove this once before the agent can use its restricted pages.`} />
      <Card className="p-5 text-sm text-ink-2">
        <p className="break-anywhere">
          {owner ? (
            <>
              Owner account: <Mono>{owner}</Mono>
            </>
          ) : (
            <>Any testnet account with a Concordium identity can prove this. The account you pick in the wallet is the one the proof is recorded for.</>
          )}
        </p>
        <ol className="mt-3 list-decimal space-y-1 pl-5">
          <li>Open this page in the browser where your Concordium Browser Wallet is installed, set to Testnet.</li>
          <li>Your wallet creates a zero-knowledge proof from your Concordium identity. The site learns only the yes-or-no answer, never your date of birth or name.</li>
          {owner ? (
            <li>
              In the wallet&rsquo;s request, choose the owner account itself, <span className="font-mono">{owner.slice(0, 4)}…{owner.slice(-4)}</span>, at the top. A proof made with a different account is refused, even one from the same identity.
            </li>
          ) : (
            <li>Pick the account that owns your agents (the one you registered them with). The proof is stored for that account, so it counts for every agent it owns, and for no other account.</li>
          )}
          <li>Countersign checks the proof against Concordium and that it was made with that account&rsquo;s own credential, then remembers it for 30 days.</li>
        </ol>
        <p className="mt-3 text-muted">
          Why one account: a site&rsquo;s age rule asks about the person behind the agent making the request, and Countersign knows that person only by the account that owns the agent on Concordium. A proof from some other account would say nothing about them. New to the wallet? See the <a className="text-accent underline" href="/guide#wallet">guide</a>.
        </p>
        <ProveClient site={site} owner={owner} attribute={attribute} net={publicNetwork()} />
      </Card>
    </div>
  );
}
