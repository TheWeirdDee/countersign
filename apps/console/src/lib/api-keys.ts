import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { q, q1 } from "@countersign/db";
import { uuidv7 } from "@countersign/core";

/** Site API keys look like `cs_<prefix>_<secret>`; only sha256(secret) is stored. */
export async function createApiKey(siteId: string, name: string) {
  const prefix = randomBytes(6).toString("hex");
  const secret = randomBytes(24).toString("base64url");
  await q("insert into site_api_keys (id, site_id, prefix, key_hash, name) values ($1,$2,$3,$4,$5)", [uuidv7(), siteId, prefix, createHash("sha256").update(secret).digest("hex"), name]);
  return `cs_${prefix}_${secret}`;
}

export async function siteForApiKey(header: string | null): Promise<{ siteId: string; slug: string; hostname: string } | null> {
  const m = /^Bearer cs_([0-9a-f]{12})_([A-Za-z0-9_-]{32})$/.exec(header ?? "");
  if (!m) return null;
  const row = await q1<{ id: string; key_hash: string; site_id: string; slug: string; hostname: string }>(
    "select k.id, k.key_hash, k.site_id, s.slug, s.hostname from site_api_keys k join sites s on s.id = k.site_id where k.prefix = $1 and k.revoked_at is null",
    [m[1]],
  );
  if (!row) return null;
  const a = Buffer.from(row.key_hash, "hex");
  const b = createHash("sha256").update(m[2]!).digest();
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  void q("update site_api_keys set last_used_at = now() where id = $1 and (last_used_at is null or last_used_at < now() - interval '1 minute')", [row.id]).catch(() => {});
  return { siteId: row.site_id, slug: row.slug, hostname: row.hostname };
}
