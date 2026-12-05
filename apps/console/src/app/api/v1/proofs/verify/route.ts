import { verifyProof } from "@/lib/proofs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const { challengeId, presentation } = (await req.json().catch(() => ({}))) as { challengeId?: string; presentation?: string };
  if (!challengeId || typeof presentation !== "string" || presentation.length > 200_000) return Response.json({ error: "challengeId and presentation are required" }, { status: 400 });
  const r = await verifyProof(challengeId, presentation);
  return Response.json(r, { status: r.ok ? 200 : 422 });
}
