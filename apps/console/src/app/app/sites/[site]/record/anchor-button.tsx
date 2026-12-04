"use client";
import { useState } from "react";
import { Button } from "@/components/ui";

export function AnchorButton({ slug, csrf }: { slug: string; csrf: string }) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    setMsg("Sending a RegisterData transaction to Concordium testnet…");
    const res = await fetch(`/api/v1/sites/${slug}/anchor`, { method: "POST", headers: { "x-csrf": csrf } });
    const j = (await res.json().catch(() => ({}))) as { error?: string; skipped?: boolean; success?: boolean };
    setBusy(false);
    if (!res.ok) return setMsg(`Anchoring didn't work: ${j.error ?? res.status}`);
    if (j.skipped) return setMsg("Already anchored at the current head.");
    setMsg(j.success ? "Anchored. Reload to see the transaction." : "The transaction was rejected; see the list below.");
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button onClick={go} disabled={busy}>Anchor now</Button>
      <p role="status" aria-live="polite" className="text-sm text-muted">{msg}</p>
    </div>
  );
}
