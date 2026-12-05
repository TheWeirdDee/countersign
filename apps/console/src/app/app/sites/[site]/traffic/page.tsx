import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { siteAccess } from "@/lib/auth";
import { listDecisions } from "@/lib/data";
import { Button, PageTitle } from "@/components/ui";
import { TrafficClient } from "./traffic-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Traffic" };

const OUTCOMES = [["", "Any outcome"], ["verified", "Verified owner"], ["invalid", "Failed check"], ["unverified", "Unsigned"]];
const ACTIONS = [["", "Any action"], ["allow", "Allowed"], ["charge", "Charged"], ["rate_limit", "Rate-limited"], ["block", "Blocked"], ["require_attribute", "Needs owner proof"]];
const SINCE = [["", "Any time"], ["15", "Last 15 minutes"], ["60", "Last hour"], ["1440", "Last 24 hours"]];

function Select({ name, label, options, value }: { name: string; label: string; options: string[][]; value?: string }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-muted">{label}</span>
      <select name={name} defaultValue={value ?? ""} className="min-h-11 rounded-md border border-line bg-surface px-2">
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

export default async function TrafficPage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { site } = await params;
  const sp = await searchParams;
  const a = await siteAccess(site);
  if (!a) notFound();
  const f = {
    outcome: sp.outcome || undefined,
    action: sp.action || undefined,
    owner: sp.owner?.trim() || undefined,
    path: sp.path?.trim() || undefined,
    sinceMinutes: sp.since && /^\d+$/.test(sp.since) ? Number(sp.since) : undefined,
  };
  const rows = await listDecisions(a.site.id, { ...f, limit: 100 });
  const query = new URLSearchParams(Object.entries({ outcome: f.outcome, action: f.action, owner: f.owner, path: f.path, since: sp.since }).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <>
      <PageTitle
        title="Traffic"
        sub={
          <>
            Every request Countersign checked on this site, newest first. Use <em>View decision</em> for what happened, why, and the full trace.{" "}
            {a.site.is_demo && (
              <>
                Want fresh rows? <a className="text-accent underline" href="/try">Run a scenario</a> and they appear here within seconds.
              </>
            )}
          </>
        }
      />
      <form className="mb-4 flex flex-wrap items-end gap-3" method="get">
        <Select name="outcome" label="Outcome" options={OUTCOMES} value={sp.outcome} />
        <Select name="action" label="Action" options={ACTIONS} value={sp.action} />
        <Select name="since" label="Time" options={SINCE} value={sp.since} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">Owner account</span>
          <input name="owner" defaultValue={sp.owner} className="min-h-11 w-56 rounded-md border border-line bg-surface px-2 font-mono text-xs" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">Path starts with</span>
          <input name="path" defaultValue={sp.path} className="min-h-11 w-40 rounded-md border border-line bg-surface px-2 font-mono text-xs" />
        </label>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
      </form>
      <TrafficClient slug={a.site.slug} initial={rows} query={query} />
    </>
  );
}
