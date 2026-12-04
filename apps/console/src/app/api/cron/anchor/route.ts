import { q } from "@countersign/db";
import { anchorSite } from "@/lib/record";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Vercel Cron: anchor each site's chain head on Concordium testnet. */
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return new Response("forbidden", { status: 403 });
  const sites = await q<{ id: string; slug: string }>("select id, slug from sites where chain_seq > 0 order by slug");
  const out: Record<string, unknown> = {};
  for (const s of sites) {
    try {
      out[s.slug] = await anchorSite(s.id);
    } catch (e) {
      out[s.slug] = { error: (e as Error).message };
    }
  }
  await q("delete from nonces where expires_at < now()");
  await q("delete from login_attempts where at < now() - interval '1 day'");
  return Response.json(out);
}
