import { siteAccess } from "@/lib/auth";
import { buildIncident } from "@/lib/record";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Download an incident file for one owner (site owners; anyone on the public demo site). */
export async function GET(req: Request, { params }: { params: Promise<{ site: string }> }) {
  const { site } = await params;
  const a = await siteAccess(site);
  if (!a || !(a.canEdit || a.site.is_demo)) return Response.json({ error: "not found" }, { status: 404 });
  const u = new URL(req.url).searchParams;
  const owner = u.get("owner") ?? "";
  if (!/^[1-9A-HJ-NP-Za-km-z]{50}$/.test(owner)) return Response.json({ error: "owner must be a Concordium account address" }, { status: 400 });
  const date = (k: string) => (u.get(k) && !Number.isNaN(Date.parse(u.get(k)!)) ? new Date(u.get(k)!).toISOString() : undefined);
  const { json, digest } = await buildIncident(a.site.id, owner, a.user?.username ?? null, date("from"), date("to"));
  return new Response(json, {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="countersign-incident-${owner.slice(0, 8)}-${digest.slice(0, 8)}.json"`,
      "x-content-sha256": digest,
      "cache-control": "no-store",
    },
  });
}
