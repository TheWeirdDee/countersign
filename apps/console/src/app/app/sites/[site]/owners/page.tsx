import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fromAtomicUnits } from "@countersign/core";
import { siteAccess } from "@/lib/auth";
import { listOwners, ownerCharged } from "@/lib/data";
import { Card, Chip, Empty, Mono, PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Owners" };

export default async function OwnersPage({ params }: { params: Promise<{ site: string }> }) {
  const { site } = await params;
  const a = await siteAccess(site);
  if (!a) notFound();
  const [owners, charged] = await Promise.all([listOwners(a.site.id), ownerCharged(a.site.id)]);
  const paid = new Map<string, string[]>();
  for (const c of charged) paid.set(c.owner_account, [...(paid.get(c.owner_account) ?? []), `${fromAtomicUnits(c.total_atomic, 6)} ${c.asset}`]);
  return (
    <>
      <PageTitle title="Owners" sub="The verified Concordium accounts behind the agents that called this site, with the agents registered to each. People's names are never shown; only account addresses. Blocking an owner refuses every agent bound to that account." />
      {owners.length === 0 ? (
        <Empty>No verified owners yet. A signed request from a registered agent adds its owner here.</Empty>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-muted">
              <tr className="border-b border-line">
                {["Owner account", "Agents", "Requests (24 h)", "Paid", "Last seen", "Status"].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {owners.map((o) => (
                <tr key={o.owner_account} className="border-b border-line-2 last:border-b-0">
                  <td className="px-3 py-2"><a className="text-accent hover:underline" href={`/app/sites/${site}/owners/${o.owner_account}`}><Mono>{o.owner_account}</Mono></a></td>
                  <td className="px-3 py-2">{o.agent_names || <span className="tabular">{o.agents}</span>}</td>
                  <td className="px-3 py-2 tabular">{o.requests_24h}</td>
                  <td className="px-3 py-2 tabular">{paid.get(o.owner_account)?.join(" · ") ?? "—"}</td>
                  <td className="px-3 py-2 tabular whitespace-nowrap">{new Date(o.last_seen).toISOString().replace("T", " ").slice(0, 16)}</td>
                  <td className="px-3 py-2">{o.banned ? <Chip tone="bad" icon="⊘">Owner blocked</Chip> : Number(o.rate_limited) > 0 ? <Chip tone="warn" icon="⏱">Rate-limited</Chip> : <Chip tone="ok">Active</Chip>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
