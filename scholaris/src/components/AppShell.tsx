"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, notifyDocsChanged } from "@/lib/client/api";
import type { DocumentSummary } from "@/lib/types";
import { cx } from "./ui";

function Icon({ d, className }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={cx("h-4 w-4 shrink-0", className)} aria-hidden>
      <path d={d} />
    </svg>
  );
}

export const ICONS = {
  home: "M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z",
  plus: "M12 5v14M5 12h14",
  doc: "M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9 13h6M9 17h6",
  history: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  menu: "M4 6h16M4 12h16M4 18h16",
  upload: "M12 16V4M7 9l5-5 5 5M4 16v4h16v-4",
  undo: "M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3",
  redo: "m15 14 5-5-5-5M20 9H9a5 5 0 0 0 0 10h3",
  trash: "M4 7h16M10 11v6M14 11v6M5 7l1 13a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-13M9 7V4h6v3",
  clipboard: "M9 4h6v3H9zM8 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2",
  check: "M5 12l5 5L20 7",
  x: "M6 6l12 12M18 6 6 18",
  download: "M12 4v12M7 11l5 5 5-5M4 20h16",
  versions: "M12 3 3 8l9 5 9-5zM3 13l9 5 9-5M3 18l9 5 9-5",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
  logout: "M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3",
};
export { Icon };

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [open, setOpen] = useState(false);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    if (pathname === "/login") return;
    api.listDocuments().then(setDocs).catch(() => {});
  }, [pathname]);

  useEffect(() => {
    load();
    window.addEventListener("scholaris:docs-changed", load);
    return () => window.removeEventListener("scholaris:docs-changed", load);
  }, [load]);
  useEffect(() => {
    api.health().then((h) => setAuthEnabled(h.authEnabled)).catch(() => {});
  }, []);
  useEffect(() => setOpen(false), [pathname]);

  if (pathname === "/login") return <>{children}</>;

  async function newDocument() {
    setCreating(true);
    try {
      const doc = await api.createDocument({ title: "Untitled document" });
      notifyDocsChanged();
      router.push(`/documents/${doc.id}`);
    } finally {
      setCreating(false);
    }
  }

  const nav = (href: string, label: string, icon: string) => (
    <Link
      href={href}
      className={cx(
        "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm",
        pathname === href ? "bg-white font-medium text-ink-900 shadow-sm ring-1 ring-ink-150" : "text-ink-600 hover:bg-ink-100 hover:text-ink-900",
      )}
    >
      <Icon d={icon} />
      {label}
    </Link>
  );

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-4 pb-4 pt-5">
        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-ink-900 font-serif text-sm font-semibold text-white">S</div>
        <div>
          <div className="text-sm font-semibold leading-none tracking-tight">Scholaris</div>
          <div className="mt-0.5 text-[11px] text-ink-400">Academic editor</div>
        </div>
      </div>
      <nav className="space-y-0.5 px-2">
        {nav("/", "Dashboard", ICONS.home)}
        <button
          onClick={newDocument}
          disabled={creating}
          className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-ink-600 hover:bg-ink-100 hover:text-ink-900"
        >
          <Icon d={ICONS.plus} />
          New document
        </button>
      </nav>
      <div className="mt-5 px-4 text-[11px] font-semibold uppercase tracking-wider text-ink-400">Recent documents</div>
      <div className="scrollbar-thin mt-1.5 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2">
        {docs.length === 0 && <p className="px-2.5 py-1 text-xs text-ink-400">No documents yet.</p>}
        {docs.slice(0, 12).map((d) => (
          <Link
            key={d.id}
            href={`/documents/${d.id}`}
            title={d.title}
            className={cx(
              "flex items-center gap-2.5 truncate rounded-md px-2.5 py-1.5 text-sm",
              pathname === `/documents/${d.id}` ? "bg-white font-medium text-ink-900 shadow-sm ring-1 ring-ink-150" : "text-ink-600 hover:bg-ink-100",
            )}
          >
            <Icon d={ICONS.doc} className="text-ink-400" />
            <span className="truncate">{d.title}</span>
          </Link>
        ))}
      </div>
      <nav className="space-y-0.5 border-t border-ink-150 px-2 py-3">
        {nav("/history", "Writing history", ICONS.history)}
        {nav("/settings", "Settings", ICONS.settings)}
        {authEnabled && (
          <button
            onClick={async () => {
              await api.logout();
              window.location.href = "/login";
            }}
            className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-ink-600 hover:bg-ink-100"
          >
            <Icon d={ICONS.logout} />
            Sign out
          </button>
        )}
      </nav>
    </div>
  );

  return (
    <div className="flex h-dvh overflow-hidden">
      <aside className="hidden w-60 shrink-0 border-r border-ink-150 bg-ink-50 md:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-ink-900/30" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-ink-150 bg-ink-50 shadow-xl">{sidebar}</aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-ink-150 bg-ink-50 px-3 md:hidden">
          <button onClick={() => setOpen(true)} className="rounded p-1.5 hover:bg-ink-100" aria-label="Open navigation">
            <Icon d={ICONS.menu} />
          </button>
          <span className="text-sm font-semibold">Scholaris</span>
        </div>
        <main className="min-h-0 flex-1 overflow-hidden bg-white">{children}</main>
      </div>
    </div>
  );
}
