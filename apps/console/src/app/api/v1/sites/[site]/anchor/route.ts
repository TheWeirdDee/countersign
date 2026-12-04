import { csrfOk, siteAccess } from "@/lib/auth";
import { anchorSite } from "@/lib/record";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Anchor now (site owners). The scheduled job anchors every site daily. */
export async function POST(req: Request, { params }: { params: Promise<{ site: string }> }) {
  const { site } = await params;
  const a = await siteAccess(site);
  if (!a?.user || !a.canEdit) return Response.json({ error: "forbidden" }, { status: 403 });
  if (!csrfOk(a.user, req.headers.get("x-csrf"))) return Response.json({ error: "csrf" }, { status: 403 });
  try {
    return Response.json(await anchorSite(a.site.id));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
