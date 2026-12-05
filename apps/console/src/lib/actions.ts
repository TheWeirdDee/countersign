"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dryRun, uuidv7, validateRule, type DryRunReport, type Outcome, type ReasonCode, type Rule, type RuleAction, type RuleMatch } from "@countersign/core";
import { q, q1, tx } from "@countersign/db";
import { csrfOk, login, logout, siteAccess } from "./auth";
import { listBans, listRules } from "./data";

async function editor(slug: string, form: FormData) {
  const a = await siteAccess(slug);
  if (!a?.user || !a.canEdit) throw new Error("You need to be signed in as an owner of this site.");
  if (!csrfOk(a.user, form.get("csrf") as string | null)) throw new Error("This form expired. Reload the page and try again.");
  return a;
}

export type FormState = { ok?: string; error?: string; fieldErrors?: Record<string, string>; report?: DryRunReport } | undefined;

const list = (v: FormDataEntryValue | null) =>
  String(v ?? "")
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

function ruleFromForm(form: FormData): Omit<Rule, "id"> {
  const match: RuleMatch = {};
  const methods = form.getAll("methods").map(String);
  if (methods.length) match.methods = methods;
  const paths = list(form.get("paths"));
  if (paths.length) match.paths = paths;
  const outcomes = form.getAll("outcomes").map(String) as Outcome[];
  if (outcomes.length) match.outcomes = outcomes;
  const owners = list(form.get("owners"));
  if (owners.length) match.owners = owners;
  const t = String(form.get("action") ?? "allow");
  let action: RuleAction;
  if (t === "charge") action = { type: "charge", amount: String(form.get("amount") ?? "").trim(), asset: String(form.get("asset") ?? "CCD"), requireAgentWallet: form.get("requireAgentWallet") === "on" };
  else if (t === "rate_limit") action = { type: "rate_limit", perMinute: Number(form.get("perMinute") ?? 0) };
  else if (t === "require_attribute") action = { type: "require_attribute", attribute: String(form.get("attribute") ?? "ageOver18") };
  else if (t === "block") action = { type: "block" };
  else action = { type: "allow" };
  return { name: String(form.get("name") ?? "").trim(), enabled: true, match, action };
}

async function recentRows(siteId: string) {
  return q<{ method: string; path: string; outcome: Outcome; reason: ReasonCode; owner?: string; agentToken?: string; actionType: RuleAction["type"] }>(
    `select method, path, outcome, reason, owner_account as "owner", agent_token as "agentToken", action as "actionType"
     from decisions where site_id = $1 and received_at > now() - interval '24 hours' limit 5000`,
    [siteId],
  );
}

/** Add a rule, or with intent=preview, dry-run it against the last 24 hours without saving. */
export async function saveRule(slug: string, _prev: FormState, form: FormData): Promise<FormState> {
  try {
    const a = await editor(slug, form);
    const draft = ruleFromForm(form);
    const site = await q1<{ pay_to_account: string | null; unsigned_default: "browse_only" | "block" }>("select pay_to_account, unsigned_default from sites where id = $1", [a.site.id]);
    const errs = validateRule(draft, { hasPayTo: !!site?.pay_to_account });
    if (errs.length) return { fieldErrors: Object.fromEntries(errs.map((e) => [e.field, e.message])) };
    const current = await listRules(a.site.id);
    const proposed = [...current, { ...draft, id: "draft" }];
    if (form.get("intent") === "preview") {
      const bans = new Map((await listBans(a.site.id)).map((b) => [b.owner_account, b.reason]));
      return { report: dryRun(await recentRows(a.site.id), proposed, { unsignedDefault: site!.unsigned_default, bannedOwners: bans }) };
    }
    await q(
      "insert into rules (id, site_id, position, name, match, action, enabled) values ($1, $2, coalesce((select max(position) + 1 from rules where site_id = $2), 0), $3, $4, $5, true)",
      [uuidv7(), a.site.id, draft.name, JSON.stringify(draft.match), JSON.stringify(draft.action)],
    );
    revalidatePath(`/app/sites/${slug}/rules`);
    return { ok: `Rule “${draft.name}” saved. It applies to the next request.` };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function ruleCommand(slug: string, form: FormData) {
  const a = await editor(slug, form);
  const id = String(form.get("id"));
  const cmd = String(form.get("cmd"));
  if (cmd === "toggle") await q("update rules set enabled = not enabled, updated_at = now() where id = $1 and site_id = $2", [id, a.site.id]);
  if (cmd === "delete") await q("delete from rules where id = $1 and site_id = $2", [id, a.site.id]);
  if (cmd === "up" || cmd === "down") {
    await tx(async (c) => {
      const rows = (await c.query("select id, position from rules where site_id = $1 order by position for update", [a.site.id])).rows as { id: string; position: number }[];
      const i = rows.findIndex((r) => r.id === id);
      const j = cmd === "up" ? i - 1 : i + 1;
      if (i < 0 || j < 0 || j >= rows.length) return;
      await c.query("update rules set position = $1 where id = $2", [rows[j]!.position, rows[i]!.id]);
      await c.query("update rules set position = $1 where id = $2", [rows[i]!.position, rows[j]!.id]);
    });
  }
  revalidatePath(`/app/sites/${slug}/rules`);
}

export async function banOwner(slug: string, _prev: FormState, form: FormData): Promise<FormState> {
  try {
    const a = await editor(slug, form);
    const owner = String(form.get("owner") ?? "").trim();
    const reason = String(form.get("reason") ?? "").trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{50}$/.test(owner)) return { fieldErrors: { owner: "Enter a Concordium account address (50 characters)" } };
    if (!reason) return { fieldErrors: { reason: "Give a reason; agents see it in the refusal" } };
    await q(
      "insert into bans (id, site_id, owner_account, reason, created_by) values ($1, $2, $3, $4, $5) on conflict (site_id, owner_account) where lifted_at is null do nothing",
      [uuidv7(), a.site.id, owner, reason, a.user!.username],
    );
    revalidatePath(`/app/sites/${slug}/bans`);
    return { ok: "Owner blocked. Every agent bound to this account is refused from the next request." };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function liftBan(slug: string, form: FormData) {
  const a = await editor(slug, form);
  await q("update bans set lifted_at = now(), lifted_by = $3 where id = $1 and site_id = $2 and lifted_at is null", [String(form.get("id")), a.site.id, a.user!.username]);
  revalidatePath(`/app/sites/${slug}/bans`);
}

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const r = await login(String(form.get("username") ?? ""), String(form.get("password") ?? ""));
  if (!r.ok) return { error: r.error };
  const next = String(form.get("next") ?? "/app");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/app");
}

export async function logoutAction() {
  await logout();
  redirect("/");
}
