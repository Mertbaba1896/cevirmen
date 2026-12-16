import "server-only";
import { randomUUID } from "node:crypto";
import { getDb } from "./db";
import { DEFAULT_PROFILE, type EditingProfile, type ModeId } from "./options";
import { words } from "./text/segment";
import type {
  DocumentRecord, DocumentSummary, QaReport, RunRecord, RunSummary, Verdict, VersionKind, VersionRecord, VersionSummary,
} from "./types";
import type { EditResult } from "./ai/schemas";
import type { TextAnalysis } from "./text/analyze";
import { ProfileSchema } from "./validation";

const now = () => new Date().toISOString();

function parseProfile(json: string | null): EditingProfile {
  try {
    const parsed = ProfileSchema.safeParse(JSON.parse(json ?? "{}"));
    return parsed.success ? parsed.data : { ...DEFAULT_PROFILE };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

function parseJson<T>(json: string | null): T | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

// ---------- settings ----------

export function getDefaultProfile(): EditingProfile {
  const row = getDb().prepare("SELECT value FROM app_settings WHERE key = 'default_profile'").get() as { value: string } | undefined;
  return row ? parseProfile(row.value) : { ...DEFAULT_PROFILE };
}

export function setDefaultProfile(profile: EditingProfile) {
  getDb()
    .prepare("INSERT INTO app_settings (key, value) VALUES ('default_profile', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(JSON.stringify(profile));
}

// ---------- documents ----------

type DocRow = { id: string; title: string; draft_text: string; profile_json: string; created_at: string; updated_at: string };

function toDocument(r: DocRow): DocumentRecord {
  return { id: r.id, title: r.title, draftText: r.draft_text, profile: parseProfile(r.profile_json), createdAt: r.created_at, updatedAt: r.updated_at };
}

export function listDocuments(): DocumentSummary[] {
  const rows = getDb()
    .prepare(
      `SELECT d.id, d.title, d.draft_text, d.created_at, d.updated_at,
              (SELECT COUNT(*) FROM edit_runs r WHERE r.document_id = d.id) AS run_count
         FROM documents d ORDER BY d.updated_at DESC`,
    )
    .all() as (DocRow & { run_count: number })[];
  return rows.map((r) => ({
    id: r.id, title: r.title, wordCount: words(r.draft_text).length, createdAt: r.created_at, updatedAt: r.updated_at, runCount: r.run_count,
  }));
}

export function createDocument(input: { title: string; text?: string; profile?: EditingProfile }): DocumentRecord {
  const id = randomUUID();
  const ts = now();
  const profile = input.profile ?? getDefaultProfile();
  const db = getDb();
  db.transaction(() => {
    db.prepare("INSERT INTO documents (id, title, draft_text, profile_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run(
      id, input.title, input.text ?? "", JSON.stringify(profile), ts, ts,
    );
    if (input.text?.trim()) insertVersion(id, "import", input.text, "Initial text", null);
  })();
  return getDocument(id)!;
}

export function getDocument(id: string): DocumentRecord | null {
  const row = getDb().prepare("SELECT * FROM documents WHERE id = ?").get(id) as DocRow | undefined;
  return row ? toDocument(row) : null;
}

export function updateDocument(id: string, patch: { title?: string; draftText?: string; profile?: EditingProfile }): DocumentRecord | null {
  const doc = getDocument(id);
  if (!doc) return null;
  getDb()
    .prepare("UPDATE documents SET title = ?, draft_text = ?, profile_json = ?, updated_at = ? WHERE id = ?")
    .run(patch.title ?? doc.title, patch.draftText ?? doc.draftText, JSON.stringify(patch.profile ?? doc.profile), now(), id);
  return getDocument(id);
}

export function deleteDocument(id: string): boolean {
  return getDb().prepare("DELETE FROM documents WHERE id = ?").run(id).changes > 0;
}

export function deleteAllDocuments(): number {
  const db = getDb();
  const n = db.prepare("DELETE FROM documents").run().changes;
  db.exec("VACUUM");
  return n;
}

// ---------- versions ----------

type VersionRow = { id: string; document_id: string; kind: VersionKind; label: string | null; text: string; run_id: string | null; created_at: string };

function toVersion(r: VersionRow): VersionRecord {
  return { id: r.id, documentId: r.document_id, kind: r.kind, label: r.label, runId: r.run_id, text: r.text, wordCount: words(r.text).length, createdAt: r.created_at };
}

export function insertVersion(documentId: string, kind: VersionKind, text: string, label: string | null, runId: string | null): VersionRecord {
  const id = randomUUID();
  getDb()
    .prepare("INSERT INTO versions (id, document_id, kind, label, text, run_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(id, documentId, kind, label, text, runId, now());
  return getVersion(id)!;
}

export function getVersion(id: string): VersionRecord | null {
  const row = getDb().prepare("SELECT * FROM versions WHERE id = ?").get(id) as VersionRow | undefined;
  return row ? toVersion(row) : null;
}

export function listVersions(documentId: string): VersionSummary[] {
  const rows = getDb().prepare("SELECT * FROM versions WHERE document_id = ? ORDER BY created_at DESC, rowid DESC").all(documentId) as VersionRow[];
  return rows.map((r) => {
    const { text: _text, ...summary } = toVersion(r);
    return summary;
  });
}

/** Returns the latest version if its text is identical, otherwise snapshots a new one. */
export function snapshotSource(documentId: string, text: string): VersionRecord {
  const latest = getDb()
    .prepare("SELECT * FROM versions WHERE document_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1")
    .get(documentId) as VersionRow | undefined;
  if (latest && latest.text === text) return toVersion(latest);
  return insertVersion(documentId, "source", text, "Submitted for editing", null);
}

// ---------- edit runs ----------

type RunRow = {
  id: string; document_id: string; source_version_id: string; mode: ModeId; profile_json: string; status: "completed" | "failed";
  edited_text: string | null; result_json: string | null; qa_json: string | null; analysis_json: string | null; verdict: Verdict | null;
  model: string | null; input_tokens: number | null; output_tokens: number | null; duration_ms: number | null; error: string | null;
  created_at: string; title?: string; source_text?: string;
};

export interface NewRun {
  documentId: string;
  sourceVersionId: string;
  mode: ModeId;
  profile: EditingProfile;
  status: "completed" | "failed";
  editedText?: string | null;
  result?: EditResult | null;
  qa?: QaReport | null;
  analysis?: TextAnalysis | null;
  verdict?: Verdict | null;
  model?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  durationMs?: number | null;
  error?: string | null;
}

export function insertRun(run: NewRun): RunRecord {
  const id = randomUUID();
  getDb()
    .prepare(
      `INSERT INTO edit_runs (id, document_id, source_version_id, mode, profile_json, status, edited_text, result_json, qa_json,
        analysis_json, verdict, model, input_tokens, output_tokens, duration_ms, error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id, run.documentId, run.sourceVersionId, run.mode, JSON.stringify(run.profile), run.status, run.editedText ?? null,
      run.result ? JSON.stringify(run.result) : null, run.qa ? JSON.stringify(run.qa) : null,
      run.analysis ? JSON.stringify(run.analysis) : null, run.verdict ?? null, run.model ?? null, run.inputTokens ?? null,
      run.outputTokens ?? null, run.durationMs ?? null, run.error ?? null, now(),
    );
  return getRun(id)!;
}

function toRunSummary(r: RunRow): RunSummary {
  return {
    id: r.id, documentId: r.document_id, documentTitle: r.title ?? "", mode: r.mode, status: r.status, verdict: r.verdict,
    model: r.model, durationMs: r.duration_ms, createdAt: r.created_at, error: r.error,
  };
}

export function getRun(id: string): RunRecord | null {
  const r = getDb()
    .prepare(
      `SELECT r.*, d.title AS title, v.text AS source_text FROM edit_runs r
         JOIN documents d ON d.id = r.document_id JOIN versions v ON v.id = r.source_version_id WHERE r.id = ?`,
    )
    .get(id) as RunRow | undefined;
  if (!r) return null;
  return {
    ...toRunSummary(r),
    sourceVersionId: r.source_version_id,
    sourceText: r.source_text ?? "",
    profile: parseProfile(r.profile_json),
    editedText: r.edited_text,
    result: parseJson<EditResult>(r.result_json),
    qa: parseJson<QaReport>(r.qa_json),
    analysis: parseJson<TextAnalysis>(r.analysis_json),
    inputTokens: r.input_tokens,
    outputTokens: r.output_tokens,
  };
}

export function listRuns(documentId?: string, limit = 200): RunSummary[] {
  const sql = `SELECT r.id, r.document_id, r.mode, r.status, r.verdict, r.model, r.duration_ms, r.created_at, r.error, d.title AS title
                 FROM edit_runs r JOIN documents d ON d.id = r.document_id
                 ${documentId ? "WHERE r.document_id = ?" : ""} ORDER BY r.created_at DESC LIMIT ?`;
  const rows = (documentId ? getDb().prepare(sql).all(documentId, limit) : getDb().prepare(sql).all(limit)) as RunRow[];
  return rows.map(toRunSummary);
}
