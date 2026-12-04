import { siteAccess } from "@/lib/auth";
import { getDecision } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ site: string; id: string }> }) {
  const { site, id } = await params;
  const a = await siteAccess(site);
  const d = a ? await getDecision(a.site.id, id) : undefined;
  if (!d) return Response.json({ error: "not found" }, { status: 404 });
  return new Response(JSON.stringify(d, null, 2), {
    headers: { "content-type": "application/json", "content-disposition": `attachment; filename="decision-${d.id}.json"`, "cache-control": "no-store" },
  });
}
