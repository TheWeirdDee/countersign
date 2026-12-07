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
      {(() => {
        const latest = Number(s?.chain_seq ?? 0);
        const anchored = anchors.filter((x) => x.status === "anchored").sort((x, y) => Number(y.to_seq) - Number(x.to_seq))[0];
        const upTo = anchored ? Number(anchored.to_seq) : 0;
        return (
          <div className="mb-4 grid gap-4 md:grid-cols-3">
            <Card className="p-4">
              <p className="text-sm text-muted">Latest record</p>
              <p className="mt-1 text-2xl font-semibold tabular">#{latest}</p>
              <p className="mt-1 text-xs text-muted">Every decision so far, hash-chained in the database.</p>
            </Card>
            <Card className="p-4">
              <p className="text-sm text-muted">Latest anchored on Concordium</p>
              <p className="mt-1 text-2xl font-semibold tabular">{anchored ? `#1–#${upTo}` : "none yet"}</p>
              {anchored?.tx_hash && (
                <a className="mt-1 inline-block text-xs text-accent underline" href={explorerTx(anchored.tx_hash)} target="_blank" rel="noreferrer">
                  receipt on CCDExplorer, {new Date(anchored.created_at).toISOString().slice(0, 16).replace("T", " ")} UTC
                </a>
              )}
            </Card>
            <Card className="p-4">
              <p className="text-sm text-muted">Not yet anchored</p>
              <p className="mt-1 text-2xl font-semibold tabular">{Math.max(0, latest - upTo)}</p>
              <p className="mt-1 text-xs text-muted">Covered by the next daily anchor (03:00 UTC).</p>
            </Card>
            <p className="text-sm text-ink-2 md:col-span-3">
              <strong className="font-medium text-ink">What this proves.</strong> Records up to the latest anchor can&rsquo;t be changed, removed or reordered without the
              recomputed head disagreeing with the hash on Concordium. Newer records are chained but only tamper-evident against the database until the next anchor. The
              anchor proves the record wasn&rsquo;t edited afterwards; it doesn&rsquo;t prove each decision was correct.
            </p>
          </div>
        );
      })()}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-4">
          <p className="text-sm text-muted">Chain head</p>
          <p className="mt-1 text-sm"><span className="tabular">#{s?.chain_seq}</span> · <Mono>{s?.chain_head}</Mono></p>
          <form method="get" className="mt-3">
            <input type="hidden" name="verify" value="1" />
            <Button type="submit" variant="secondary">Verify retained records and anchor</Button>
          </form>
          {report?.evidence && <p className="mt-3 text-sm text-ink-2">{report.evidence}</p>}
          {report && (
            <p role="status" className="mt-3 text-sm">
              {report.ok ? (
                <Chip tone="ok">{`Consistent: ${report.checked} records from #${report.from} recomputed`}</Chip>
              ) : (
                <>
                  <Chip tone="bad">Verification failed</Chip> at record #{report.brokenAt!.seq}: {report.brokenAt!.why}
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
