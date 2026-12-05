"use client";
import { useState } from "react";
import { Button } from "@/components/ui";
import { connectAccount, getWallet } from "./wallet";

/** Turn wallet and server errors into a next step. */
function explain(e: unknown): string {
  const m = ((e as Error)?.message ?? String(e ?? "")).trim();
  if (/isn't installed|not installed|detect/i.test(m)) return "No Concordium Browser Wallet found. Install it (link above), reload this page, and try again.";
  if (/reject|denied|cancel|closed/i.test(m) || !m) return "The wallet request was declined. Press the button again and approve it in the wallet.";
  if (/doesn't match this account/i.test(m)) return "The signature didn't match the account. Check that the wallet is on Testnet and that you approved with the account you selected.";
  if (/not found|NOT_FOUND|account info|getAccountInfo/i.test(m)) return "That account wasn't found on Concordium testnet. Switch the wallet to Testnet, pick a testnet account, and try again.";
  if (/expired/i.test(m)) return "The sign-in request expired. Press the button again.";
  return m;
}

export function OwnerSignIn() {
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    setErr("");
    try {
      setMsg("Connecting to your Browser Wallet…");
      const account = await connectAccount();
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
      setErr(explain(e));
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
