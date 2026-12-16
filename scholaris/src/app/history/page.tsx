"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Badge, formatDate, Spinner, VerdictBadge } from "@/components/ui";
import { Segmented } from "@/components/workspace/Review";
import { api } from "@/lib/client/api";
import { MODES } from "@/lib/options";
import type { RunSummary } from "@/lib/types";

export default function HistoryPage() {
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  const [filter, setFilter] = useState("all");
  useEffect(() => {
    api.listRuns().then(setRuns).catch(() => setRuns([]));
  }, []);
  const shown = useMemo(
    () => (runs ?? []).filter((r) => filter === "all" || (filter === "failed" ? r.status === "failed" : r.verdict === filter)),
    [runs, filter],
  );
  return (
    <div className="scrollbar-thin h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl px-5 py-8 md:px-8 md:py-10">
        <h1 className="font-serif text-2xl font-semibold tracking-tight">Writing history</h1>
        <p className="mt-1 text-sm text-ink-500">Every edit run, with its quality verdict. Open a run to review its changes again.</p>
        <div className="mt-5">
          <Segmented value={filter} onChange={setFilter} label="Filter" options={[["all", "All"], ["pass", "Passed"], ["review", "Needs review"], ["flagged", "Flagged"], ["failed", "Failed"]]} />
        </div>
        {runs === null ? (
          <div className="mt-6 flex items-center gap-2 text-sm text-ink-500"><Spinner /> Loading…</div>
        ) : shown.length === 0 ? (
          <p className="mt-6 text-sm text-ink-500">Nothing here yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-lg border border-ink-150 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-ink-50 text-left text-[11px] uppercase tracking-wider text-ink-500">
                <tr>
                  <th className="px-4 py-2 font-semibold">Document</th>
                  <th className="px-4 py-2 font-semibold">Mode</th>
                  <th className="px-4 py-2 font-semibold">Result</th>
                  <th className="px-4 py-2 font-semibold">Duration</th>
                  <th className="px-4 py-2 font-semibold">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-150">
                {shown.map((r) => (
                  <tr key={r.id} className="hover:bg-ink-50">
                    <td className="max-w-[16rem] truncate px-4 py-2.5">
                      <Link href={r.status === "completed" ? `/documents/${r.documentId}?run=${r.id}` : `/documents/${r.documentId}`} className="font-medium text-ink-900 hover:underline">
                        {r.documentTitle}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-ink-600">
                      {MODES.find((m) => m.id === r.mode)?.letter} · {MODES.find((m) => m.id === r.mode)?.label}
                    </td>
                    <td className="px-4 py-2.5">
                      {r.status === "failed" ? <span title={r.error ?? ""}><Badge tone="red">Failed</Badge></span> : <VerdictBadge verdict={r.verdict} />}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-ink-500">{r.durationMs ? `${(r.durationMs / 1000).toFixed(0)} s` : "—"}</td>
                    <td className="px-4 py-2.5 text-ink-500">{formatDate(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
