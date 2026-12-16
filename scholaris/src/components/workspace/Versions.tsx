"use client";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client/api";
import { computeDiff, type Granularity } from "@/lib/diff/hunks";
import { MODES, type LanguageId } from "@/lib/options";
import { words } from "@/lib/text/segment";
import type { RunSummary, VersionRecord, VersionSummary } from "@/lib/types";
import { Badge, Button, cx, formatDate, Notice, Spinner, VerdictBadge } from "../ui";
import { ExportMenu, Segmented } from "./Review";

const KIND_LABEL: Record<string, string> = {
  source: "Submitted", edited: "Claude output", merged: "Applied review", manual: "Snapshot", import: "Imported",
};

interface Props {
  versions: VersionSummary[];
  runs: RunSummary[];
  currentDraft: string;
  language: LanguageId;
  onRestore: (v: VersionRecord) => Promise<void>;
  onOpenRun: (id: string) => void;
  onSnapshot: () => Promise<void>;
  onExport: (title: string, text: string, format: "docx" | "pdf" | "txt") => void;
}

const DRAFT = "__draft";

export function Versions({ versions, runs, currentDraft, language, onRestore, onOpenRun, onSnapshot, onExport }: Props) {
  // Default comparison: the earliest version against the current draft.
  const [a, setA] = useState<string>(versions[versions.length - 1]?.id ?? DRAFT);
  const [b, setB] = useState<string>(DRAFT);
  const [cache, setCache] = useState<Record<string, VersionRecord>>({});
  const [granularity, setGranularity] = useState<Granularity>("word");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!versions.find((v) => v.id === a) && a !== DRAFT) setA(versions[versions.length - 1]?.id ?? DRAFT);
  }, [versions, a]);

  useEffect(() => {
    for (const id of [a, b]) {
      if (id === DRAFT || cache[id]) continue;
      api.getVersion(id).then((v) => setCache((c) => ({ ...c, [id]: v })), (e) => setError(e.message));
    }
  }, [a, b, cache]);

  const textOf = (id: string) => (id === DRAFT ? currentDraft : cache[id]?.text);
  const ta = textOf(a);
  const tb = textOf(b);
  const diff = useMemo(() => (ta !== undefined && tb !== undefined ? computeDiff(ta, tb, granularity, language) : null), [ta, tb, granularity, language]);

  const label = (id: string) => {
    if (id === DRAFT) return "Current draft";
    const v = versions.find((x) => x.id === id);
    return v ? `${KIND_LABEL[v.kind]} · ${new Date(v.createdAt).toLocaleString()}` : id;
  };

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <aside className="scrollbar-thin max-h-[40vh] w-full shrink-0 overflow-y-auto border-b border-ink-150 bg-ink-50/60 lg:max-h-none lg:w-80 lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between px-4 pb-2 pt-4">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">Versions ({versions.length})</h3>
          <Button
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onSnapshot();
              } finally {
                setBusy(false);
              }
            }}
          >
            Save snapshot
          </Button>
        </div>
        <ul className="px-2 pb-3">
          <VersionRow id={DRAFT} title="Current draft" sub={`${words(currentDraft).length} words · autosaved`} a={a} b={b} setA={setA} setB={setB} />
          {versions.map((v) => (
            <VersionRow
              key={v.id}
              id={v.id}
              title={v.label || KIND_LABEL[v.kind]}
              sub={`${KIND_LABEL[v.kind]} · ${formatDate(v.createdAt)} · ${v.wordCount} words`}
              a={a}
              b={b}
              setA={setA}
              setB={setB}
            />
          ))}
        </ul>
        {runs.length > 0 && (
          <>
            <h3 className="px-4 pb-2 pt-2 text-[11px] font-semibold uppercase tracking-wider text-ink-500">Edit runs ({runs.length})</h3>
            <ul className="px-2 pb-4">
              {runs.map((r) => (
                <li key={r.id}>
                  <button
                    disabled={r.status !== "completed"}
                    onClick={() => onOpenRun(r.id)}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-ink-100 disabled:cursor-default disabled:hover:bg-transparent"
                  >
                    <span className="font-medium text-ink-800">{MODES.find((m) => m.id === r.mode)?.letter}</span>
                    <span className="flex-1 truncate text-ink-600">{MODES.find((m) => m.id === r.mode)?.label}</span>
                    {r.status === "failed" ? <Badge tone="red">failed</Badge> : <VerdictBadge verdict={r.verdict} />}
                    <span className="text-ink-400">{formatDate(r.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-150 px-4 py-2 text-xs">
          <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-800">A</span>
          <span className="max-w-[16rem] truncate text-ink-700">{label(a)}</span>
          <span className="text-ink-400">→</span>
          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-800">B</span>
          <span className="max-w-[16rem] truncate text-ink-700">{label(b)}</span>
          <div className="ml-auto flex items-center gap-1.5">
            <Segmented value={granularity} onChange={(v) => setGranularity(v as Granularity)} options={[["word", "Phrases"], ["sentence", "Sentences"]]} label="Granularity" />
            {a !== DRAFT && cache[a] && (
              <>
                <ExportMenu label="Export A" onExport={(f) => onExport(label(a), cache[a].text, f)} />
                <Button
                  size="sm"
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await onRestore(cache[a]);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  disabled={busy || cache[a].text === currentDraft}
                  title="Load version A into the editor (the current draft is kept as a version)"
                >
                  Restore A
                </Button>
              </>
            )}
          </div>
        </div>
        {error && (
          <div className="p-3">
            <Notice tone="error" onClose={() => setError(null)}>
              {error}
            </Notice>
          </div>
        )}
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          {!diff ? (
            <div className="flex items-center gap-2 p-8 text-sm text-ink-500">
              <Spinner /> Loading…
            </div>
          ) : diff.hunks.length === 0 ? (
            <p className="p-8 text-sm text-ink-500">The two versions are identical.</p>
          ) : (
            <div className="prose-academic mx-auto max-w-3xl whitespace-pre-wrap px-6 py-8 md:px-10">
              <p className="mb-4 font-sans text-xs text-ink-500">
                {diff.hunks.length} difference(s): {diff.stats.added} added, {diff.stats.removed} removed, {diff.stats.modified} modified.
              </p>
              {diff.segments.map((s, i) =>
                s.type === "equal" ? (
                  <span key={i}>{s.text}</span>
                ) : (
                  <span key={i}>
                    {s.hunk.original && <span className="diff-del">{s.hunk.original}</span>}
                    {s.hunk.edited && <span className="diff-ins">{s.hunk.edited}</span>}
                  </span>
                ),
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function VersionRow({ id, title, sub, a, b, setA, setB }: { id: string; title: string; sub: string; a: string; b: string; setA: (s: string) => void; setB: (s: string) => void }) {
  return (
    <li className={cx("flex items-center gap-2 rounded-md px-2 py-1.5", (a === id || b === id) && "bg-white ring-1 ring-ink-150")}>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm text-ink-800">{title}</div>
        <div className="truncate text-[11px] text-ink-400">{sub}</div>
      </div>
      <button onClick={() => setA(id)} className={cx("h-6 w-6 rounded text-[11px] font-semibold", a === id ? "bg-red-600 text-white" : "bg-ink-100 text-ink-500 hover:bg-red-50")} aria-label={`Compare from ${title}`} aria-pressed={a === id}>
        A
      </button>
      <button onClick={() => setB(id)} className={cx("h-6 w-6 rounded text-[11px] font-semibold", b === id ? "bg-emerald-600 text-white" : "bg-ink-100 text-ink-500 hover:bg-emerald-50")} aria-label={`Compare to ${title}`} aria-pressed={b === id}>
        B
      </button>
    </li>
  );
}
