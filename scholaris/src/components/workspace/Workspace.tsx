"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, downloadExport, notifyDocsChanged, streamEdit } from "@/lib/client/api";
import { MODES, type EditingProfile, type ModeId } from "@/lib/options";
import type { DocumentRecord, RunRecord, RunSummary, VersionRecord, VersionSummary } from "@/lib/types";
import { Icon, ICONS } from "../AppShell";
import { Button, cx, Dialog, Notice, Spinner } from "../ui";
import { ConfigPanel } from "./ConfigPanel";
import { Editor } from "./Editor";
import { InsightsPanel } from "./InsightsPanel";
import { ExportMenu } from "./Review";
import { Review } from "./Review";
import { useTextHistory } from "./useTextHistory";
import { Versions } from "./Versions";

type Tab = "write" | "review" | "versions";
type SaveState = "saved" | "saving" | "unsaved" | "error";

const STAGES = ["analyzing", "editing", "reviewing", "saving"] as const;

export function Workspace({ id }: { id: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const [doc, setDoc] = useState<DocumentRecord | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const history = useTextHistory("");
  const [title, setTitle] = useState("");
  const [profile, setProfile] = useState<EditingProfile | null>(null);
  const [mode, setMode] = useState<ModeId>("refine");
  const [tab, setTab] = useState<Tab>("write");
  const [save, setSave] = useState<SaveState>("saved");
  const [run, setRun] = useState<RunRecord | null>(null);
  const [running, setRunning] = useState(false);
  const [stage, setStage] = useState<{ stage: string; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [versions, setVersions] = useState<VersionSummary[]>([]);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [maxChars, setMaxChars] = useState(60000);
  const [credentialWarning, setCredentialWarning] = useState(false);
  const [showPanel, setShowPanel] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const savedText = useRef("");
  const abortRef = useRef<AbortController | null>(null);

  const refreshMeta = useCallback(async () => {
    const [v, r] = await Promise.all([api.listVersions(id), api.listRuns(id)]);
    setVersions(v);
    setRuns(r);
  }, [id]);

  // Initial load.
  useEffect(() => {
    let alive = true;
    api
      .getDocument(id)
      .then((d) => {
        if (!alive) return;
        setDoc(d);
        setTitle(d.title);
        setProfile(d.profile);
        history.reset(d.draftText);
        savedText.current = d.draftText;
      })
      .catch((e) => alive && setLoadError(e instanceof ApiError && e.status === 404 ? "This document does not exist or was deleted." : e.message));
    refreshMeta().catch(() => {});
    api.health().then((h) => {
      setMaxChars(h.maxChars);
      setCredentialWarning(!h.credentialConfigured);
    }).catch(() => {});
    return () => {
      alive = false;
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Open a run from ?run=…
  const runParam = search.get("run");
  const docLoaded = doc !== null;
  const openedRun = useRef<string | null>(null);
  useEffect(() => {
    if (!runParam) {
      openedRun.current = null;
      return;
    }
    if (!docLoaded || openedRun.current === runParam) return;
    openedRun.current = runParam;
    api.getRun(runParam).then((r) => {
      if (r.documentId === id && r.status === "completed") {
        setRun(r);
        setTab("review");
      }
    }).catch(() => {});
  }, [runParam, docLoaded, id]);

  // Autosave draft text.
  const text = history.text;
  useEffect(() => {
    if (!doc || text === savedText.current) return;
    setSave("unsaved");
    const t = setTimeout(async () => {
      setSave("saving");
      try {
        await api.updateDocument(id, { draftText: text });
        savedText.current = text;
        setSave("saved");
      } catch {
        setSave("error");
      }
    }, 800);
    return () => clearTimeout(t);
  }, [text, doc, id]);

  // Warn before leaving with unsaved text.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (save === "unsaved" || save === "saving" || running) e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [save, running]);

  async function updateProfile(p: EditingProfile) {
    setProfile(p);
    try {
      await api.updateDocument(id, { profile: p });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function commitTitle() {
    const t = title.trim() || "Untitled document";
    setTitle(t);
    if (doc && t !== doc.title) {
      const d = await api.updateDocument(id, { title: t });
      setDoc(d);
      notifyDocsChanged();
    }
  }

  async function startEdit() {
    if (!profile) return;
    setError(null);
    setNotice(null);
    setRunning(true);
    setStage({ stage: "analyzing", message: "Starting…" });
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const r = await streamEdit({ documentId: id, text, mode, profile }, (e) => e.type === "stage" && setStage(e), ctrl.signal);
      setRun(r);
      setTab("review");
      openedRun.current = r.id;
      router.replace(`/documents/${id}?run=${r.id}`, { scroll: false });
      refreshMeta().catch(() => {});
      notifyDocsChanged();
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
      refreshMeta().catch(() => {});
    } finally {
      setRunning(false);
      setStage(null);
    }
  }

  async function applyReview(merged: string, summary: { accepted: number; total: number }) {
    if (!run) return;
    try {
      if (text !== run.sourceText && text.trim()) {
        await api.createVersion(id, { text, kind: "manual", label: "Draft before applying review" });
      }
      const res = await api.createVersion(id, { text: merged, kind: "merged", runId: run.id, label: `Applied ${summary.accepted}/${summary.total} changes (${MODES.find((m) => m.id === run.mode)?.label})` });
      savedText.current = merged;
      history.set(merged, "replace");
      setDoc(res.document);
      setTab("write");
      setRun(null);
      router.replace(`/documents/${id}`, { scroll: false });
      setNotice(`Applied ${summary.accepted} of ${summary.total} changes. The result is saved as a new version; earlier versions are unchanged.`);
      await refreshMeta();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function restoreVersion(v: VersionRecord) {
    if (text.trim() && text !== v.text) await api.createVersion(id, { text, kind: "manual", label: "Draft before restoring a version" });
    const res = await api.createVersion(id, { text: v.text, kind: "manual", label: `Restored version from ${new Date(v.createdAt).toLocaleString()}` });
    savedText.current = v.text;
    history.set(v.text, "replace");
    setDoc(res.document);
    setTab("write");
    setNotice("Version restored into the editor. Use Undo to go back.");
    await refreshMeta();
  }

  async function upload(file: File) {
    setError(null);
    try {
      const res = await api.upload(file);
      if (text.trim()) await api.createVersion(id, { text, kind: "manual", label: "Draft before upload" });
      history.set(res.text, "replace");
      await api.createVersion(id, { text: res.text, kind: "import", label: `Imported ${file.name}` });
      if (!doc?.title || doc.title === "Untitled document") {
        setTitle(res.title);
        const d = await api.updateDocument(id, { title: res.title, draftText: res.text });
        savedText.current = res.text;
        setDoc(d);
      }
      notifyDocsChanged();
      await refreshMeta();
      setNotice(`Imported “${file.name}”. Paragraph structure${res.format === "docx" ? ", headings and lists were" : " was"} kept; other formatting is not carried over.`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function exportText(t: string, format: "docx" | "pdf" | "txt", name = title) {
    try {
      await downloadExport(name, t, format, profile?.language ?? "en");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (loadError) {
    return (
      <div className="p-8">
        <Notice tone="error">{loadError}</Notice>
        <Button className="mt-4" onClick={() => router.push("/")}>Back to dashboard</Button>
      </div>
    );
  }
  if (!doc || !profile) {
    return (
      <div className="flex items-center gap-2 p-8 text-sm text-ink-500">
        <Spinner /> Loading document…
      </div>
    );
  }

  const disabledReason = !text.trim() ? "Add some text first." : text.length > maxChars ? `Text exceeds ${maxChars.toLocaleString()} characters.` : null;
  const stageIndex = stage ? STAGES.indexOf(stage.stage as (typeof STAGES)[number]) : -1;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-ink-150 px-4 py-2.5">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          maxLength={200}
          className="min-w-0 flex-1 truncate rounded px-1.5 py-0.5 text-base font-semibold tracking-tight text-ink-900 hover:bg-ink-50 focus:bg-ink-50 focus:outline-none sm:max-w-md"
          aria-label="Document title"
        />
        <span className={cx("text-xs", save === "error" ? "text-red-600" : "text-ink-400")} aria-live="polite">
          {save === "saved" ? "Saved" : save === "saving" ? "Saving…" : save === "unsaved" ? "Unsaved changes" : "Save failed — retrying on next change"}
        </span>
        <nav className="flex rounded-md border border-ink-200 bg-ink-50 p-0.5" aria-label="Workspace view">
          {(["write", "review", "versions"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              disabled={t === "review" && !run}
              className={cx(
                "rounded px-2.5 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40",
                tab === t ? "bg-white text-ink-900 shadow-sm ring-1 ring-ink-150" : "text-ink-500 hover:text-ink-800",
              )}
            >
              {t === "write" ? "Write" : t === "review" ? "Review" : `Versions (${versions.length})`}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          {tab === "write" && <ExportMenu onExport={(f) => exportText(text, f)} />}
          {tab === "write" && (
            <Button size="sm" variant="ghost" className="lg:hidden" onClick={() => setShowPanel((s) => !s)}>
              {showPanel ? "Hide settings" : "Edit settings"}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)} title="Delete document" aria-label="Delete document">
            <Icon d={ICONS.trash} />
          </Button>
        </div>
      </header>

      {(error || notice || credentialWarning || running) && (
        <div className="space-y-2 border-b border-ink-150 px-4 py-2">
          {credentialWarning && (
            <Notice tone="warn">
              No <code>ANTHROPIC_API_KEY</code> is set on the server. Editing will fail unless the server has another Claude credential configured.
            </Notice>
          )}
          {error && (
            <Notice tone="error" onClose={() => setError(null)}>
              {error}
            </Notice>
          )}
          {notice && (
            <Notice tone="success" onClose={() => setNotice(null)}>
              {notice}
            </Notice>
          )}
          {running && stage && (
            <div className="rounded-md border border-ink-150 bg-ink-50 px-3 py-2">
              <div className="flex items-center gap-2 text-sm text-ink-700">
                <Spinner className="text-accent-600" />
                <span className="font-medium">{stage.message}</span>
                <Button size="sm" variant="ghost" className="ml-auto" onClick={() => abortRef.current?.abort()}>
                  Stop waiting
                </Button>
              </div>
              <ol className="mt-2 flex gap-1" aria-label="Progress">
                {STAGES.map((s, i) => (
                  <li key={s} className="flex-1">
                    <div className={cx("relative h-1 overflow-hidden rounded-full", i < stageIndex ? "bg-accent-500" : "bg-ink-150", i === stageIndex && "progress-indeterminate")} />
                    <span className={cx("mt-1 block text-[10px] capitalize", i <= stageIndex ? "text-ink-700" : "text-ink-400")}>{s}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-1 text-[11px] text-ink-500">Long texts can take a few minutes. The result is saved even if you leave this page.</p>
            </div>
          )}
        </div>
      )}

      <div className="min-h-0 flex-1">
        {tab === "review" && run ? (
          <Review
            key={run.id}
            run={run}
            currentDraft={text}
            onApply={applyReview}
            onClose={() => {
              setTab("write");
              router.replace(`/documents/${id}`, { scroll: false });
            }}
            onExport={(t, f) => exportText(t, f, `${title} (edited)`)}
          />
        ) : tab === "versions" ? (
          <Versions
            versions={versions}
            runs={runs}
            currentDraft={text}
            language={profile.language}
            onRestore={restoreVersion}
            onOpenRun={(rid) => router.replace(`/documents/${id}?run=${rid}`, { scroll: false })}
            onSnapshot={async () => {
              await api.createVersion(id, { text, kind: "manual" });
              await refreshMeta();
              setNotice("Snapshot saved.");
            }}
            onExport={(name, t, f) => exportText(t, f, `${title} – ${name}`)}
          />
        ) : (
          <div className="flex h-full min-h-0">
            <div className={cx("min-w-0 flex-1", showPanel && "hidden lg:block")}>
              <Editor
                text={text}
                onType={(t) => history.set(t, "typing")}
                onReplace={(t) => history.set(t, "replace")}
                onUndo={history.undo}
                onRedo={history.redo}
                canUndo={history.canUndo}
                canRedo={history.canRedo}
                onUpload={upload}
                maxChars={maxChars}
                readOnly={running}
              />
            </div>
            <aside className={cx("scrollbar-thin w-full shrink-0 overflow-y-auto border-l border-ink-150 bg-ink-50/60 lg:block lg:w-80", showPanel ? "block" : "hidden")}>
              <ConfigPanel profile={profile} onProfile={updateProfile} mode={mode} onMode={setMode} onRun={startEdit} running={running} disabledReason={disabledReason} />
              <InsightsPanel text={text} language={profile.language} glossary={profile.glossary} />
            </aside>
          </div>
        )}
      </div>

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete this document?"
        footer={
          <>
            <Button onClick={() => setConfirmDelete(false)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={async () => {
                await api.deleteDocument(id);
                notifyDocsChanged();
                router.push("/");
              }}
            >
              Delete permanently
            </Button>
          </>
        }
      >
        “{title}” is permanently deleted from this server, with all {versions.length} versions and {runs.length} edit runs. This cannot be undone.
      </Dialog>
    </div>
  );
}
