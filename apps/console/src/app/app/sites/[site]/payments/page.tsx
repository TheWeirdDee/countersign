import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fromAtomicUnits } from "@countersign/core";
import { explorerAccount, explorerTx, shortAddr } from "@countersign/core/explorer";
import { siteAccess } from "@/lib/auth";
import { getSite, listPayments, paymentTotals } from "@/lib/data";
import { Card, Chip, Empty, Mono, PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Payments" };

const STATUS: Record<string, { tone: "ok" | "bad" | "warn" | "info"; label: string }> = {
  settled: { tone: "ok", label: "Settled" },
  pending: { tone: "warn", label: "Pending" },
  failed: { tone: "bad", label: "Failed" },
  refunded: { tone: "info", label: "Refunded" },
};

export default async function PaymentsPage({ params }: { params: Promise<{ site: string }> }) {
  const { site } = await params;
  const a = await siteAccess(site);
  if (!a) notFound();
  const [rows, totals, s] = await Promise.all([listPayments(a.site.id), paymentTotals(a.site.id), getSite(site)]);
  return (
    <>
      <PageTitle
        title="Payments"
        sub={<>x402 payments on Concordium testnet, paid to {s?.pay_to_account ? <a className="text-accent underline" href={explorerAccount(s.pay_to_account)} target="_blank" rel="noreferrer"><Mono>{shortAddr(s.pay_to_account)}</Mono></a> : "no account yet (set one in Settings)"}. Every settled payment links to its transaction. The agent pays the price from its registered agent wallet; the network fee is paid by the site&rsquo;s sponsor account (a sponsored transaction), not by the agent. Amounts are test CCD.</>}
      />
      {totals.length > 0 && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {totals.map((t) => (
            <Card key={t.asset} className="p-4">
              <p className="text-sm text-muted">{t.asset === "CCD" ? "Test CCD" : t.asset} since 00:00 UTC · last 7 days</p>
              <p className="mt-1 text-xl font-semibold tabular">{fromAtomicUnits(t.today, 6)} · {fromAtomicUnits(t.week, 6)}</p>
            </Card>
          ))}
        </div>
      )}
      {rows.length === 0 ? (
        <Empty>No payments yet. Add a Charge rule, then an agent with a wallet pays on its next request.</Empty>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="text-left text-muted">
              <tr className="border-b border-line">
                {["Time (UTC)", "Price paid by the agent", "Payer", "Wallet check", "Status", "Transaction", "Decision"].map((h) => <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const st = STATUS[p.status] ?? { tone: "info" as const, label: p.status };
                return (
                  <tr key={p.id} className="border-b border-line-2 last:border-b-0">
                    <td className="px-3 py-2 tabular whitespace-nowrap">{new Date(p.created_at).toISOString().replace("T", " ").slice(5, 19)}</td>
                    <td className="px-3 py-2 tabular">{fromAtomicUnits(p.amount_atomic, 6)} {p.asset}</td>
                    <td className="px-3 py-2">{p.payer ? <a className="text-accent underline" href={explorerAccount(p.payer)} target="_blank" rel="noreferrer"><Mono>{shortAddr(p.payer)}</Mono></a> : "—"}</td>
                    <td className="px-3 py-2">{p.wallet_match === true ? <Chip tone="ok">Agent&rsquo;s wallet</Chip> : p.wallet_match === false ? <Chip tone="bad">Other account</Chip> : "—"}</td>
                    <td className="px-3 py-2"><Chip tone={st.tone}>{st.label}</Chip>{p.error && <p className="mt-1 text-xs text-bad">{p.error}</p>}</td>
                    <td className="px-3 py-2">{p.tx_hash ? <a className="text-accent underline" href={explorerTx(p.tx_hash)} target="_blank" rel="noreferrer"><Mono>{p.tx_hash.slice(0, 10)}…</Mono></a> : "—"}</td>
                    <td className="px-3 py-2">{p.decision_id ? <a className="text-accent underline" href={`/app/sites/${site}/decisions/${p.decision_id}`}>{p.decision_id.slice(0, 8)}</a> : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
