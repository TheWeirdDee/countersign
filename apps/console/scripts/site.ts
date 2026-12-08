/**
 * Provision sites and API keys for your own Countersign database. There is no self-serve sign-up yet; this is the
 * supported way for an operator to onboard a site.
 *
 *   pnpm site create <slug> --name "My API" --host api.example.com [--unsigned block|browse_only] [--pay-to <account>] [--member <console username>]
 *   pnpm site key <slug> [key name]      prints a new API key once (only its hash is stored)
 *   pnpm site revoke <key prefix>        revokes a key at once
 *   pnpm site list                       sites and their active keys
 */
import { createHash, randomBytes } from "node:crypto";
import { db, explainDbError, q, q1 } from "@countersign/db";
import { uuidv7 } from "@countersign/core";

const [cmd, ...rest] = process.argv.slice(2);
const flag = (name: string) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : undefined;
};
const SLUG = /^[a-z0-9][a-z0-9-]{1,40}$/;

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

try {
  if (cmd === "create") {
    const slug = rest[0] ?? "";
    if (!SLUG.test(slug)) fail("Usage: pnpm site create <slug> --name \"My API\" --host api.example.com  (slug: lowercase letters, digits, dashes)");
    const name = flag("name") ?? slug;
    const host = (flag("host") ?? "localhost").toLowerCase();
    const unsigned = flag("unsigned") ?? "block";
    if (!["block", "browse_only"].includes(unsigned)) fail("--unsigned must be block or browse_only");
    const payTo = flag("pay-to") ?? null;
    if (await q1("select 1 from sites where slug = $1", [slug])) fail(`A site called ${slug} already exists.`);
    const member = flag("member");
    const user = member ? await q1<{ id: string }>("select id from users where username = $1", [member]) : null;
    if (member && !user) fail(`No console user ${member}. Create one with ADMIN_USERNAME and ADMIN_PASSWORD set, then pnpm seed.`);
    const id = uuidv7();
    await q(
      `insert into sites (id, slug, name, hostname, pay_to_account, unsigned_default, facilitator_url, ip_salt, is_demo, default_asset)
       values ($1,$2,$3,$4,$5,$6,$7,$8,false,'CCD')`,
      [id, slug, name, host, payTo, unsigned, process.env.FACILITATOR_URL ?? null, randomBytes(32)],
    );
    if (user) await q("insert into site_members (site_id, user_id, role) values ($1,$2,'owner')", [id, user.id]);
    console.log(`Created site ${slug} (${name}, ${host}). Unsigned requests: ${unsigned}. No rules yet: verified owners are allowed, everything else is refused.`);
    if (user) console.log(`${member} can manage it in the console at /app/sites/${slug}.`);
    console.log(`Next: use localCountersign("${slug}") in your app (in examples/protect-hono: COUNTERSIGN_SITE=${slug} pnpm start), or create a key for remote mode with: pnpm site key ${slug}`);
  } else if (cmd === "key") {
    const slug = rest[0] ?? "";
    const site = await q1<{ id: string }>("select id from sites where slug = $1", [slug]);
    if (!site) fail(`No site called ${slug}. Create it first: pnpm site create ${slug || "<slug>"} --name ... --host ...`);
    const prefix = randomBytes(6).toString("hex");
    const secret = randomBytes(24).toString("base64url");
    await q("insert into site_api_keys (id, site_id, prefix, key_hash, name) values ($1,$2,$3,$4,$5)", [uuidv7(), site.id, prefix, createHash("sha256").update(secret).digest("hex"), rest[1] ?? "api key"]);
    console.error(`New API key for ${slug} (shown once; store it in your secret manager). Revoke with: pnpm site revoke ${prefix}`);
    process.stdout.write(`cs_${prefix}_${secret}\n`);
  } else if (cmd === "revoke") {
    const prefix = rest[0] ?? "";
    const r = await q<{ id: string }>("update site_api_keys set revoked_at = now() where prefix = $1 and revoked_at is null returning id", [prefix]);
    console.log(r.length ? `Revoked key ${prefix}.` : `No active key with prefix ${prefix}.`);
  } else if (cmd === "list") {
    const rows = await q<{ slug: string; name: string; hostname: string; keys: string | null }>(
      `select s.slug, s.name, s.hostname, string_agg(k.prefix || ' (' || coalesce(k.name, '') || ')', ', ') as keys
         from sites s left join site_api_keys k on k.site_id = s.id and k.revoked_at is null
        group by s.slug, s.name, s.hostname order by s.slug`,
    );
    for (const r of rows) console.log(`${r.slug.padEnd(20)} ${r.hostname.padEnd(36)} keys: ${r.keys ?? "none"}`);
  } else {
    fail("Usage: pnpm site create|key|revoke|list  (see apps/console/scripts/site.ts)");
  }
} catch (e) {
  const plain = explainDbError(e);
  if (!plain) throw e;
  console.error(plain);
  process.exitCode = 1;
} finally {
  await db().end();
}
