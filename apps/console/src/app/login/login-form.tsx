"use client";
import { useActionState } from "react";
import { loginAction, type FormState } from "@/lib/actions";
import { Button } from "@/components/ui";

const input = "min-h-11 rounded-md border border-line bg-surface px-3 text-sm";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(loginAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <label className="flex flex-col gap-1 text-sm">
        Username
        <input name="username" autoComplete="username" required className={input} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Password
        <input name="password" type="password" autoComplete="current-password" required className={input} aria-describedby="login-err" />
      </label>
      <p id="login-err" role="alert" className="text-sm text-bad">{state?.error ?? ""}</p>
      <Button type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
    </form>
  );
}
