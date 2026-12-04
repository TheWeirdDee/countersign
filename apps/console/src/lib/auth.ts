import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { hash, verify } from "@node-rs/argon2";
import { q, q1 } from "@countersign/db";
import { uuidv7 } from "@countersign/core";

const COOKIE = "cs_session";
const IDLE_DAYS = 14;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export interface SessionUser {
  id: string;
  username: string;
  csrf: string;
}

export async function hashPassword(pw: string) {
  return hash(pw, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
}

export async function currentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const r = await q1<SessionUser & { last_seen_at: Date }>(
    `select u.id, u.username, s.csrf, s.last_seen_at from sessions s join users u on u.id = s.user_id
     where s.id = $1 and s.last_seen_at > now() - make_interval(days => $2)`,
    [sha(token), IDLE_DAYS],
  ).catch(() => undefined);
  if (!r) return null;
  if (Date.now() - new Date(r.last_seen_at).getTime() > 3600_000) await q("update sessions set last_seen_at = now() where id = $1", [sha(token)]).catch(() => {});
  return { id: r.id, username: r.username, csrf: r.csrf };
}

/** Login with a per-username and per-IP attempt limit (10 per 15 minutes). */
export async function login(username: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const keys = [`u:${username.toLowerCase()}`, `ip:${sha(ip).slice(0, 24)}`];
  const tries = await q1<{ n: string }>("select count(*)::text as n from login_attempts where key = any($1) and at > now() - interval '15 minutes'", [keys]);
  if (Number(tries?.n ?? 0) >= 10) return { ok: false, error: "Too many attempts. Wait 15 minutes and try again." };
  const u = await q1<{ id: string; password_hash: string }>("select id, password_hash from users where username = $1", [username]);
  const ok = u ? await verify(u.password_hash, password).catch(() => false) : (await hashPassword(password), false);
  if (!ok || !u) {
    for (const k of keys) await q("insert into login_attempts (key) values ($1)", [k]);
    return { ok: false, error: "That username and password don't match." };
  }
  const token = randomBytes(32).toString("base64url");
  await q("insert into sessions (id, user_id, csrf) values ($1, $2, $3)", [sha(token), u.id, randomBytes(18).toString("base64url")]);
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: IDLE_DAYS * 86400 });
  return { ok: true };
}

export async function logout() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await q("delete from sessions where id = $1", [sha(token)]);
  jar.delete(COOKIE);
}

export function csrfOk(user: SessionUser, given: string | null | undefined) {
  if (!given) return false;
  const a = Buffer.from(user.csrf);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type Access = { site: { id: string; slug: string; name: string; is_demo: boolean }; user: SessionUser | null; canEdit: boolean };

/**
 * Demo sites are readable by anyone (the judge path). Editing needs a member with the owner role;
 * on demo sites, the shared demo controls (ban, rules) are limited to the Try it runner.
 */
export async function siteAccess(slug: string): Promise<Access | null> {
  const site = await q1<{ id: string; slug: string; name: string; is_demo: boolean }>("select id, slug, name, is_demo from sites where slug = $1", [slug]);
  if (!site) return null;
  const user = await currentUser();
  const member = user ? await q1<{ role: string }>("select role from site_members where site_id = $1 and user_id = $2", [site.id, user.id]) : undefined;
  if (!site.is_demo && !member) return null;
  return { site, user, canEdit: member?.role === "owner" };
}

export async function createUser(username: string, password: string) {
  const id = uuidv7();
  await q("insert into users (id, username, password_hash) values ($1, $2, $3)", [id, username, await hashPassword(password)]);
  return id;
}
