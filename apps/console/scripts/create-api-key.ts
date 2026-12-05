/** Create a site API key for remote mode / the Worker. Prints it once; only its hash is stored.
 *   node --env-file=../../.env.local --import tsx scripts/create-api-key.ts <site-slug> [name] */
import { createHash, randomBytes } from "node:crypto";
import { db, q, q1 } from "@countersign/db";
import { uuidv7 } from "@countersign/core";

const [slug, name = "api key"] = process.argv.slice(2);
const site = await q1<{ id: string }>("select id from sites where slug = $1", [slug ?? ""]);
if (!site) throw new Error(`no site ${slug}`);
const prefix = randomBytes(6).toString("hex");
const secret = randomBytes(24).toString("base64url");
await q("insert into site_api_keys (id, site_id, prefix, key_hash, name) values ($1,$2,$3,$4,$5)", [uuidv7(), site.id, prefix, createHash("sha256").update(secret).digest("hex"), name]);
process.stdout.write(`cs_${prefix}_${secret}\n`);
await db().end();
