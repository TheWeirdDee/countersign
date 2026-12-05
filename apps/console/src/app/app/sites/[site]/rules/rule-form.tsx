"use client";
import { useActionState, useState } from "react";
import { saveRule, type FormState } from "@/lib/actions";
import { Button, Card } from "@/components/ui";

const input = "min-h-11 rounded-md border border-line bg-surface px-2 text-sm";

function Err({ msg, id }: { msg?: string; id: string }) {
  return msg ? (
    <p id={id} className="text-sm text-bad">
      {msg}
    </p>
  ) : null;
}

export function RuleForm({ slug, csrf }: { slug: string; csrf: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveRule.bind(null, slug), undefined);
  const [type, setType] = useState("allow");
  const fe = state?.fieldErrors ?? {};
  return (
    <Card className="p-4">
      <h2 className="font-semibold">Add a rule</h2>
      <p className="text-sm text-muted">Rules run top to bottom; the first match decides. Blocked owners are always refused first.</p>
      <form action={action} className="mt-4 grid gap-4 md:grid-cols-2">
        <input type="hidden" name="csrf" value={csrf} />
        <label className="flex flex-col gap-1 text-sm">
          Name
          <input name="name" required className={input} aria-invalid={!!fe.name} aria-describedby="e-name" />
          <Err id="e-name" msg={fe.name} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Paths (globs, comma-separated; empty = all)
          <input name="paths" placeholder="/api/**" className={`${input} font-mono`} aria-invalid={!!fe.paths} aria-describedby="e-paths" />
          <Err id="e-paths" msg={fe.paths} />
        </label>
        <fieldset className="text-sm">
          <legend>Methods (none ticked = all)</legend>
          <div className="mt-1 flex flex-wrap gap-3">
            {["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].map((m) => (
              <label key={m} className="flex min-h-11 items-center gap-1">
                <input type="checkbox" name="methods" value={m} /> {m}
              </label>
            ))}
          </div>
          <Err id="e-methods" msg={fe.methods} />
        </fieldset>
        <fieldset className="text-sm">
          <legend>Outcome (none ticked = any)</legend>
          <div className="mt-1 flex flex-wrap gap-3">
            {[["verified", "Verified owner"], ["invalid", "Failed check"], ["unverified", "Unsigned"]].map(([v, l]) => (
              <label key={v} className="flex min-h-11 items-center gap-1">
                <input type="checkbox" name="outcomes" value={v} /> {l}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex flex-col gap-1 text-sm">
          Owner accounts (optional)
          <input name="owners" className={`${input} font-mono`} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Then
          <select name="action" value={type} onChange={(e) => setType(e.target.value)} className={input} aria-invalid={!!fe.action} aria-describedby="e-action">
            <option value="allow">Allow</option>
            <option value="charge">Charge per request (x402)</option>
            <option value="rate_limit">Rate-limit the owner</option>
            <option value="require_attribute">Require an owner proof</option>
            <option value="block">Block</option>
          </select>
          <Err id="e-action" msg={fe.action} />
        </label>
        {type === "charge" && (
          <div className="flex flex-wrap gap-3 md:col-span-2">
            <label className="flex flex-col gap-1 text-sm">
              Amount
              <input name="amount" inputMode="decimal" placeholder="0.01" className={`${input} w-32 tabular`} aria-invalid={!!fe.amount} aria-describedby="e-amount" />
              <Err id="e-amount" msg={fe.amount} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Asset
              <select name="asset" className={input}>
                <option>CCD</option>
                <option>USDR</option>
                <option>EURR</option>
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-2 self-end text-sm">
              <input type="checkbox" name="requireAgentWallet" defaultChecked /> Payment must come from the agent&rsquo;s registered wallet
            </label>
          </div>
        )}
        {type === "rate_limit" && (
          <label className="flex flex-col gap-1 text-sm">
            Requests per minute, across all the owner&rsquo;s agents
            <input name="perMinute" type="number" min={1} defaultValue={30} className={`${input} w-32`} aria-invalid={!!fe.perMinute} aria-describedby="e-pm" />
            <Err id="e-pm" msg={fe.perMinute} />
          </label>
        )}
        {type === "require_attribute" && (
          <label className="flex flex-col gap-1 text-sm">
            Owner must prove
            <select name="attribute" className={input}>
              <option value="ageOver18">18 or older</option>
            </select>
          </label>
        )}
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <Button type="submit" name="intent" value="preview" variant="secondary" disabled={pending}>
            Preview against the last 24 hours
          </Button>
          <Button type="submit" name="intent" value="save" disabled={pending}>
            Save rule
          </Button>
          <p role="status" aria-live="polite" className={state?.error ? "text-sm text-bad" : "text-sm text-ok"}>
            {pending ? "Working…" : state?.error ?? state?.ok ?? ""}
          </p>
        </div>
      </form>
      {state?.report && (
        <div className="mt-4 rounded-md border border-line bg-canvas p-3 text-sm" role="status">
          <p>
            Of <span className="tabular">{state.report.total}</span> requests in the last 24 hours, <span className="tabular">{state.report.changed}</span> would get a different action.
          </p>
          <ul className="mt-2 list-disc pl-5">
            {Object.entries(state.report.hits).map(([k, v]) => (
              <li key={k}>
                {k}: <span className="tabular">{v}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
