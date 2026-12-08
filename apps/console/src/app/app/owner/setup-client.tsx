"use client";
import { useState } from "react";
import { Button, Card, Chip, cx } from "@/components/ui";
import { explainWalletError, explorerTx, sendUpdate, type WalletTx } from "./wallet";
import type { PublicNetwork } from "@countersign/core";

/**
 * Add an agent from the browser. The agent's key is created (or loaded) here and never leaves this page; the
 * owner's Browser Wallet signs and submits each on-chain step that the Agent Registry builds for this account.
 */

interface Jwk { kty: string; crv: string; x: string; d?: string; kid?: string }
interface Status {
  boundTo: string | null;
  agent: { tokenId: string; tokenAddress: string; agentUri: string | null; metadataHash: string | null; agentWallet: string | null; owner: string } | null;
  card: { served: boolean; sha256?: string; matches?: boolean } | null;
  badgeValid: boolean | null;
  badgeIssues: Array<{ message?: string }>;
}

const b64uToBytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const fromHex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));

async function api<T>(body: Record<string, unknown>): Promise<T> {
  const r = await fetch("/api/owner/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? `Request failed (${r.status})`);
  return j as T;
}

function download(name: string, text: string, type = "application/json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function SetupWizard({ owner, net }: { owner: string; net: PublicNetwork }) {
  const [jwk, setJwk] = useState<Jwk | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [base, setBase] = useState("");
  const [status, setStatus] = useState<Status | null>(null);
  const [card, setCard] = useState<{ tokenId: string; cardBytes: string; sha256: string } | null>(null);
  const [txs, setTxs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [at, setAt] = useState(0); // the step whose button was pressed; its message shows inside that step

  const pk = jwk ? toHex(b64uToBytes(jwk.x)) : "";
  const origin = base.replace(/\/+$/, "");
  const signatureAgent = origin ? `${origin}/.well-known/http-message-signatures-directory` : "";
  const cardUrl = origin ? `${origin}/.well-known/agent-card.json` : "";

  async function run(step: number, label: string, f: () => Promise<string | void>) {
    setAt(step);
    setBusy(label);
    setErr("");
    setOk("");
    try {
      const done = await f();
      if (done) setOk(done);
    } catch (e) {
      setErr(explainWalletError(e, net));
    } finally {
      setBusy("");
    }
  }
  /** One-line answer to "what's on Concordium for this key, and what do I do next?" */
  function summary(s: Status): string {
    if (s.boundTo && s.boundTo !== owner) return "This key is bound to another account. Create a new key.";
    if (!s.boundTo) return "Checked: this key isn't bound to any account yet. Next: step 3, Bind with my wallet.";
    if (!s.agent) return "Checked: the key is bound to you; no agent is registered for it yet. Next: step 4, Register.";
    if (!s.card?.matches) return `Checked: bound and registered as agent #${s.agent.tokenId}. The card isn't published and pinned yet (steps 5 and 6).`;
    return s.badgeValid ? "Checked: everything is in place and the badge is valid." : "Checked: bound, registered and pinned; the badge check reports an issue (see step 8).";
  }
  const refresh = (step: number) =>
    run(step, "Checking Concordium…", async () => {
      const s = await api<Status>({ step: "status", publicKeyHex: pk });
      setStatus(s);
      return summary(s);
    });

  async function generate() {
    const k = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
    const j = (await crypto.subtle.exportKey("jwk", k.privateKey)) as Jwk;
    const key: Jwk = { kty: "OKP", crv: "Ed25519", x: j.x, d: j.d };
    setJwk(key);
    download(`${(name || "agent").toLowerCase().replace(/[^a-z0-9-]+/g, "-")}.jwk`, JSON.stringify(key, null, 2));
    setStatus(null);
  }
  async function load(file: File) {
    const j = JSON.parse(await file.text()) as Jwk;
    if (j.kty !== "OKP" || j.crv !== "Ed25519" || !j.x || !j.d) throw new Error("That file isn't a private Ed25519 JWK.");
    setJwk({ kty: "OKP", crv: "Ed25519", x: j.x, d: j.d });
    setStatus(null);
  }
  async function wallet(step: string, tx: WalletTx) {
    setBusy("Approve the transaction in your wallet…");
    const hash = await sendUpdate(net, owner, tx);
    setTxs((t) => ({ ...t, [step]: hash }));
    setBusy(`Submitted. Waiting for the transaction to finalise on ${net.name} (about 10 seconds)…`);
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      const s = await api<Status>({ step: "status", publicKeyHex: pk });
      setStatus(s);
      if ((step === "bind" && s.boundTo) || (step === "register" && s.agent) || (step === "set_uri" && s.card?.matches)) return `Done and finalised. ${summary(s)}`;
    }
    return "Submitted, but not visible on Concordium yet. Check the transaction link, then press Run the check in a minute.";
  }

  const bind = () =>
    run(3, "Preparing the key binding…", async () => {
      const { bytesHex } = await api<{ bytesHex: string }>({ step: "canonical", publicKeyHex: pk });
      const key = await crypto.subtle.importKey("jwk", { kty: "OKP", crv: "Ed25519", x: jwk!.x, d: jwk!.d }, { name: "Ed25519" }, false, ["sign"]);
      const signatureHex = toHex(new Uint8Array(await crypto.subtle.sign("Ed25519", key, fromHex(bytesHex))));
      const { tx } = await api<{ tx: WalletTx }>({ step: "bind", publicKeyHex: pk, signatureHex });
      return wallet("bind", tx);
    });
  const register = () => run(4, "Preparing the registration…", async () => wallet("register", (await api<{ tx: WalletTx }>({ step: "register", publicKeyHex: pk })).tx));
  const buildCard = () =>
    run(5, "Building the Agent Card…", async () => {
      const c = await api<{ tokenId: string; cardBytes: string; sha256: string }>({ step: "card", publicKeyHex: pk, name, description, signatureAgent, cardUrl });
      setCard(c);
      return "Card built. Download it and publish it at your card URL, byte for byte.";
    });
  const pin = () => run(6, "Checking the published card…", async () => wallet("set_uri", (await api<{ tx: WalletTx }>({ step: "set_uri", publicKeyHex: pk, tokenId: card!.tokenId, cardUrl, sha256: card!.sha256 })).tx));

  const bound = status?.boundTo === owner;
  const boundElsewhere = !!status?.boundTo && status.boundTo !== owner;
  const registered = !!status?.agent && status.agent.owner === owner;
  const pinned = registered && status?.agent?.agentUri === cardUrl && !!status?.card?.matches;

  return (
    <div className="space-y-4">
      <Step n={1} title="The agent's key" done={!!jwk}>
        <p>Create a new Ed25519 key in this browser, or load one made with <code className="font-mono">pnpm countersign init</code>. The private key stays on your device; a new key downloads as a file. Keep it safe: it is what your agent signs with.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button onClick={() => run(1, "Creating the key…", async () => { await generate(); return "Key created and downloaded. Keep the file safe."; })} disabled={!!busy}>Create a new key</Button>
          <label className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-line bg-raised px-4 text-sm font-medium hover:bg-line-2">
            Load a key file
            <input type="file" accept=".jwk,.json,application/json" className="sr-only" onChange={(e) => e.target.files?.[0] && run(1, "Loading the key…", async () => { await load(e.target.files![0]!); return "Key loaded."; })} />
          </label>
        </div>
        {jwk && <p className="mt-3 font-mono text-xs text-muted break-anywhere">Public key {pk}</p>}
        {at === 1 && <Note busy={busy} err={err} ok={ok} />}
      </Step>

      <Step n={2} title="Name and home" done={!!(jwk && name && origin.startsWith("https://"))}>
        <p>Where your agent&rsquo;s key directory and card will be served. Use a host you control; you&rsquo;ll publish two files there.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Agent name" value={name} onChange={setName} placeholder="e.g. My shopping agent" required />
          <Field
            label="Agent host"
            value={base}
            onChange={setBase}
            placeholder="e.g. https://agent.yourdomain.com"
            required
            hint="A real website you control, starting with https://. Steps 5 and 6 publish two files there; a made-up address can't pass step 6."
            invalid={base && !/^https:\/\/[^/\s]+\.[^/\s]+/.test(base.trim()) ? "Must start with https:// and be a full host name, e.g. https://agent.yourdomain.com" : undefined}
          />
          <div className="sm:col-span-2">
            <Field label="What it does" value={description} onChange={setDescription} placeholder="Buys workshop supplies within a budget." />
          </div>
        </div>
        {origin && <p className="mt-2 font-mono text-xs text-muted break-anywhere">Key directory: {signatureAgent}<br />Agent Card: {cardUrl}</p>}
        {jwk && <Button className="mt-3" variant="secondary" onClick={() => refresh(2)} disabled={!!busy}>Check what&rsquo;s already on Concordium</Button>}
        {jwk && !status && <p className="mt-2 text-xs text-muted">Press this once before step 3: it looks up the key on Concordium and unlocks the next step.</p>}
        {at === 2 && <Note busy={busy} err={err} ok={ok} />}
      </Step>

      <Step n={3} title="Bind the key to your account (CIS-8)" done={bound}>
        <p>Your agent&rsquo;s key signs a statement naming your account; your wallet submits it. Sites can then trace the key to you.</p>
        {boundElsewhere && <p className="mt-2 text-bad">This key is bound to another account ({status!.boundTo}). Use a new key.</p>}
        <Button className="mt-3" onClick={bind} disabled={!jwk || !!busy || bound || boundElsewhere || !status}>Bind with my wallet</Button>
        {!bound && <Why>{!jwk ? "Create or load a key in step 1 first." : !status ? "Press “Check what’s already on Concordium” in step 2 first." : null}</Why>}
        <Tx net={net} hash={txs.bind} />
        {at === 3 && <Note busy={busy} err={err} ok={ok} />}
      </Step>

      <Step n={4} title="Register the agent (CIS-8004)" done={registered}>
        <p>Mints your agent&rsquo;s registry entry, pointing at the bound key.</p>
        <Button className="mt-3" onClick={register} disabled={!bound || registered || !!busy}>Register with my wallet</Button>
        {!registered && !bound && <Why>Bind the key in step 3 first.</Why>}
        <Tx net={net} hash={txs.register} />
        {registered && <p className="mt-2 font-mono text-xs text-muted">Token {status!.agent!.tokenAddress} (#{status!.agent!.tokenId})</p>}
        {at === 4 && <Note busy={busy} err={err} ok={ok} />}
      </Step>

      <Step n={5} title="Publish the key directory and Agent Card" done={pinned || !!(card && status?.card?.matches)}>
        <p>
          Serve the signed key directory at <code className="font-mono">/.well-known/http-message-signatures-directory</code> using{" "}
          <code className="font-mono">buildDirectoryResponse([key], host)</code> from <code className="font-mono">@countersign/agent</code> (it must be signed fresh, so it runs on your server). Then publish the Agent Card below, byte for byte.
        </p>
        <Button className="mt-3" onClick={buildCard} disabled={!registered || !name || !origin.startsWith("https://") || !!busy}>Build my Agent Card</Button>
        <Why>
          {!registered
            ? "Register the agent in step 4 first."
            : !name
              ? "Type an agent name in step 2."
              : !origin.startsWith("https://")
                ? "Type your agent's host in step 2, starting with https:// (for example https://my-agent.example.com). It must be a site you control: steps 5 and 6 publish two files there."
                : null}
        </Why>
        {card && (
          <div className="mt-3 space-y-2">
            <pre tabIndex={0} className="max-h-56 overflow-auto rounded-md border border-line bg-canvas p-3 font-mono text-[11px] text-ink-2">{card.cardBytes}</pre>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" onClick={() => download("agent-card.json", card.cardBytes)}>Download agent-card.json</Button>
              <span className="font-mono text-xs text-muted break-anywhere">SHA-256 {card.sha256}</span>
            </div>
          </div>
        )}
        {at === 5 && <Note busy={busy} err={err} ok={ok} />}
      </Step>

      <Step n={6} title="Pin the card on-chain" done={pinned}>
        <p>Once {cardUrl || "your card URL"} serves exactly these bytes, your wallet records the URL and its hash on Concordium.</p>
        <Button className="mt-3" onClick={pin} disabled={!card || pinned || !!busy}>Pin with my wallet</Button>
        {!pinned && !card && <Why>Build the Agent Card in step 5 and publish it at your card URL first.</Why>}
        <Tx net={net} hash={txs.set_uri} />
        {at === 6 && <Note busy={busy} err={err} ok={ok} />}
      </Step>

      <Step n={7} title="Payment wallet (for paid pages)" done={!!status?.agent?.agentWallet}>
        {status?.agent?.agentWallet && (
          <p className="mb-2 text-ok">
            Set: your agent pays from <span className="font-mono">{status.agent.agentWallet.slice(0, 4)}…{status.agent.agentWallet.slice(-4)}</span>
            {status.agent.agentWallet === owner ? " (your own account, set at registration)" : ""}. Nothing to do unless you want a different account.
          </p>
        )}
        <p>
          Choosing a different payment account needs that account&rsquo;s raw signature, which the Browser Wallet doesn&rsquo;t produce. Run it once from a clone of the repository with an exported key:{" "}
          <code className="font-mono break-anywhere">pnpm countersign setup --name {(name || "my-agent").toLowerCase().replace(/[^a-z0-9-]+/g, "-")} --owner ./owner-wallet.json --signature-agent {signatureAgent || "<url>"} --card-url {cardUrl || "<url>"} --card-out ./agent-card.ts</code>. It skips every step already done. Agents without a payment wallet are still verified; they just can&rsquo;t pay where a site requires it.
        </p>
        {at === 7 && <Note busy={busy} err={err} ok={ok} />}
      </Step>

      <Step n={8} title="Live check" done={status?.badgeValid === true}>
        <Button variant="secondary" onClick={() => refresh(8)} disabled={!jwk || !!busy}>Run the check</Button>
        {status && (
          <ul className="mt-3 flex flex-wrap gap-2">
            <li><Chip tone={bound ? "ok" : "warn"}>{bound ? "Key bound to you" : "Key not bound"}</Chip></li>
            <li><Chip tone={registered ? "ok" : "warn"}>{registered ? "Agent registered" : "Not registered"}</Chip></li>
            <li><Chip tone={status.card?.matches ? "ok" : "warn"}>{status.card?.matches ? "Card matches the chain" : "Card not matching yet"}</Chip></li>
            <li><Chip tone={status.badgeValid ? "ok" : "warn"}>{status.badgeValid ? "Badge valid" : "Badge not valid yet"}</Chip></li>
          </ul>
        )}
        {at === 8 && <Note busy={busy} err={err} ok={ok} />}
      </Step>

      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-end">
        {(busy || err || ok) && (
          <div className={cx("pointer-events-auto max-w-md rounded-lg border bg-raised px-4 py-3 text-sm shadow-lg", err ? "border-bad/50 text-bad" : busy ? "border-line text-ink" : "border-line text-ok")}>
            <p className="text-xs text-muted">Step {at}</p>
            <p className="mt-0.5">{busy || err || ok}</p>
            {!busy && (
              <button type="button" className="mt-1 text-xs text-muted underline" onClick={() => { setErr(""); setOk(""); }}>
                Dismiss
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Why({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return <p className="mt-2 text-xs text-warn">{children}</p>;
}

function Note({ busy, err, ok }: { busy: string; err: string; ok: string }) {
  if (!busy && !err && !ok) return null;
  return (
    <p className={cx("mt-3 rounded-md border px-3 py-2 text-sm", err ? "border-bad/40 text-bad" : ok && !busy ? "border-line text-ok" : "border-line text-ink-2")}>
      {busy ? (
        <>
          <span aria-hidden="true" className="mr-2 inline-block h-3 w-3 animate-spin rounded-full border-2 border-ink/30 border-t-ink align-[-2px]" />
          {busy}
        </>
      ) : (
        err || ok
      )}
    </p>
  );
}

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <Card className={"p-5 text-sm text-ink-2"}>
      <div className="mb-2 flex items-center gap-3">
        <span aria-hidden="true" className={cx("flex h-7 w-7 items-center justify-center rounded-full border font-mono text-xs", done ? "border-ok/40 text-ok" : "border-line text-muted")}>{done ? "✓" : n}</span>
        <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
        {done && <span className="sr-only">(done)</span>}
      </div>
      {children}
    </Card>
  );
}

function Field({ label, value, onChange, placeholder, required, hint, invalid }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; required?: boolean; hint?: string; invalid?: string }) {
  return (
    <label className="block">
      <span className="text-xs text-ink-2">
        {label} {required ? <span className="text-warn">(required)</span> : <span className="text-muted">(optional)</span>}
      </span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        aria-required={required}
        aria-invalid={!!invalid}
        className={cx("mt-1 block min-h-11 w-full rounded-md border bg-canvas px-3 text-sm text-ink placeholder:italic placeholder:text-muted/50", invalid ? "border-bad/60" : "border-line")}
      />
      {invalid ? <span className="mt-1 block text-xs text-bad">{invalid}</span> : hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

function Tx({ net, hash }: { net: PublicNetwork; hash?: string }) {
  if (!hash) return null;
  const href = explorerTx(net, hash);
  return (
    <p className="mt-2 text-xs">
      {href ? (
        <a className="text-accent underline" href={href} target="_blank" rel="noreferrer">
          Transaction {hash.slice(0, 10)}… on CCDExplorer
        </a>
      ) : (
        <span className="font-mono">Transaction {hash}</span>
      )}
    </p>
  );
}
