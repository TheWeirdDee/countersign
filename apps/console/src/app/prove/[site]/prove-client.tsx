"use client";
import { useState } from "react";
import { Button, Chip } from "@/components/ui";
import { connectAccount, ensureConnected, explainWalletError } from "@/app/app/owner/wallet";
import type { PublicNetwork } from "@countersign/core";

type State = { kind: "idle" } | { kind: "busy"; msg: string } | { kind: "ok"; expiresAt: string; account: string } | { kind: "error"; msg: string };

export function ProveClient({ site, owner, attribute, net }: { site: string; owner: string; attribute: string; net: PublicNetwork }) {
  const [s, setS] = useState<State>({ kind: "idle" });
  async function prove() {
    try {
      setS({ kind: "busy", msg: "Looking for the Concordium Browser Wallet…" });
      const { detectConcordiumProvider } = await import("@concordium/browser-wallet-api-helpers");
      const wallet = await detectConcordiumProvider(3000).catch(() => null);
      if (!wallet) return setS({ kind: "error", msg: "The Concordium Browser Wallet isn't installed or enabled in this browser." });
      setS({ kind: "busy", msg: owner ? "Connecting to the wallet. Approve the connection if it asks, and include the owner account." : "Connecting to the wallet. Approve the connection if it asks." });
      let account = owner;
      if (owner) await ensureConnected(net, owner);
      else account = await connectAccount(net);
      setS({ kind: "busy", msg: `Proving for ${account.slice(0, 4)}…${account.slice(-4)}, the account selected in your wallet. To use another, switch account in the wallet and press the button again.` });
      setS({ kind: "busy", msg: "Preparing the request…" });
      const c = await fetch("/api/v1/proofs/challenge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ site, owner: account, attribute }) });
      const ch = (await c.json()) as { id?: string; challenge?: string; statements?: unknown; error?: string };
      if (!c.ok || !ch.id) return setS({ kind: "error", msg: ch.error ?? `Couldn't start (${c.status}).` });
      setS({ kind: "busy", msg: `In the wallet's request, pick the account ${account.slice(0, 4)}…${account.slice(-4)} at the top, then approve.` });
      const vp = await wallet.requestVerifiablePresentation(ch.challenge!, ch.statements as never);
      setS({ kind: "busy", msg: "Checking the proof against Concordium…" });
      const v = await fetch("/api/v1/proofs/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ challengeId: ch.id, presentation: vp.toString() }) });
      const r = (await v.json()) as { ok: boolean; expiresAt?: string; why?: string; error?: string };
      if (r.ok) setS({ kind: "ok", expiresAt: r.expiresAt!, account });
      else setS({ kind: "error", msg: r.why ?? r.error ?? "The proof wasn't accepted." });
    } catch (e) {
      setS({ kind: "error", msg: explainWalletError(e, net) });
    }
  }
  return (
    <div className="mt-6">
      <Button onClick={prove} disabled={s.kind === "busy"}>Prove with Concordium Browser Wallet</Button>
      <div role="status" aria-live="polite" className="mt-4 text-sm">
        {s.kind === "busy" && <p className="text-muted">{s.msg}</p>}
        {s.kind === "error" && <p className="text-bad">{s.msg}</p>}
        {s.kind === "ok" && (
          <p>
            <Chip tone="ok">Proof accepted</Chip> Recorded for <span className="font-mono">{s.account.slice(0, 4)}…{s.account.slice(-4)}</span>. The agents this account owns can use this site&rsquo;s restricted pages until {new Date(s.expiresAt).toUTCString()}. Only the yes-or-no answer was shared; your date of birth wasn&rsquo;t.
          </p>
        )}
      </div>
    </div>
  );
}
