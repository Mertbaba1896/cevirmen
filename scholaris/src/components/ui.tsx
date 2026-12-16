"use client";
import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";

export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "ghost" | "danger" | "success";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-ink-900 text-white hover:bg-ink-700 disabled:bg-ink-300",
  secondary: "bg-white text-ink-800 border border-ink-200 hover:bg-ink-100 hover:border-ink-300 disabled:text-ink-300",
  ghost: "text-ink-600 hover:bg-ink-100 hover:text-ink-900 disabled:text-ink-300",
  danger: "bg-white text-red-700 border border-red-200 hover:bg-red-50 disabled:text-red-300",
  success: "bg-emerald-700 text-white hover:bg-emerald-800 disabled:bg-emerald-300",
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" }>(
  function Button({ variant = "secondary", size = "md", className, ...rest }, ref) {
    return (
      <button
        ref={ref}
        className={cx(
          "inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 disabled:cursor-not-allowed",
          size === "sm" ? "h-7 px-2.5 text-xs" : "h-9 px-3.5 text-sm",
          VARIANTS[variant],
          className,
        )}
        {...rest}
      />
    );
  },
);

export function Select({ label, className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-1 block text-xs font-medium text-ink-500">{label}</span>
      <select
        className="h-9 w-full rounded-md border border-ink-200 bg-white px-2.5 text-sm text-ink-900 focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-100"
        {...rest}
      >
        {children}
      </select>
    </label>
  );
}

export function Badge({ tone = "neutral", children, className }: { tone?: "neutral" | "green" | "amber" | "red" | "blue"; children: ReactNode; className?: string }) {
  const tones = {
    neutral: "bg-ink-100 text-ink-600",
    green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    amber: "bg-amber-50 text-amber-800 ring-amber-200",
    red: "bg-red-50 text-red-700 ring-red-200",
    blue: "bg-accent-50 text-accent-700 ring-accent-100",
  };
  return <span className={cx("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ring-transparent", tones[tone], className)}>{children}</span>;
}

export function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("border-b border-ink-150 px-4 py-4 last:border-b-0", className)}>
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cx("inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent", className)} aria-hidden />;
}

export function Notice({ tone, children, onClose }: { tone: "error" | "info" | "warn" | "success"; children: ReactNode; onClose?: () => void }) {
  const tones = {
    error: "border-red-200 bg-red-50 text-red-800",
    info: "border-accent-100 bg-accent-50 text-accent-700",
    warn: "border-amber-200 bg-amber-50 text-amber-900",
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  };
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cx("flex items-start gap-3 rounded-md border px-3 py-2 text-sm", tones[tone])}>
      <div className="flex-1">{children}</div>
      {onClose && (
        <button onClick={onClose} className="text-current opacity-60 hover:opacity-100" aria-label="Dismiss">
          ×
        </button>
      )}
    </div>
  );
}

export function ScoreBar({ label, value, max = 10 }: { label: string; value: number; max?: number }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const color = value >= 8 ? "bg-emerald-600" : value >= 6 ? "bg-accent-500" : value >= 4 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-28 shrink-0 text-ink-600">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-150">
        <div className={cx("h-full rounded-full", color)} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-8 text-right font-medium tabular-nums text-ink-800">
        {value}/{max}
      </span>
    </div>
  );
}

/** Minimal modal dialog using <dialog>. */
export function Dialog({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(92vw,30rem)] rounded-lg border border-ink-200 p-0 shadow-xl backdrop:bg-ink-900/30">
      <div className="px-5 pt-5">
        <h2 className="text-base font-semibold text-ink-900">{title}</h2>
        <div className="mt-2 text-sm text-ink-600">{children}</div>
      </div>
      <div className="mt-5 flex justify-end gap-2 border-t border-ink-150 bg-ink-50 px-5 py-3">{footer}</div>
    </dialog>
  );
}

export function formatDate(iso: string) {
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}

export function VerdictBadge({ verdict }: { verdict: "pass" | "review" | "flagged" | null }) {
  if (!verdict) return <Badge>—</Badge>;
  if (verdict === "pass") return <Badge tone="green">QA passed</Badge>;
  if (verdict === "review") return <Badge tone="amber">Needs review</Badge>;
  return <Badge tone="red">Flagged</Badge>;
}
