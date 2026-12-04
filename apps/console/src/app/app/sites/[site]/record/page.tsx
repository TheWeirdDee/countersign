import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { explorerTx } from "@countersign/core/explorer";
import { siteAccess } from "@/lib/auth";
import { getSite, listAnchors } from "@/lib/data";
import { verifySiteChain } from "@/lib/record";
import { Button, Card, Chip, Empty, Mono, PageTitle } from "@/components/ui";
import { AnchorButton } from "./anchor-button";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata: Metadata = { title: "Record" };

export default async function RecordPage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<{ verify?: string }> }) {
  const { site } = await params;
  const { verify } = await searchParams;
  const a = await siteAccess(site);
  if (!a) notFound();
  const [s, anchors] = await Promise.all([getSite(site), listAnchors(a.site.id)]);
  const report = verify ? await verifySiteChain(a.site.id) : null;
  return (
    <>
      <PageTitle
        title="Record"
        sub="Every decision is appended to a hash chain: each record's hash covers its contents and the previous hash. The chain head is anchored on Concordium testnet, so later edits are detectable."
      />
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-4">
          <p className="text-sm text-muted">Chain head</p>
          <p className="mt-1 text-sm"><span className="tabular">#{s?.chain_seq}</span> · <Mono>{s?.chain_head}</Mono></p>
          <form method="get" className="mt-3">
            <input type="hidden" name="verify" value="1" />
            <Button type="submit" variant="secondary">Verify the whole chain</Button>
          </form>
          {report && (
            <p role="status" className="mt-3 text-sm">
              {report.ok ? (
                <Chip tone="ok">{`Intact: ${report.checked} records from #${report.from} recomputed`}</Chip>
              ) : (
                <>
                  <Chip tone="bad">Broken</Chip> at record <a className="text-accent underline" href={`/app/sites/${site}/decisions/${report.brokenAt!.id}`}>#{report.brokenAt!.seq}</a>: {report.brokenAt!.why}
                </>
              )}
            </p>
          )}
        </Card>
        <Card className="p-4">
          <p className="text-sm text-muted">Anchoring</p>
          <p className="mt-1 text-sm text-ink-2">A scheduled job writes <Mono>countersign:v1:&lt;site&gt;:&lt;seq&gt;:&lt;head&gt;</Mono> to Concordium with RegisterData once a day.</p>
          {a.canEdit && a.user && <div className="mt-3"><AnchorButton slug={site} csrf={a.user.csrf} /></div>}
        </Card>
      </div>
      <h2 className="mb-2 mt-8 text-lg font-semibold">Anchors</h2>
      {anchors.length === 0 ? (
        <Empty>No anchors yet.</Empty>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-muted">
              <tr className="border-b border-line">
                {["Time", "Records", "Chain head", "Status", "Transaction"].map((h) => <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {anchors.map((x) => (
                <tr key={x.id} className="border-b border-line-2 last:border-b-0">
                  <td className="px-3 py-2 tabular whitespace-nowrap">{new Date(x.created_at).toISOString().replace("T", " ").slice(0, 16)} UTC</td>
                  <td className="px-3 py-2 tabular">#{x.from_seq}–#{x.to_seq}</td>
                  <td className="px-3 py-2"><Mono>{x.chain_head.slice(0, 16)}…</Mono></td>
                  <td className="px-3 py-2">{x.status === "anchored" ? <Chip tone="ok">Anchored</Chip> : x.status === "failed" ? <Chip tone="bad">Failed</Chip> : <Chip tone="warn">Pending</Chip>}{x.error && <p className="mt-1 text-xs text-bad">{x.error}</p>}</td>
                  <td className="px-3 py-2">{x.tx_hash ? <a className="text-accent underline" href={explorerTx(x.tx_hash)} target="_blank" rel="noreferrer"><Mono>{x.tx_hash.slice(0, 12)}…</Mono></a> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <p className="mt-6 text-sm text-ink-2">
        Need evidence about one owner? Open the owner from <a className="text-accent underline" href={`/app/sites/${site}/owners`}>Owners</a> and export an incident file: their decisions with chain links and the latest anchor.
      </p>
    </>
  );
}
