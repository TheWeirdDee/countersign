import { newChallenge } from "@/lib/owner";

export const dynamic = "force-dynamic";

/** A one-time message for the owner's Browser Wallet to sign (valid 10 minutes, bound to this browser by cookie). */
export async function POST() {
  return Response.json({ message: await newChallenge() }, { headers: { "cache-control": "no-store" } });
}
