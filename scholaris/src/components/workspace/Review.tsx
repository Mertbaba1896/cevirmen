"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyDecisions, computeDiff, hunkContext, type Decision, type Granularity, type Hunk, type Segment } from "@/lib/diff/hunks";
import { MODES } from "@/lib/options";
import type { RunRecord } from "@/lib/types";
import { Icon, ICONS } from "../AppShell";
import { Badge, Button, cx, VerdictBadge } from "../ui";
import { ResultPanels } from "./ResultPanels";

type View = "inline" | "side" | "final";

interface Props {
  run: RunRecord;
  currentDraft: string;
  onApply: (merged: string, summary: { accepted: number; total: number }) => Promise<void>;
  onClose: () => void;
  onExport: (text: string, format: "docx" | "pdf" | "txt") => void;
}

export function Review({ run, currentDraft, onApply, onClose, onExport }: Props) {
  const [granularity, setGranularity] = useState<Granularity>("word");
  const [view, setView] = useState<View>("inline");
  const [decisions, setDecisions] = useState<Record<number, Decision>>({});
  const [active, setActive] = useState<number | null>(null);
  const [applying, setApplying] = useState(false);
  const [panel, setPanel] = useState<"changes" | "quality">(run.qa?.verdict === "pass" ? "changes" : "quality");
  const textRef = useRef<HTMLDivElement>(null);
  const lang = run.profile.language;
  const edited = run.editedText ?? "";

  const diff = useMemo(() => computeDiff(run.sourceText, edited, granularity, lang), [run.sourceText, edited, granularity, lang]);
  const sentenceDiff = useMemo(() => computeDiff(run.sourceText, edited, "sentence", lang), [run.sourceText, edited, lang]);
  const merged = useMemo(() => applyDecisions(diff.segments, decisions), [diff.segments, decisions]);
  const counts = useMemo(() => {
    let accepted = 0, rejected = 0;
    for (const h of diff.hunks) {
      if (decisions[h.id] === "accepted") accepted++;
      else if (decisions[h.id] === "rejected") rejected++;
    }
    return { accepted, rejected, pending: diff.hunks.length - accepted - rejected };
  }, [decisions, diff.hunks]);

  useEffect(() => {
    setDecisions({});
    setActive(null);
  }, [granularity, run.id]);

  const decide = useCallback((id: number, d: Decision) => setDecisions((s) => ({ ...s, [id]: d })), []);
  const all = (d: Decision) => setDecisions(Object.fromEntries(diff.hunks.map((h) => [h.id, d])));

  const move = useCallback(
    (dir: 1 | -1) => {
      if (!diff.hunks.length) return;
      const next = active === null ? (dir === 1 ? 0 : diff.hunks.length - 1) : (active + dir + diff.hunks.length) % diff.hunks.length;
      setActive(next);
      textRef.current?.querySelector(`[data-hunk="${next}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    },
    [active, diff.hunks.length],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey) return;
      if (e.key === "j" || e.key === "ArrowDown") (e.preventDefault(), move(1));
      else if (e.key === "k" || e.key === "ArrowUp") (e.preventDefault(), move(-1));
      else if (active !== null && e.key === "a") (decide(active, "accepted"), move(1));
      else if (active !== null && e.key === "r") (decide(active, "rejected"), move(1));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, decide, move]);

  const draftChanged = currentDraft !== run.sourceText;
  const mode = MODES.find((m) => m.id === run.mode)!;

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-150 px-4 py-2">
          <Badge tone="blue">
            {mode.letter} · {mode.label}
          </Badge>
          <VerdictBadge verdict={run.qa?.verdict ?? null} />
          <span className="text-xs text-ink-500">
            {diff.hunks.length} change{diff.hunks.length === 1 ? "" : "s"} · {sentenceDiff.hunks.length} sentence group{sentenceDiff.hunks.length === 1 ? "" : "s"} affected · +
            {diff.stats.wordsAdded}/−{diff.stats.wordsRemoved} words
          </span>
          <div className="ml-auto flex items-center gap-1">
            <Segmented value={granularity} onChange={(v) => setGranularity(v as Granularity)} options={[["word", "Phrases"], ["sentence", "Sentences"]]} label="Change granularity" />
            <Segmented value={view} onChange={(v) => setView(v as View)} options={[["inline", "Inline"], ["side", "Side by side"], ["final", "Final"]]} label="View" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-150 bg-ink-50 px-4 py-2">
          <Button size="sm" onClick={() => all("accepted")} disabled={!diff.hunks.length}>
            <Icon d={ICONS.check} /> Accept all
          </Button>
          <Button size="sm" onClick={() => all("rejected")} disabled={!diff.hunks.length} title="Reject every change and keep the original text">
            <Icon d={ICONS.undo} /> Restore original
          </Button>
          <span className="text-xs tabular-nums text-ink-500">
            {counts.accepted} accepted · {counts.rejected} rejected · {counts.pending} pending
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            <ExportMenu onExport={(f) => onExport(merged, f)} />
            <Button size="sm" variant="ghost" onClick={onClose}>
              Close
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={applying}
              onClick={async () => {
                setApplying(true);
                try {
                  await onApply(merged, { accepted: counts.accepted, total: diff.hunks.length });
                } finally {
                  setApplying(false);
                }
              }}
              title="Save the result as a new version and continue editing it"
            >
              Apply to document
            </Button>
          </div>
        </div>
        {(counts.pending > 0 || draftChanged) && (
          <div className="border-b border-ink-150 px-4 py-1.5 text-[11px] text-ink-500">
            {counts.pending > 0 && <span>Pending changes keep the original wording when applied. </span>}
            {draftChanged && <span>Your draft changed after this edit was requested; applying saves the current draft as a version first.</span>}
          </div>
        )}
        <div ref={textRef} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          {diff.hunks.length === 0 ? (
            <div className="mx-auto max-w-3xl px-8 py-10 text-sm text-ink-500">Claude made no changes to this text in this mode.</div>
          ) : view === "final" ? (
            <div className="prose-academic mx-auto max-w-3xl whitespace-pre-wrap px-6 py-8 md:px-10">{merged}</div>
          ) : view === "side" ? (
            <div className="grid grid-cols-1 gap-0 md:grid-cols-2">
              <div className="border-ink-150 md:border-r">
                <div className="sticky top-0 border-b border-ink-150 bg-white/95 px-6 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-400">Original</div>
                <div className="prose-academic whitespace-pre-wrap px-6 py-6 text-[0.97rem]">
                  <SideText segments={diff.segments} side="original" active={active} onSelect={setActive} decisions={decisions} />
                </div>
              </div>
              <div>
                <div className="sticky top-0 border-b border-ink-150 bg-white/95 px-6 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-400">Edited</div>
                <div className="prose-academic whitespace-pre-wrap px-6 py-6 text-[0.97rem]">
                  <SideText segments={diff.segments} side="edited" active={active} onSelect={setActive} decisions={decisions} />
                </div>
              </div>
            </div>
          ) : (
            <div className="prose-academic mx-auto max-w-3xl whitespace-pre-wrap px-6 py-8 md:px-10">
              {diff.segments.map((s, i) =>
                s.type === "equal" ? (
                  <span key={i}>{s.text}</span>
                ) : (
                  <InlineHunk key={i} hunk={s.hunk} decision={decisions[s.hunk.id] ?? "pending"} active={active === s.hunk.id} onSelect={() => setActive(s.hunk.id)} onDecide={decide} />
                ),
              )}
            </div>
          )}
        </div>
      </div>
      <aside className="flex max-h-[50vh] min-h-0 w-full shrink-0 flex-col border-t border-ink-150 bg-ink-50/60 lg:max-h-none lg:w-[22rem] lg:border-l lg:border-t-0">
        <div className="flex border-b border-ink-150 px-2 pt-2">
          {(["changes", "quality"] as const).map((p) => (
            <button
              key={p}
              onClick={() => setPanel(p)}
              className={cx("-mb-px border-b-2 px-3 py-1.5 text-xs font-medium", panel === p ? "border-ink-900 text-ink-900" : "border-transparent text-ink-500 hover:text-ink-800")}
            >
              {p === "changes" ? `Changes (${diff.hunks.length})` : "Quality & assessment"}
            </button>
          ))}
        </div>
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          {panel === "changes" ? (
            <ChangeList
              hunks={diff.hunks}
              segments={diff.segments}
              decisions={decisions}
              active={active}
              onSelect={(id) => {
                setActive(id);
                textRef.current?.querySelector(`[data-hunk="${id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
              }}
              onDecide={decide}
            />
          ) : (
            <ResultPanels run={run} />
          )}
        </div>
        <div className="border-t border-ink-150 px-4 py-2 text-[11px] text-ink-400">
          Keys: <kbd>j</kbd>/<kbd>k</kbd> next/previous · <kbd>a</kbd> accept · <kbd>r</kbd> reject
        </div>
      </aside>
    </div>
  );
}

function InlineHunk({ hunk, decision, active, onSelect, onDecide }: { hunk: Hunk; decision: Decision; active: boolean; onSelect: () => void; onDecide: (id: number, d: Decision) => void }) {
  return (
    <span
      data-hunk={hunk.id}
      data-active={active}
      className="diff-hunk relative"
      onClick={onSelect}
      role="button"
      tabIndex={0}
      aria-label={`Change ${hunk.id + 1}: ${decision}`}
      onKeyDown={(e) => e.key === "Enter" && onSelect()}
    >
      {decision === "accepted" ? (
        <span className="rounded-sm underline decoration-emerald-500 decoration-2 underline-offset-4">{hunk.edited}</span>
      ) : decision === "rejected" ? (
        <span className="rounded-sm underline decoration-ink-300 decoration-dotted decoration-2 underline-offset-4">{hunk.original}</span>
      ) : (
        <>
          {hunk.original && <span className="diff-del">{hunk.original}</span>}
          {hunk.edited && <span className="diff-ins">{hunk.edited}</span>}
        </>
      )}
      {active && (
        <span className="absolute -top-8 left-0 z-10 inline-flex gap-1 whitespace-nowrap rounded-md border border-ink-200 bg-white p-0.5 font-sans text-xs shadow-md">
          <button className="rounded px-2 py-0.5 text-emerald-700 hover:bg-emerald-50" onClick={(e) => (e.stopPropagation(), onDecide(hunk.id, "accepted"))}>
            Accept
          </button>
          <button className="rounded px-2 py-0.5 text-red-700 hover:bg-red-50" onClick={(e) => (e.stopPropagation(), onDecide(hunk.id, "rejected"))}>
            Reject
          </button>
          {decision !== "pending" && (
            <button className="rounded px-2 py-0.5 text-ink-500 hover:bg-ink-100" onClick={(e) => (e.stopPropagation(), onDecide(hunk.id, "pending"))}>
              Reset
            </button>
          )}
        </span>
      )}
    </span>
  );
}

function SideText({ segments, side, active, onSelect, decisions }: { segments: Segment[]; side: "original" | "edited"; active: number | null; onSelect: (id: number) => void; decisions: Record<number, Decision> }) {
  return (
    <>
      {segments.map((s, i) => {
        if (s.type === "equal") return <span key={i}>{s.text}</span>;
        const t = side === "original" ? s.hunk.original : s.hunk.edited;
        const d = decisions[s.hunk.id] ?? "pending";
        const dim = (side === "original" && d === "accepted") || (side === "edited" && d === "rejected");
        if (!t) return <span key={i} data-hunk={s.hunk.id} />;
        return (
          <span
            key={i}
            data-hunk={s.hunk.id}
            data-active={active === s.hunk.id}
            onClick={() => onSelect(s.hunk.id)}
            className={cx("diff-hunk", side === "original" ? "diff-del" : "diff-ins", dim && "opacity-40")}
          >
            {t}
          </span>
        );
      })}
    </>
  );
}

function ChangeList({ hunks, segments, decisions, active, onSelect, onDecide }: {
  hunks: Hunk[]; segments: Segment[]; decisions: Record<number, Decision>; active: number | null;
  onSelect: (id: number) => void; onDecide: (id: number, d: Decision) => void;
}) {
  if (!hunks.length) return <p className="p-4 text-xs text-ink-500">No changes.</p>;
  return (
    <ul className="divide-y divide-ink-150">
      {hunks.map((h) => {
        const d = decisions[h.id] ?? "pending";
        const ctx = hunkContext(segments, h.id, 40);
        return (
          <li key={h.id} className={cx("px-4 py-2.5", active === h.id && "bg-white")}>
            <button className="block w-full text-left" onClick={() => onSelect(h.id)}>
              <div className="mb-1 flex items-center gap-1.5">
                <span className="text-[11px] tabular-nums text-ink-400">#{h.id + 1}</span>
                <Badge tone={h.kind === "added" ? "green" : h.kind === "removed" ? "red" : "neutral"}>
                  {h.kind === "added" ? "Added" : h.kind === "removed" ? "Removed" : "Modified"}
                </Badge>
                {d !== "pending" && <Badge tone={d === "accepted" ? "green" : "neutral"}>{d}</Badge>}
              </div>
              <p className="font-serif text-[13px] leading-snug text-ink-700">
                <span className="text-ink-400">{ctx.before}</span>
                {h.original && <span className="diff-del">{h.original}</span>}
                {h.edited && <span className="diff-ins">{h.edited}</span>}
                <span className="text-ink-400">{ctx.after}</span>
              </p>
            </button>
            <div className="mt-1.5 flex gap-1">
              <Button size="sm" variant={d === "accepted" ? "success" : "secondary"} onClick={() => onDecide(h.id, d === "accepted" ? "pending" : "accepted")} aria-pressed={d === "accepted"}>
                <Icon d={ICONS.check} className="h-3 w-3" /> Accept
              </Button>
              <Button size="sm" variant={d === "rejected" ? "primary" : "secondary"} onClick={() => onDecide(h.id, d === "rejected" ? "pending" : "rejected")} aria-pressed={d === "rejected"}>
                <Icon d={ICONS.x} className="h-3 w-3" /> Reject
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function Segmented({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: [string, string][]; label: string }) {
  return (
    <div className="inline-flex rounded-md border border-ink-200 bg-ink-50 p-0.5" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <button
          key={v}
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cx("rounded px-2 py-0.5 text-xs font-medium", value === v ? "bg-white text-ink-900 shadow-sm ring-1 ring-ink-150" : "text-ink-500 hover:text-ink-800")}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export function ExportMenu({ onExport, label = "Export" }: { onExport: (f: "docx" | "pdf" | "txt") => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return (
    <div ref={ref} className="relative">
      <Button size="sm" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        <Icon d={ICONS.download} /> {label}
      </Button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-1 w-40 overflow-hidden rounded-md border border-ink-200 bg-white py-1 text-sm shadow-lg">
          {(
            [
              ["docx", "Word (.docx)"],
              ["pdf", "PDF (.pdf)"],
              ["txt", "Plain text (.txt)"],
            ] as const
          ).map(([f, l]) => (
            <button
              key={f}
              role="menuitem"
              className="block w-full px-3 py-1.5 text-left hover:bg-ink-100"
              onClick={() => {
                setOpen(false);
                onExport(f);
              }}
            >
              {l}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
