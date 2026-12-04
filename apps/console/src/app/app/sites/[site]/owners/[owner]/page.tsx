import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fromAtomicUnits } from "@countersign/core";
import { explorerAccount, registryAgentUrl } from "@countersign/core/explorer";
import { siteAccess } from "@/lib/auth";
import { listBans, listDecisions, ownerAgents, ownerCharged } from "@/lib/data";
import { ActionChip, Card, Chip, Empty, LinkButton, Mono, OutcomeChip, PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Owner" };

export default async function OwnerPage({ params }: { params: Promise<{ site: string; owner: string }> }) {
  const { site, owner } = await params;
  const a = await siteAccess(site);
  if (!a || !/^[1-9A-HJ-NP-Za-km-z]{50}$/.test(owner)) notFound();
  const [agents, charged, recent, bans] = await Promise.all([ownerAgents(a.site.id, owner), ownerCharged(a.site.id, owner), listDecisions(a.site.id, { owner, limit: 20 }), listBans(a.site.id)]);
  const ban = bans.find((b) => b.owner_account === owner);
  return (
    <>
      <PageTitle title="Owner" sub={<><Mono>{owner}</Mono> · <a className="text-accent underline" href={explorerAccount(owner)} target="_blank" rel="noreferrer">CCDExplorer</a></>}>
        <div className="flex flex-wrap gap-2">
          {ban ? <Chip tone="bad" icon="⊘">{`Blocked: ${ban.reason}`}</Chip> : a.canEdit && <LinkButton variant="secondary" href={`/app/sites/${site}/bans?owner=${owner}`}>Block this owner</LinkButton>}
          {a.canEdit && <LinkButton variant="secondary" href={`/api/v1/sites/${site}/incidents?owner=${owner}`}>Export incident file</LinkButton>}
        </div>
      </PageTitle>
      <p className="mb-6 max-w-2xl text-sm text-ink-2">
        This account holds a verified Concordium identity. Countersign never sees or shows the person&rsquo;s name; disclosure needs a legal process through the identity provider.
      </p>
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="ag">
          <h2 id="ag" className="mb-2 text-lg font-semibold">Agents</h2>
          {agents.length === 0 ? <Empty>No agents seen.</Empty> : (
            <Card><ul>{agents.map((g) => (
              <li key={g.agent_token} className="flex flex-wrap justify-between gap-2 border-b border-line-2 px-4 py-2 text-sm last:border-b-0">
                <span>{g.agent_name ?? "Unnamed agent"} · <a className="text-accent underline" href={registryAgentUrl(g.agent_token)} target="_blank" rel="noreferrer"><Mono>{g.agent_token}</Mono></a></span>
                <span className="tabular text-muted">{g.requests} requests</span>
              </li>))}</ul></Card>
          )}
        </section>
        <section aria-labelledby="pd">
          <h2 id="pd" className="mb-2 text-lg font-semibold">Paid to this site</h2>
          <Card className="p-4 text-sm tabular">{charged.length ? charged.map((c) => `${fromAtomicUnits(c.total_atomic, 6)} ${c.asset}`).join(" · ") : "Nothing yet"}</Card>
        </section>
      </div>
      <section aria-labelledby="rq" className="mt-6">
        <h2 id="rq" className="mb-2 text-lg font-semibold">Recent requests</h2>
        {recent.length === 0 ? <Empty>No requests.</Empty> : (
          <Card><ul>{recent.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-2 border-b border-line-2 px-4 py-2 text-sm last:border-b-0">
              <a className="tabular text-accent hover:underline" href={`/app/sites/${site}/decisions/${d.id}`}>{new Date(d.receivedAt).toISOString().replace("T", " ").slice(5, 19)}</a>
              <span>{d.agent?.name ?? "—"}</span>
              <Mono className="text-muted">{d.request.method} {d.request.path}</Mono>
              <span className="ml-auto flex gap-1"><OutcomeChip outcome={d.outcome} reason={d.reason} /><ActionChip action={d.action} reason={d.reason} status={d.httpStatus} /></span>
            </li>))}</ul></Card>
        )}
      </section>
    </>
  );
}
