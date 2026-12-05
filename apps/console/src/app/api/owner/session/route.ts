import { signIn, signOut } from "@/lib/owner";

export const dynamic = "force-dynamic";

/** Body: { account, signature } where signature is the Browser Wallet's signMessage result over the challenge. */
export async function POST(req: Request) {
  let j: { account?: string; signature?: unknown };
  try {
    j = await req.json();
  } catch {
    return Response.json({ error: "Body must be JSON." }, { status: 400 });
  }
  const r = await signIn(String(j.account ?? ""), j.signature);
  return r.ok ? Response.json({ ok: true }) : Response.json({ error: r.error }, { status: 401 });
}

export async function DELETE() {
  await signOut();
  return Response.json({ ok: true });
}
