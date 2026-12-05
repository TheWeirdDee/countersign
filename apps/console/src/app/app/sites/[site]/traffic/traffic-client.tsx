"use client";
import { useEffect, useRef, useState } from "react";
import type { Decision } from "@countersign/core";
import { shortAddr } from "@countersign/core/explorer";
import { ActionChip, Button, Card, Empty, Mono, OutcomeChip } from "@/components/ui";

type Row = Decision & { seq: number };

export function TrafficClient({ slug, initial, query }: { slug: string; initial: Row[]; query: string }) {
  const [rows, setRows] = useState<Row[]>(initial);
  const [paused, setPaused] = useState(false);
  const [err, setErr] = useState(false);
  const top = useRef(initial[0]?.seq ?? 0);

  useEffect(() => {
    if (paused) return;
    const t = setInterval(async () => {
      try {
        const res = await fetch(`/api/v1/sites/${slug}/decisions?after=${top.current}&${query}`, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const j = (await res.json()) as { decisions: Row[] };
        setErr(false);
        if (j.decisions.length) {
          top.current = j.decisions[0]!.seq;
          setRows((r) => [...j.decisions, ...r].slice(0, 200));
        }
      } catch {
        setErr(true);
      }
    }, 3000);
    return () => clearInterval(t);
  }, [paused, slug, query]);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => setPaused((p) => !p)} aria-pressed={paused}>
          {paused ? "Resume live updates" : "Pause live updates"}
        </Button>
        <p role="status" className="text-sm text-muted">
          {err ? "Live updates are paused by a connection problem; retrying." : paused ? "Paused." : "Live: new decisions appear every few seconds."}
        </p>
      </div>
      {rows.length === 0 ? (
        <Empty>No decisions match. Agents&rsquo; requests appear here as they arrive.</Empty>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <caption className="sr-only">Decisions, newest first</caption>
            <thead className="text-left text-muted">
              <tr className="border-b border-line">
                {["Time (UTC)", "Outcome", "Action", "Owner", "Agent", "Method", "Path", "Rule", "Check time", ""].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.id} className="border-b border-line-2 last:border-b-0 hover:bg-canvas">
                  <td className="px-3 py-2 tabular whitespace-nowrap">
                    <time dateTime={d.receivedAt}>{new Date(d.receivedAt).toISOString().replace("T", " ").slice(5, 19)}</time>
                  </td>
                  <td className="px-3 py-2">
                    <OutcomeChip outcome={d.outcome} reason={d.reason} />
                  </td>
                  <td className="px-3 py-2">
                    <ActionChip action={d.action} reason={d.reason} status={d.httpStatus} />
                  </td>
                  <td className="px-3 py-2">{d.owner ? <a className="hover:underline" href={`/app/sites/${slug}/owners/${d.owner.account}`}><Mono>{shortAddr(d.owner.account)}</Mono></a> : "—"}</td>
                  <td className="px-3 py-2">{d.agent?.name ?? "—"}</td>
                  <td className="px-3 py-2 font-mono text-xs">{d.request.method}</td>
                  <td className="max-w-56 truncate px-3 py-2 font-mono text-xs" title={d.request.path}>
                    {d.request.path}
                  </td>
                  <td className="px-3 py-2">{d.ruleName ?? "—"}</td>
                  <td className="px-3 py-2 tabular text-right">{d.totalMs} ms</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <a className="text-accent underline" href={`/app/sites/${slug}/decisions/${d.id}`}>
                      View decision<span className="sr-only"> at {d.receivedAt}</span>
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
