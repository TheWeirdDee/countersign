import { siteAccess } from "@/lib/auth";
import { listDecisions } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Decisions for a site, newest first. `after` returns only newer ones (used by the live traffic view). */
export async function GET(req: Request, { params }: { params: Promise<{ site: string }> }) {
  const { site } = await params;
  const a = await siteAccess(site);
  if (!a) return Response.json({ error: "not found" }, { status: 404 });
  const u = new URL(req.url).searchParams;
  const num = (k: string) => (u.get(k) && /^\d+$/.test(u.get(k)!) ? Number(u.get(k)) : undefined);
  const rows = await listDecisions(a.site.id, {
    outcome: u.get("outcome") ?? undefined,
    action: u.get("action") ?? undefined,
    owner: u.get("owner") ?? undefined,
    path: u.get("path") ?? undefined,
    sinceMinutes: num("since"),
    afterSeq: num("after"),
    beforeSeq: num("before"),
    limit: num("limit"),
  });
  return Response.json({ decisions: rows }, { headers: { "cache-control": "no-store" } });
}
