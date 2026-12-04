import { callerIpHash } from "@/lib/ip";
import { compareOne, demoAllowed } from "@/lib/demo/runner";
import { q } from "@countersign/db";
import { uuidv7 } from "@countersign/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  const { who } = (await req.json().catch(() => ({}))) as { who?: string };
  if (who !== "ada" && who !== "evil") return Response.json({ error: "who must be ada or evil" }, { status: 400 });
  const ip = await callerIpHash();
  if (!(await demoAllowed(ip))) return Response.json({ error: "rate_limited", retryAfter: 60 }, { status: 429, headers: { "retry-after": "60" } });
  try {
    const step = await compareOne(who);
    await q("insert into demo_runs (id, scenario, ip_hash, status, detail, finished_at) values ($1, $2, $3, 'done', $4, now())", [uuidv7(), `compare:${who}`, ip, JSON.stringify({ steps: [step] })]);
    return Response.json({ step }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
