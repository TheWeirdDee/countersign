import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { actionLabel, type RuleMatch } from "@countersign/core";
import { siteAccess } from "@/lib/auth";
import { getSite, listRules } from "@/lib/data";
import { ruleCommand } from "@/lib/actions";
import { Card, Chip, Empty, Mono, PageTitle } from "@/components/ui";
import { RuleForm } from "./rule-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Rules" };

function matchText(m: RuleMatch) {
  const parts: string[] = [];
  parts.push(m.methods?.length ? m.methods.join(", ") : "Any method");
  parts.push(m.paths?.length ? m.paths.join(", ") : "any path");
  if (m.outcomes?.length) parts.push(m.outcomes.map((o) => ({ verified: "verified owner", invalid: "failed check", unverified: "unsigned" })[o] ?? o).join(" or "));
  if (m.owners?.length) parts.push(`owners ${m.owners.length}`);
  return parts.join(" · ");
}

const btn = "min-h-11 rounded px-2 text-sm text-accent hover:bg-accent-soft disabled:opacity-40";

export default async function RulesPage({ params }: { params: Promise<{ site: string }> }) {
  const { site } = await params;
  const a = await siteAccess(site);
  if (!a) notFound();
  const [rules, s] = await Promise.all([listRules(a.site.id), getSite(site)]);
  const cmd = ruleCommand.bind(null, site);

  return (
    <>
      <PageTitle title="Rules" sub="The first matching rule decides what happens. Blocked owners are refused before any rule runs." />
      {rules.length === 0 ? (
        <Empty>No rules yet. Verified agents are allowed; unsigned traffic follows the site default.</Empty>
      ) : (
        <Card>
          <ol>
            {rules.map((r, i) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 border-b border-line-2 px-4 py-3 last:border-b-0">
                <span className="w-5 text-sm text-muted tabular">{i + 1}</span>
                <div className="min-w-64 flex-1">
                  <p className="font-medium">
                    {r.name} {!r.enabled && <Chip tone="info">Off</Chip>}
                  </p>
                  <p className="text-sm text-muted">{matchText(r.match)}</p>
                </div>
                <Mono className="text-ink-2">{actionLabel(r.action)}</Mono>
                {a.canEdit && a.user && (
                  <form action={cmd} className="flex gap-1">
                    <input type="hidden" name="csrf" value={a.user.csrf} />
                    <input type="hidden" name="id" value={r.id} />
                    <button className={btn} name="cmd" value="up" disabled={i === 0} aria-label={`Move ${r.name} up`}>↑</button>
                    <button className={btn} name="cmd" value="down" disabled={i === rules.length - 1} aria-label={`Move ${r.name} down`}>↓</button>
                    <button className={btn} name="cmd" value="toggle">{r.enabled ? "Turn off" : "Turn on"}</button>
                    <button className={`${btn} text-bad`} name="cmd" value="delete">Delete</button>
                  </form>
                )}
              </li>
            ))}
            <li className="flex gap-3 px-4 py-3 text-sm text-muted">
              <span className="w-5" />
              Site default: verified owners allowed; unsigned traffic {s?.unsigned_default === "block" ? "blocked" : "may browse (GET and HEAD only)"}; everything else blocked.
            </li>
          </ol>
        </Card>
      )}
      <div className="mt-6">
        {a.canEdit && a.user ? (
          <RuleForm slug={site} csrf={a.user.csrf} />
        ) : (
          <p className="text-sm text-muted">
            {a.site.is_demo
              ? "This is the public demo, so its rules are read-only and nothing can be saved here. On your own deployment, site owners add a rule with a form on this page; each rule gets a dry run against the last 24 hours of traffic, showing how many past requests it would have changed, before it is saved. "
              : ""}
            <a className="text-accent underline" href={`/login?next=/app/sites/${site}/rules`}>
              Sign in
            </a>{" "}
            as a site owner to change rules.
          </p>
        )}
      </div>
    </>
  );
}
