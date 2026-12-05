import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { explorerAccount } from "@countersign/core/explorer";
import { siteAccess } from "@/lib/auth";
import { getSite } from "@/lib/data";
import { Card, Mono, PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Settings" };

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-line-2 py-3 last:border-b-0 sm:grid-cols-[16rem_1fr]">
      <dt className="text-sm text-muted">{k}</dt>
      <dd className="text-sm break-anywhere">{children}</dd>
    </div>
  );
}

export default async function SettingsPage({ params }: { params: Promise<{ site: string }> }) {
  const { site } = await params;
  const a = await siteAccess(site);
  if (!a) notFound();
  const s = (await getSite(site))!;
  return (
    <>
      <PageTitle title="Settings" sub="How Countersign checks requests on this site." />
      <Card className="px-4">
        <dl>
          <Row k="Hostname"><Mono>{s.hostname}</Mono></Row>
          <Row k="Unsigned traffic">{s.unsigned_default === "block" ? "Blocked" : "May browse (GET and HEAD only)"}</Row>
          <Row k="Longest signature validity"><span className="tabular">{s.max_validity_s} s</span></Row>
          <Row k="Clock skew allowed"><span className="tabular">{s.skew_s} s</span></Row>
          <Row k="Registry cache"><span className="tabular">{s.cache_ttl_s} s</span></Row>
          <Row k="If Concordium is unreachable">{s.registry_failure_mode === "allow_cached" ? "Allow agents checked in the last 10 minutes, from cache" : "Refuse (fail closed)"}</Row>
          <Row k="Payments go to">{s.pay_to_account ? <a className="text-accent underline" href={explorerAccount(s.pay_to_account)} target="_blank" rel="noreferrer"><Mono>{s.pay_to_account}</Mono></a> : "Not set"} · default asset {s.default_asset}</Row>
          <Row k="Facilitator">{s.facilitator_url ? <Mono>{s.facilitator_url}</Mono> : "Not set"}</Row>
          <Row k="Decision retention"><span className="tabular">{s.retention_days} days</span></Row>
          <Row k="Network">Concordium testnet</Row>
        </dl>
      </Card>
      {!a.canEdit && (
        <p className="mt-4 text-sm text-muted">
          Settings are read-only here. Sites and their API keys are created by the operator of a Countersign deployment with <Mono>pnpm site create</Mono> and{" "}
          <Mono>pnpm site key</Mono> (revoke with <Mono>pnpm site revoke</Mono>); see{" "}
          <a className="text-accent underline" href="/docs#protect">Protect an API</a> and the{" "}
          <a className="text-accent underline" href="https://github.com/TheWeirdDee/countersign/blob/main/docs/quickstart-site.md">site quickstart</a>.
        </p>
      )}
    </>
  );
}
