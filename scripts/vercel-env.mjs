#!/usr/bin/env node
/**
 * Push runtime settings to the four Vercel projects from local, gitignored files:
 *   .countersign/vercel-token, .countersign/agents/*.jwk, .countersign/wallets/*.json,
 *   .countersign/generated.json (created here on first run), .env.local (LLM_*).
 * Secrets are written as "sensitive" (encrypted, not readable back). Nothing is printed except names.
 *
 *   node scripts/vercel-env.mjs [--dry-run]
 * VERCEL_API defaults to https://vercel.com/api (works where api.vercel.com is blocked).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const API = process.env.VERCEL_API ?? "https://vercel.com/api";
const TEAM = "team_DynDikINcNKt5d7S18IGTyz9";
const P = {
  agents: "prj_7eP1Sbrf9RZQer0yy7i9IeC10EHQ",
  console: "prj_yA72aNYitvwqgmgLvaDFrEehQr19",
  store: "prj_zVj2S2iRbxLcN8ZFWUFln11zxBjl",
  pay: "prj_3nxeuriGuHNqd0wgLi8zSEfQPmQx",
};
const dry = process.argv.includes("--dry-run");
const token = readFileSync(".countersign/vercel-token", "utf8").trim();

const dotenv = Object.fromEntries(
  (existsSync(".env.local") ? readFileSync(".env.local", "utf8") : "")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const genPath = ".countersign/generated.json";
const gen = existsSync(genPath) ? JSON.parse(readFileSync(genPath, "utf8")) : {};
for (const k of ["CRON_SECRET", "IP_HASH_SALT", "FACILITATOR_API_KEY", "ADMIN_PASSWORD"]) gen[k] ??= randomBytes(24).toString("base64url");
writeFileSync(genPath, JSON.stringify(gen, null, 2) + "\n", { mode: 0o600 });

const jwk = (n) => readFileSync(`.countersign/agents/${n}.jwk`, "utf8").trim();
const wallet = (r) => JSON.parse(readFileSync(`.countersign/wallets/${r}.json`, "utf8"));
const ownerA = wallet("owner-a"), ownerB = wallet("owner-b"), sponsor = wallet("sponsor"), store = wallet("store");

const URLS = {
  CONSOLE_URL: "https://countersign-live.vercel.app",
  STORE_URL: "https://northwind-countersign.vercel.app",
  FACILITATOR_URL: "https://pay-countersign.vercel.app",
};
const llm = { LLM_BASE_URL: [dotenv.LLM_BASE_URL, false], LLM_MODEL: [dotenv.LLM_MODEL, false], LLM_API_KEY: [dotenv.LLM_API_KEY, true] };
// DATABASE_URL comes from the Neon integration connection on each project.
const db = {};
const plain = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [v, false]]));
const jwks = Object.fromEntries(["ada", "bram", "cleo", "evil"].map((n) => [`${n.toUpperCase()}_AGENT_JWK`, [jwk(n), true]]));

/** name → [value, sensitive] */
const SPEC = {
  agents: { ...jwks, ...llm, ...db, ...plain(URLS), FACILITATOR_API_KEY: [gen.FACILITATOR_API_KEY, true] },
  console: {
    ...jwks, ...llm, ...db, ...plain(URLS),
    ADA_WALLET_ACCOUNT: [ownerA.address, false], ADA_WALLET_KEY: [ownerA.signKeyHex, true],
    CLEO_WALLET_ACCOUNT: [ownerB.address, false], CLEO_WALLET_KEY: [ownerB.signKeyHex, true],
    ANCHOR_ACCOUNT: [store.address, false], ANCHOR_KEY: [store.signKeyHex, true],
    CRON_SECRET: [gen.CRON_SECRET, true], IP_HASH_SALT: [gen.IP_HASH_SALT, true], FACILITATOR_API_KEY: [gen.FACILITATOR_API_KEY, true],
  },
  store: { ...db, ...plain(URLS), FACILITATOR_API_KEY: [gen.FACILITATOR_API_KEY, true] },
  pay: {
    ...db,
    FACILITATOR_SPONSOR_ACCOUNT: [sponsor.address, false], FACILITATOR_SPONSOR_KEY: [sponsor.signKeyHex, true],
    FACILITATOR_API_KEY: [gen.FACILITATOR_API_KEY, true],
  },
};

let failed = 0;
for (const [proj, vars] of Object.entries(SPEC)) {
  for (const [key, [value, sensitive]] of Object.entries(vars)) {
    if (!value) { console.log(`${proj} ${key}: skipped (no value)`); continue; }
    if (dry) { console.log(`${proj} ${key}${sensitive ? " (sensitive)" : ""}`); continue; }
    const r = await fetch(`${API}/v10/projects/${P[proj]}/env?upsert=true&teamId=${TEAM}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ key, value, type: sensitive ? "sensitive" : "plain", target: ["production", "preview"] }),
    });
    if (r.ok) console.log(`${proj} ${key}: ok`);
    else { failed++; console.log(`${proj} ${key}: HTTP ${r.status} ${(await r.text()).replaceAll(value, "***").slice(0, 200)}`); }
  }
}
process.exit(failed ? 1 : 0);
