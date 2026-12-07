"use client";
import { useEffect, useId, useRef, useState } from "react";

export interface NavLink { href: string; label: string; current?: boolean }

/** A keyboard-accessible disclosure; desktop navigation remains visible above 1024px. */
export function MobileNav({ label, links, action }: { label: string; links: NavLink[]; action?: NavLink }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const container = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!container.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); toggle.current?.focus(); } };
    const desktop = window.matchMedia("(min-width: 1024px)");
    const resize = () => { if (desktop.matches) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    desktop.addEventListener("change", resize);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      desktop.removeEventListener("change", resize);
    };
  }, [open]);
  return (
    <div ref={container} className="lg:hidden">
      <button ref={toggle} type="button" aria-expanded={open} aria-controls={id}
        aria-label={`${open ? "Close" : "Open"} ${label.toLowerCase()} navigation`}
        onClick={() => setOpen(!open)}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-line text-ink hover:bg-raised">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          {open ? <path d="m6 6 12 12M6 18 18 6" /> : <path d="M4 6h16M4 12h16M4 18h16" />}
        </svg>
      </button>
      <nav id={id} aria-label={`${label} (mobile)`} hidden={!open}
        className="absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-4rem)] overflow-y-auto border-b border-line bg-canvas p-4 shadow-xl lg:hidden">
        <div className="mx-auto grid max-w-6xl gap-1 sm:grid-cols-2">
          {links.map((link) => <a key={link.href} href={link.href} aria-current={link.current ? "page" : undefined}
            onClick={() => setOpen(false)}
            className="flex min-h-11 items-center rounded-md px-3 py-2 text-sm text-ink-2 hover:bg-raised hover:text-ink aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent">{link.label}</a>)}
          {action && <a href={action.href} onClick={() => setOpen(false)} className="mt-2 flex min-h-11 items-center justify-center rounded-md bg-ink px-4 py-2 text-sm font-medium text-canvas sm:col-span-2">{action.label}</a>}
        </div>
      </nav>
    </div>
  );
}
