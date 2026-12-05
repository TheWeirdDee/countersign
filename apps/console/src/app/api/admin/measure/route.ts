import { timingSafeEqual } from "node:crypto";
import { q } from "@countersign/db";
import { uuidv7 } from "@countersign/core";
import { measure } from "@/lib/measure";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Operator-only: run the live measurement here, where the demo agents' keys already live. Bearer CRON_SECRET. */
export async function POST(req: Request) {
  const want = Buffer.from(`Bearer ${process.env.CRON_SECRET ?? ""}`);
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  if (!process.env.CRON_SECRET || want.length !== got.length || !timingSafeEqual(want, got)) return new Response("forbidden", { status: 403 });
  const rounds = Math.min(20, Math.max(1, Number(new URL(req.url).searchParams.get("rounds") ?? 10)));
  const lines: string[] = [];
  const r = await measure({ rounds, log: (...a) => lines.push(a.map(String).join(" ")) });
  await q("insert into demo_runs (id, scenario, status, detail, finished_at) values ($1, 'measure', 'done', $2, now())", [uuidv7(), JSON.stringify(r.results)]);
  return Response.json({ ...r, log: lines });
}
