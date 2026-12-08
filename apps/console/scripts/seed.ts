/**
 * Idempotent setup of the demo sites (the store, its isolated block-scenario copy, Ada's quote service) and their rules (no decisions, payments or other activity are
 * created here: those come only from real requests).
 *
 *   DATABASE_URL=… STORE_PAY_TO=<store account> ADA_PAY_TO=<Ada's agent wallet> \
 *   ADMIN_USERNAME=… ADMIN_PASSWORD=… pnpm --filter @countersign/console seed
 */
import { randomBytes } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { db, q, q1 } from "@countersign/db";
import { uuidv7, type RuleAction, type RuleMatch } from "@countersign/core";

const FACILITATOR = process.env.FACILITATOR_URL ?? "https://pay-countersign.vercel.app";

interface SiteSeed {
  slug: string;
  name: string;
  hostname: string;
  payTo: string | null;
  isDemo: boolean;
  unsignedDefault: "browse_only" | "block";
  rules: Array<{ name: string; match: RuleMatch; action: RuleAction }>;
}

const SITES: SiteSeed[] = [
  {
    slug: "northwind",
    name: "Northwind Supply (demo store)",
    hostname: process.env.STORE_HOST ?? "northwind-countersign.vercel.app",
    payTo: process.env.STORE_PAY_TO ?? null,
    isDemo: true,
    unsignedDefault: "browse_only",
    rules: [
      { name: "Live stock is paid", match: { methods: ["GET"], paths: ["/api/stock"], outcomes: ["verified"] }, action: { type: "charge", amount: "0.01", asset: "CCD", requireAgentWallet: true } },
      { name: "Adults only", match: { paths: ["/restricted"], outcomes: ["verified"] }, action: { type: "require_attribute", attribute: "ageOver18" } },
      { name: "Catalogue: 5 a minute per owner", match: { methods: ["GET"], paths: ["/api/catalog"], outcomes: ["verified"] }, action: { type: "rate_limit", perMinute: 5 } },
      { name: "Verified agents may order", match: { methods: ["POST"], paths: ["/api/checkout"], outcomes: ["verified"] }, action: { type: "allow" } },
      { name: "API needs a verified agent", match: { paths: ["/api/**", "/restricted"], outcomes: ["unverified"] }, action: { type: "block" } },
    ],
  },
  {
    // Used only by Try it's "Block the owner" scenario (store path /ban-demo/api/catalog), so its block and rate-limit
    // usage stay apart from the main store.
    slug: "northwind-ban",
    name: "Northwind block scenario (isolated)",
    hostname: process.env.STORE_HOST ?? "northwind-countersign.vercel.app",
    payTo: null,
    isDemo: true,
    unsignedDefault: "block",
    rules: [
      { name: "Catalogue: 5 a minute per owner", match: { methods: ["GET"], paths: ["/ban-demo/api/catalog"], outcomes: ["verified"] }, action: { type: "rate_limit", perMinute: 5 } },
      { name: "API needs a verified agent", match: { paths: ["/ban-demo/**"], outcomes: ["unverified"] }, action: { type: "block" } },
    ],
  },
  {
    slug: "ada-quotes",
    name: "Ada's quote service",
    hostname: process.env.ADA_HOST ?? "ada-countersign.vercel.app",
    payTo: process.env.ADA_PAY_TO ?? null,
    isDemo: true,
    unsignedDefault: "block",
    rules: [{ name: "Quotes are paid", match: { methods: ["GET"], paths: ["/quote"], outcomes: ["verified"] }, action: { type: "charge", amount: "0.02", asset: "CCD", requireAgentWallet: true } }],
  },
];

for (const s of SITES) {
  const existing = await q1<{ id: string }>("select id from sites where slug = $1", [s.slug]);
  const id = existing?.id ?? uuidv7();
  if (!existing) {
    await q(
      `insert into sites (id, slug, name, hostname, pay_to_account, unsigned_default, facilitator_url, ip_salt, is_demo, default_asset)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'CCD')`,
      [id, s.slug, s.name, s.hostname, s.payTo, s.unsignedDefault, FACILITATOR, randomBytes(32), s.isDemo],
    );
    console.log(`created site ${s.slug}`);
  } else {
    await q("update sites set name = $2, hostname = $3, pay_to_account = coalesce($4, pay_to_account), facilitator_url = $5, is_demo = $6, unsigned_default = $7 where id = $1", [
      id, s.name, s.hostname, s.payTo, FACILITATOR, s.isDemo, s.unsignedDefault,
    ]);
    console.log(`updated site ${s.slug}`);
  }
  const have = await q<{ name: string }>("select name from rules where site_id = $1", [id]);
  if (have.length === 0) {
    let pos = 0;
    for (const r of s.rules) await q("insert into rules (id, site_id, position, name, match, action) values ($1,$2,$3,$4,$5,$6)", [uuidv7(), id, pos++, r.name, JSON.stringify(r.match), JSON.stringify(r.action)]);
    console.log(`  ${s.rules.length} rules`);
  } else console.log(`  rules kept (${have.length})`);
}

const user = process.env.ADMIN_USERNAME;
const pw = process.env.ADMIN_PASSWORD;
if (user && pw) {
  if (pw.length < 12) throw new Error("ADMIN_PASSWORD must be at least 12 characters");
  let u = await q1<{ id: string }>("select id from users where username = $1", [user]);
  if (!u) {
    u = { id: uuidv7() };
    await q("insert into users (id, username, password_hash) values ($1,$2,$3)", [u.id, user, await hash(pw, { memoryCost: 19456, timeCost: 2, parallelism: 1 })]);
    console.log(`created user ${user}`);
  }
  for (const s of SITES) await q("insert into site_members (site_id, user_id, role) select id, $2, 'owner' from sites where slug = $1 on conflict do nothing", [s.slug, u.id]);
}
await db().end();
