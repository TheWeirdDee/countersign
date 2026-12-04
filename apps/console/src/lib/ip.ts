import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";

/** Salted hash of the caller's IP; raw IPs are never stored. */
export async function callerIpHash(): Promise<string | null> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip");
  if (!ip) return null;
  return createHmac("sha256", process.env.IP_HASH_SALT ?? "countersign-dev").update(ip).digest("hex").slice(0, 32);
}
