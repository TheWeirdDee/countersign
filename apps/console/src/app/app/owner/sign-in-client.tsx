"use client";
import { useState } from "react";
import { Button } from "@/components/ui";
import { connectAccount, explainWalletError, getWallet } from "./wallet";
import type { PublicNetwork } from "@countersign/core";

export function OwnerSignIn({ net }: { net: PublicNetwork }) {
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    setErr("");
    try {
      setMsg("Connecting to your Browser Wallet…");
      const account = await connectAccount(net);
      const c = await fetch("/api/owner/challenge", { method: "POST" });
      const { message } = (await c.json()) as { message: string };
      setMsg("Approve the sign-in message in your wallet. It isn't a transaction and costs nothing.");
      const signature = await (await getWallet()).signMessage(account, message);
      setMsg("Checking the signature against Concordium…");
      const r = await fetch("/api/owner/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account, signature }) });
      const j = (await r.json()) as { ok?: boolean; error?: string };
      if (!r.ok) throw new Error(j.error ?? `Sign-in failed (${r.status}).`);
      window.location.reload();
    } catch (e) {
      setErr(explainWalletError(e, net));
      setMsg("");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <Button onClick={go} disabled={busy}>
        Sign in with Concordium Browser Wallet
      </Button>
      <div role="status" aria-live="polite" className="mt-3 text-sm">
        {msg && <p className="text-muted">{msg}</p>}
        {err && <p className="text-bad">{err}</p>}
      </div>
    </div>
  );
}

export function OwnerSignOut() {
  return (
    <Button
      variant="secondary"
      onClick={async () => {
        await fetch("/api/owner/session", { method: "DELETE" });
        window.location.reload();
      }}
    >
      Sign out
    </Button>
  );
}
