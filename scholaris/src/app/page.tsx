"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon, ICONS } from "@/components/AppShell";
import { Badge, Button, Dialog, formatDate, Notice, Spinner, VerdictBadge } from "@/components/ui";
import { api, notifyDocsChanged } from "@/lib/client/api";
import { MODES } from "@/lib/options";
import type { DocumentSummary, RunSummary } from "@/lib/types";

export default function Dashboard() {
  const router = useRouter();
  const [docs, setDocs] = useState<DocumentSummary[] | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [health, setHealth] = useState<{ credentialConfigured: boolean; model: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleting, setDeleting] = useState<DocumentSummary | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = () => {
    api.listDocuments().then(setDocs).catch((e) => setError(e.message));
    api.listRuns().then(setRuns).catch(() => {});
  };
  useEffect(() => {
    load();
    api.health().then(setHealth).catch(() => {});
  }, []);

  async function create(title = "Untitled document", text?: string) {
    setBusy(true);
    try {
      const d = await api.createDocument({ title, text });
      notifyDocsChanged();
      router.push(`/documents/${d.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function uploadNew(file: File) {
    setBusy(true);
    setError(null);
    try {
      const res = await api.upload(file);
      await create(res.title, res.text);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="scrollbar-thin h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl px-5 py-8 md:px-8 md:py-10">
        <h1 className="font-serif text-3xl font-semibold tracking-tight text-ink-900">Your writing desk</h1>
        <p className="mt-1.5 max-w-2xl text-sm text-ink-500">
          Edit academic texts with Claude while keeping your arguments, terminology, citations and voice intact. Every change is shown for review; nothing is applied without your decision.
        </p>

        {health && !health.credentialConfigured && (
          <div className="mt-5">
            <Notice tone="warn">
              The server has no <code>ANTHROPIC_API_KEY</code>. Documents, analysis and export work, but editing with Claude needs a key in the server environment (see README).
            </Notice>
          </div>
        )}
        {error && (
          <div className="mt-5">
            <Notice tone="error" onClose={() => setError(null)}>{error}</Notice>
          </div>
        )}

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <button onClick={() => create()} disabled={busy} className="group rounded-lg border border-ink-150 bg-white p-4 text-left transition hover:border-ink-300 hover:shadow-sm">
            <Icon d={ICONS.plus} className="h-5 w-5 text-ink-500 group-hover:text-ink-900" />
            <div className="mt-2 text-sm font-medium text-ink-900">New document</div>
            <div className="text-xs text-ink-500">Write or paste text into an empty document.</div>
          </button>
          <button onClick={() => fileRef.current?.click()} disabled={busy} className="group rounded-lg border border-ink-150 bg-white p-4 text-left transition hover:border-ink-300 hover:shadow-sm">
            {busy ? <Spinner className="h-5 w-5" /> : <Icon d={ICONS.upload} className="h-5 w-5 text-ink-500 group-hover:text-ink-900" />}
            <div className="mt-2 text-sm font-medium text-ink-900">Upload a document</div>
            <div className="text-xs text-ink-500">.docx, .txt or .md — paragraphs, headings and lists are kept.</div>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".txt,.md,.docx"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) uploadNew(f);
            }}
          />
        </div>

        <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_20rem]">
          <section>
            <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-ink-500">Documents</h2>
            {docs === null ? (
              <div className="flex items-center gap-2 text-sm text-ink-500"><Spinner /> Loading…</div>
            ) : docs.length === 0 ? (
              <p className="rounded-lg border border-dashed border-ink-200 p-6 text-center text-sm text-ink-500">No documents yet. Create or upload one to begin.</p>
            ) : (
              <ul className="divide-y divide-ink-150 rounded-lg border border-ink-150 bg-white">
                {docs.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                    <Icon d={ICONS.doc} className="text-ink-400" />
                    <div className="min-w-0 flex-1">
                      {renaming === d.id ? (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const t = renameValue.trim();
                            if (t) await api.updateDocument(d.id, { title: t });
                            setRenaming(null);
                            load();
                            notifyDocsChanged();
                          }}
                        >
                          <input
                            autoFocus
                            value={renameValue}
                            maxLength={200}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onBlur={() => setRenaming(null)}
                            className="h-7 w-full rounded border border-accent-500 px-2 text-sm focus:outline-none"
                            aria-label="New title"
                          />
                        </form>
                      ) : (
                        <Link href={`/documents/${d.id}`} className="block truncate text-sm font-medium text-ink-900 hover:underline">
                          {d.title}
                        </Link>
                      )}
                      <div className="text-xs text-ink-500">
                        {d.wordCount.toLocaleString()} words · {d.runCount} edit{d.runCount === 1 ? "" : "s"} · updated {formatDate(d.updatedAt)}
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onMouseDown={(e) => e.preventDefault()} onClick={() => { setRenaming(d.id); setRenameValue(d.title); }}>
                      Rename
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setDeleting(d)} aria-label={`Delete ${d.title}`}>
                      <Icon d={ICONS.trash} />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-ink-500">Recent edits</h2>
              <Link href="/history" className="text-xs text-ink-500 hover:text-ink-900">All →</Link>
            </div>
            {runs.length === 0 ? (
              <p className="text-sm text-ink-500">No edits yet.</p>
            ) : (
              <ul className="space-y-2">
                {runs.slice(0, 6).map((r) => (
                  <li key={r.id}>
                    <Link href={r.status === "completed" ? `/documents/${r.documentId}?run=${r.id}` : `/documents/${r.documentId}`} className="block rounded-md border border-ink-150 bg-white px-3 py-2 hover:border-ink-300">
                      <div className="flex items-center gap-1.5">
                        <Badge tone="blue">{MODES.find((m) => m.id === r.mode)?.letter}</Badge>
                        <span className="truncate text-sm text-ink-800">{r.documentTitle}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-ink-500">
                        {r.status === "failed" ? <Badge tone="red">failed</Badge> : <VerdictBadge verdict={r.verdict} />}
                        <span>{formatDate(r.createdAt)}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
      <Dialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete document?"
        footer={
          <>
            <Button onClick={() => setDeleting(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (deleting) await api.deleteDocument(deleting.id);
                setDeleting(null);
                load();
                notifyDocsChanged();
              }}
            >
              Delete permanently
            </Button>
          </>
        }
      >
        “{deleting?.title}” and all of its versions and edit runs will be permanently deleted from this server.
      </Dialog>
    </div>
  );
}
