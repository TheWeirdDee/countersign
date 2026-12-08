import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { explorerAccount } from "@countersign/core/explorer";
import { siteAccess } from "@/lib/auth";
import { listBans } from "@/lib/data";
import { liftBan } from "@/lib/actions";
import { Card, Empty, Mono, PageTitle } from "@/components/ui";
import { BanForm } from "./ban-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Blocked owners" };

export default async function BansPage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<{ owner?: string }> }) {
  const { site } = await params;
  const { owner } = await searchParams;
  const a = await siteAccess(site);
  if (!a) notFound();
  const bans = await listBans(a.site.id);
  const lift = liftBan.bind(null, site);
  return (
    <>
      <PageTitle title="Blocked owners" sub="A block covers every agent bound to the owner's Concordium account. Blocks are checked on every request and never cached." />
      {bans.length === 0 ? (
        <Empty>
          No owners are blocked right now.
          {a.site.is_demo && (
            <>
              {" "}To see one, run <a className="text-accent underline" href="/try">Block the owner account</a> on Try it: it blocks the owner account of Bram and Ada on an isolated copy of this store (site northwind-ban), shows both refused and Cleo allowed, then lifts the block.
            </>
          )}
        </Empty>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-muted">
              <tr className="border-b border-line">
                <th scope="col" className="px-3 py-2 font-medium">Owner</th>
                <th scope="col" className="px-3 py-2 font-medium">Reason</th>
                <th scope="col" className="px-3 py-2 font-medium">Since</th>
                <th scope="col" className="px-3 py-2 font-medium text-right">Refused since</th>
                <th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {bans.map((b) => (
                <tr key={b.id} className="border-b border-line-2 last:border-b-0">
                  <td className="px-3 py-2"><a className="text-accent hover:underline" href={`/app/sites/${site}/owners/${b.owner_account}`}><Mono>{b.owner_account}</Mono></a> · <a className="text-xs text-muted underline" href={explorerAccount(b.owner_account)} target="_blank" rel="noreferrer">CCDExplorer</a></td>
                  <td className="px-3 py-2">{b.reason}</td>
                  <td className="px-3 py-2 tabular whitespace-nowrap">{new Date(b.created_at).toISOString().replace("T", " ").slice(0, 16)} UTC</td>
                  <td className="px-3 py-2 tabular text-right">{b.refused_since}</td>
                  <td className="px-3 py-2 text-right">
                    {a.canEdit && a.user && (
                      <form action={lift}>
                        <input type="hidden" name="csrf" value={a.user.csrf} />
                        <input type="hidden" name="id" value={b.id} />
                        <button className="min-h-11 rounded px-2 text-accent hover:bg-accent-soft">Unblock</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <div className="mt-6">
        {a.canEdit && a.user ? (
          <BanForm slug={site} csrf={a.user.csrf} owner={owner} />
        ) : (
          <p className="text-sm text-muted">
            {a.site.is_demo ? <>On the public demo site, use <a className="text-accent underline" href="/try">Try it → Block the owner account</a> to see a block in action. </> : null}
            <a className="text-accent underline" href={`/login?next=/app/sites/${site}/bans`}>Sign in</a> as a site owner to block owners.
          </p>
        )}
      </div>
    </>
  );
}
