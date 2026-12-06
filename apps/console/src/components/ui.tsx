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
    <span className={cx("inline-flex max-w-full items-baseline gap-1 rounded-[0.75rem] border px-2 py-0.5 text-xs font-medium", TONE[tone])}>
      <span aria-hidden="true">{icon ?? ICON[tone]}</span>
      <span className="min-w-0 break-words">{children}</span>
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
  return <div className={cx("rounded-xl border border-line bg-surface", className)}>{children}</div>;
}

const BTN: Record<"primary" | "secondary" | "danger" | "ghost", string> = {
  primary: "bg-ink text-canvas hover:bg-white border-ink",
  secondary: "bg-raised text-ink hover:bg-line-2 hover:border-muted/40 border-line",
  danger: "bg-bad text-canvas hover:bg-bad/90 border-bad",
  ghost: "bg-transparent text-accent hover:bg-accent-soft border-transparent",
};

export function Button({ children, variant = "primary", className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BTN }) {
  return (
    <button {...rest} className={cx("inline-flex min-h-11 items-center justify-center gap-2 rounded-md border px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60", BTN[variant], className)}>
      {children}
    </button>
  );
}

export function LinkButton({ href, children, variant = "primary", className }: { href: string; children: ReactNode; variant?: "primary" | "secondary"; className?: string }) {
  return (
    <a href={href} className={cx("inline-flex min-h-11 items-center justify-center gap-2 rounded-md border px-4 text-sm font-medium transition-colors", BTN[variant], className)}>
      {children}
    </a>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <code className={cx("font-mono text-[0.8125rem] break-anywhere", className)}>{children}</code>;
}

/** Small mono label with a dot, used above section headings. */
export function Eyebrow({ children, className, dot = true }: { children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <p className={cx("eyebrow flex items-center gap-2", className)}>
      {dot && <span aria-hidden="true" className="inline-block h-1.5 w-1.5 rounded-full bg-accent" />}
      {children}
    </p>
  );
}

/** Two-tone display heading: the first line bright, the second muted. */
export function Display({ a, b, as: Tag = "h2", className }: { a: ReactNode; b?: ReactNode; as?: "h1" | "h2"; className?: string }) {
  return (
    <Tag className={cx("display text-balance", className)}>
      <span className="block text-ink">{a}</span>
      {b && <span className="block text-muted">{b}</span>}
    </Tag>
  );
}

/** An app-window frame: three dots and a title bar. */
export function Window({ title, children, className, right }: { title?: ReactNode; children: ReactNode; className?: string; right?: ReactNode }) {
  return (
    <div className={cx("panel overflow-hidden", className)}>
      <div className="flex items-center gap-3 border-b border-line-2 px-4 py-2.5">
        <span aria-hidden="true" className="flex gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-line" />
          <span className="h-2.5 w-2.5 rounded-full bg-line" />
          <span className="h-2.5 w-2.5 rounded-full bg-line" />
        </span>
        {title && <span className="truncate font-mono text-[11px] text-muted">{title}</span>}
        {right && <span className="ml-auto shrink-0 whitespace-nowrap">{right}</span>}
      </div>
      {children}
    </div>
  );
}

export function PageTitle({ title, sub, children, eyebrow }: { title: string; sub?: ReactNode; children?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <Eyebrow className="mb-3">{eyebrow}</Eyebrow>}
        <h1 className="display text-3xl md:text-4xl">{title}</h1>
        {sub && <p className="mt-3 max-w-2xl text-[15px] text-ink-2">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-line bg-surface px-4 py-10 text-center text-sm text-muted">{children}</div>;
}
