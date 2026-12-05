import { q1 } from "@countersign/db";
import { ATTRIBUTES, createChallenge, type Attribute } from "@/lib/proofs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { site, owner, attribute } = (await req.json().catch(() => ({}))) as { site?: string; owner?: string; attribute?: string };
  if (!attribute || !(attribute in ATTRIBUTES)) return Response.json({ error: "Unknown attribute" }, { status: 400 });
  if (!owner || !/^[1-9A-HJ-NP-Za-km-z]{50}$/.test(owner)) return Response.json({ error: "owner must be a Concordium account address" }, { status: 400 });
  const s = await q1<{ id: string }>("select id from sites where slug = $1", [site ?? ""]);
  if (!s) return Response.json({ error: "Unknown site" }, { status: 404 });
  const c = await createChallenge(s.id, owner, attribute as Attribute);
  return Response.json(c, { headers: { "cache-control": "no-store" } });
}
