import type { ReactNode } from "react";

export function cx(...c: Array<string | false | null | undefined>) {
  return c.filter(Boolean).join(" ");
}

type Tone = "ok" | "bad" | "warn" | "info" | "accent";
const TONE: Record<Tone, string> = {
  ok: "bg-ok-soft text-ok border-ok/25",
  bad: "bg-bad-soft text-bad border-bad/25",
  warn: "bg-warn-soft text-warn border-warn/25",
  info: "bg-info-soft text-ink-2 border-line",
  accent: "bg-accent-soft text-accent border-accent/25",
};
const ICON: Record<Tone, string> = { ok: "✓", bad: "✕", warn: "!", info: "•", accent: "•" };

/** Status chip: always icon + text, never colour alone (WCAG 1.4.1). */
export function Chip({ tone, children, icon }: { tone: Tone; children: ReactNode; icon?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap", TONE[tone])}>
      <span aria-hidden="true">{icon ?? ICON[tone]}</span>
      {children}
    </span>
  );
}

export const OUTCOME_CHIP: Record<string, { tone: Tone; label: string }> = {
  verified: { tone: "ok", label: "Verified owner" },
  invalid: { tone: "bad", label: "Failed check" },
  unverified: { tone: "info", label: "Unsigned" },
};
export function OutcomeChip({ outcome, reason }: { outcome: string; reason?: string }) {
  const c = OUTCOME_CHIP[outcome] ?? { tone: "info" as Tone, label: outcome };
  if (outcome === "unverified" && reason && reason !== "unsigned") return <Chip tone="warn">Not checked</Chip>;
  return <Chip tone={c.tone}>{c.label}</Chip>;
}

export function ActionChip({ action, reason, status }: { action: string; reason: string; status: number }) {
  if (reason === "owner_banned") return <Chip tone="bad" icon="⊘">Owner blocked</Chip>;
  if (status === 402) return <Chip tone="warn" icon="¤">Payment required</Chip>;
  if (action === "charge" && status === 200) return <Chip tone="ok" icon="¤">Charged</Chip>;
  if (status === 429) return <Chip tone="warn" icon="⏱">Rate-limited</Chip>;
  if (reason === "attribute_required") return <Chip tone="warn" icon="⚿">Needs owner proof</Chip>;
  if (status === 503) return <Chip tone="warn">Try again</Chip>;
  if (status >= 400) return <Chip tone="bad" icon="✕">Blocked</Chip>;
  return <Chip tone="ok">Allowed</Chip>;
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-lg border border-line bg-surface", className)}>{children}</div>;
}

export function Button({ children, variant = "primary", className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" | "ghost" }) {
  const v = {
    primary: "bg-accent text-accent-ink hover:bg-accent/90 border-accent",
    secondary: "bg-surface text-ink hover:bg-canvas border-line",
    danger: "bg-bad text-white hover:bg-bad/90 border-bad",
    ghost: "bg-transparent text-accent hover:bg-accent-soft border-transparent",
  }[variant];
  return (
    <button {...rest} className={cx("inline-flex min-h-11 items-center justify-center gap-2 rounded-md border px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60", v, className)}>
      {children}
    </button>
  );
}

export function LinkButton({ href, children, variant = "primary", className }: { href: string; children: ReactNode; variant?: "primary" | "secondary"; className?: string }) {
  const v = variant === "primary" ? "bg-accent text-accent-ink hover:bg-accent/90 border-accent" : "bg-surface text-ink hover:bg-canvas border-line";
  return (
    <a href={href} className={cx("inline-flex min-h-11 items-center justify-center rounded-md border px-4 text-sm font-medium", v, className)}>
      {children}
    </a>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <code className={cx("font-mono text-[0.8125rem] break-anywhere", className)}>{children}</code>;
}

export function PageTitle({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted max-w-2xl">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-line bg-surface px-4 py-10 text-center text-sm text-muted">{children}</div>;
}
