import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { q1 } from "@countersign/db";
import { Card, Mono, PageTitle } from "@/components/ui";
import { ProveClient } from "./prove-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Prove an owner attribute", robots: { index: false } };

const ATTR: Record<string, string> = { ageOver18: "that you are 18 or older" };

export default async function ProvePage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<{ owner?: string; attribute?: string }> }) {
  const { site } = await params;
  const { owner = "", attribute = "ageOver18" } = await searchParams;
  const s = await q1<{ name: string; hostname: string }>("select name, hostname from sites where slug = $1", [site]);
  if (!s || !ATTR[attribute] || !/^[1-9A-HJ-NP-Za-km-z]{50}$/.test(owner)) notFound();
  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6 md:py-16">
      <PageTitle eyebrow="Owner proof · Concordium ID" title={`Prove ${ATTR[attribute]}`} sub={`${s.name} (${s.hostname}) asks the owner of an agent to prove this once before the agent can use its restricted pages.`} />
      <Card className="p-5 text-sm text-ink-2">
        <p>
          Owner account: <Mono>{owner}</Mono>
        </p>
        <ol className="mt-3 list-decimal space-y-1 pl-5">
          <li>Open this page in the browser where your Concordium Browser Wallet holds that account (testnet).</li>
          <li>Your wallet creates a zero-knowledge proof from your Concordium identity. The site learns only the yes-or-no answer, never your date of birth or name.</li>
          <li>In the wallet&rsquo;s request, choose the owner account itself, <span className="font-mono">{owner.slice(0, 4)}…{owner.slice(-4)}</span>, at the top. A proof made with a different account is refused, even one from the same identity.</li>
          <li>Countersign checks the proof against Concordium and that it was made with the owner account&rsquo;s credential, then remembers it for 30 days.</li>
        </ol>
        <ProveClient site={site} owner={owner} attribute={attribute} />
      </Card>
    </div>
  );
}
