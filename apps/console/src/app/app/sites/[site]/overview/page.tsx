import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fromAtomicUnits } from "@countersign/core";
import { shortAddr } from "@countersign/core/explorer";
import { siteAccess } from "@/lib/auth";
import { overviewStats, paymentTotals } from "@/lib/data";
import { Card, Chip, Empty, LinkButton, Mono, PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Overview" };

function Tile({ label, value, href }: { label: string; value: React.ReactNode; href?: string }) {
  return (
    <Card className="p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular">{value}</p>
      {href && (
        <a className="mt-1 inline-block text-xs text-accent underline" href={href}>
          See them<span className="sr-only">: {label}</span>
        </a>
      )}
    </Card>
  );
}

export default async function OverviewPage({ params }: { params: Promise<{ site: string }> }) {
  const { site } = await params;
  const a = await siteAccess(site);
  if (!a) notFound();
  let s: Awaited<ReturnType<typeof overviewStats>>;
  let totals: Awaited<ReturnType<typeof paymentTotals>>;
  try {
    [s, totals] = await Promise.all([overviewStats(a.site.id), paymentTotals(a.site.id)]);
  } catch {
    return <p className="text-sm text-bad">Couldn&rsquo;t load numbers. Refresh to retry.</p>;
  }
  const charged = totals.filter((t) => t.today !== "0").map((t) => `${fromAtomicUnits(t.today, 6)} ${t.asset}`);
  const max = Math.max(1, ...s.hourly.map((h) => Number(h.verified) + Number(h.invalid) + Number(h.unverified)));

  return (
    <>
      <PageTitle title="Overview" sub="The last 24 hours on this site (times in UTC). Amounts are test CCD on Concordium testnet; they have no monetary value.">
        {s.totalEver > 0 ? <Chip tone="ok">Receiving traffic</Chip> : <Chip tone="info">No traffic yet</Chip>}
      </PageTitle>
      {s.totalEver === 0 ? (
        <Empty>
          <p>No requests yet. Install Countersign, then send a test request.</p>
          <p className="mt-4 flex justify-center gap-3">
            <LinkButton href="/docs">Install</LinkButton>
            <LinkButton href="/try" variant="secondary">
              Send a test request
            </LinkButton>
          </p>
        </Empty>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Tile label="Agent requests, 24 h" value={s.requests} href={`/app/sites/${site}/traffic?since=1440`} />
            <Tile label="Verified owners, 24 h" value={s.verifiedOwners} href={`/app/sites/${site}/owners`} />
            <Tile label="Charged since 00:00 UTC (test)" value={charged.length ? charged.join(" · ") : "0"} href={`/app/sites/${site}/payments`} />
            <Tile label="Refused or limited, 24 h" value={s.blocked} href={`/app/sites/${site}/traffic?since=1440`} />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
            <Card className="p-4">
              <h2 className="font-semibold">Outcomes by hour</h2>
              {s.hourly.length === 0 ? (
                <p className="mt-3 text-sm text-muted">No requests in the last 24 hours.</p>
              ) : (
                <>
                  <ul className="mt-3 flex h-40 items-end gap-1" aria-label="Requests per hour by outcome">
                    {s.hourly.map((h) => {
                      const v = Number(h.verified), i = Number(h.invalid), u = Number(h.unverified);
                      const hour = new Date(h.hour).toISOString().slice(11, 13);
                      return (
                        <li key={hour + h.hour} className="flex h-full flex-1 flex-col justify-end" title={`${hour}:00 UTC · ${v} verified, ${i} failed, ${u} unsigned`}>
                          <span className="sr-only">{`${hour}:00 UTC: ${v} verified, ${i} failed check, ${u} unsigned`}</span>
                          <span className="block bg-bad" style={{ height: `${(i / max) * 100}%` }} />
                          <span className="block bg-muted/50" style={{ height: `${(u / max) * 100}%` }} />
                          <span className="block bg-ok" style={{ height: `${(v / max) * 100}%` }} />
                        </li>
                      );
                    })}
                  </ul>
                  <p className="mt-2 flex flex-wrap gap-4 text-xs text-muted">
                    <span><span aria-hidden="true" className="mr-1 inline-block h-2 w-2 bg-ok" />Verified owner</span>
                    <span><span aria-hidden="true" className="mr-1 inline-block h-2 w-2 bg-bad" />Failed check</span>
                    <span><span aria-hidden="true" className="mr-1 inline-block h-2 w-2 bg-muted/50" />Unsigned</span>
                  </p>
                </>
              )}
            </Card>
            <Card className="p-4">
              <h2 className="font-semibold">Top owners</h2>
              {s.top.length === 0 ? (
                <p className="mt-3 text-sm text-muted">No verified owners yet.</p>
              ) : (
                <ol className="mt-3 space-y-2 text-sm">
                  {s.top.map((o) => (
                    <li key={o.owner_account} className="flex justify-between gap-2">
                      <a className="text-accent hover:underline" href={`/app/sites/${site}/owners/${o.owner_account}`}>
                        <Mono>{shortAddr(o.owner_account)}</Mono>
                      </a>
                      <span className="tabular">{o.n} requests</span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>
        </>
      )}
    </>
  );
}
