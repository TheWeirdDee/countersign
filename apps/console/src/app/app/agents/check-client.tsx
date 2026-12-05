"use client";
import { useState } from "react";
import type { Check } from "@countersign/core";
import { Button, Card, Chip } from "@/components/ui";

const LABELS: Record<string, string> = {
  signature: "Signature",
  key_directory: "Key directory",
  key_bound: "Key bound to owner (CIS-8)",
  agent_registered: "Agent registered (CIS-8004)",
  owner_matches: "Owner matches",
  agent_card: "Agent Card hash",
  badge: "Badge",
};

interface Result { ok: boolean; reason: string; title?: string; detail?: string; checks: Check[]; error?: string }

export function AgentCheck() {
  const [url, setUrl] = useState("https://ada-countersign.vercel.app/.well-known/http-message-signatures-directory");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [err, setErr] = useState("");
  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setRes(null);
    try {
      const r = await fetch("/api/v1/agent-check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signatureAgent: url }) });
      const j = await r.json();
      if (!r.ok) setErr(j.error ?? `Error ${r.status}`);
      else setRes(j);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="p-4">
      <form onSubmit={go} className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          Your key directory URL (the Signature-Agent value)
          <input value={url} onChange={(e) => setUrl(e.target.value)} type="url" required className="min-h-11 rounded-md border border-line bg-surface px-2 font-mono text-xs" />
        </label>
        <Button type="submit" disabled={busy}>{busy ? "Checking with Concordium…" : "Check my agent"}</Button>
      </form>
      <div role="status" aria-live="polite" className="mt-4">
        {err && <p className="text-sm text-bad">{err}</p>}
        {res && (
          <>
            <p className="mb-2 text-sm">
              {res.ok ? <Chip tone="ok">Ready: sites using Countersign will recognise this agent</Chip> : <Chip tone="bad">{`Not ready: ${res.title ?? res.reason}`}</Chip>}
            </p>
            {!res.ok && res.detail && <p className="mb-2 text-sm text-ink-2">{res.detail}</p>}
            <ol className="text-sm">
              {res.checks.map((c, i) => (
                <li key={i} className="flex flex-wrap gap-2 border-b border-line-2 py-2 last:border-b-0">
                  <span className="min-w-52 font-medium">{LABELS[c.step] ?? c.step}</span>
                  <Chip tone={c.ok ? "ok" : "bad"}>{c.ok ? "Passed" : "Failed"}</Chip>
                  <span className="tabular text-muted">{c.ms} ms</span>
                  {c.detail && <span className="w-full break-anywhere text-ink-2">{c.detail}</span>}
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </Card>
  );
}
