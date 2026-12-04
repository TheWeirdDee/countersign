"use client";
import { useActionState } from "react";
import { banOwner, type FormState } from "@/lib/actions";
import { Button, Card } from "@/components/ui";

const input = "min-h-11 rounded-md border border-line bg-surface px-2 text-sm";

export function BanForm({ slug, csrf, owner }: { slug: string; csrf: string; owner?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(banOwner.bind(null, slug), undefined);
  const fe = state?.fieldErrors ?? {};
  return (
    <Card className="p-4">
      <h2 className="font-semibold">Block an owner</h2>
      <p className="text-sm text-muted">Refuses every agent the owner runs, including ones they register later. Agents see the reason you give.</p>
      <form action={action} className="mt-3 flex flex-wrap items-end gap-3">
        <input type="hidden" name="csrf" value={csrf} />
        <label className="flex flex-col gap-1 text-sm">
          Owner account
          <input name="owner" defaultValue={owner} required className={`${input} w-[30rem] max-w-full font-mono text-xs`} aria-invalid={!!fe.owner} aria-describedby="e-owner" />
          {fe.owner && <span id="e-owner" className="text-bad">{fe.owner}</span>}
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Reason
          <input name="reason" required className={`${input} w-72`} aria-invalid={!!fe.reason} aria-describedby="e-reason" />
          {fe.reason && <span id="e-reason" className="text-bad">{fe.reason}</span>}
        </label>
        <Button type="submit" variant="danger" disabled={pending}>
          Block owner
        </Button>
        <p role="status" aria-live="polite" className={state?.error ? "text-sm text-bad" : "text-sm text-ok"}>
          {state?.error ?? state?.ok ?? ""}
        </p>
      </form>
    </Card>
  );
}
