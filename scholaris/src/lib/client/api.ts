"use client";
import type { EditingProfile, LanguageId, ModeId } from "../options";
import type { DocumentRecord, DocumentSummary, EditStreamEvent, RunRecord, RunSummary, VersionRecord, VersionSummary } from "../types";

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { ...(init?.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}), ...init?.headers } });
  } catch {
    throw new ApiError("Network error — is the server running?", 0, "network");
  }
  if (res.status === 401 && typeof window !== "undefined" && !url.startsWith("/api/auth/")) {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status, data.code);
  return data as T;
}

export const api = {
  health: () =>
    request<{ credentialConfigured: boolean; model: string; reviewModel: string; serverFallbacks: boolean; maxChars: number; maxUploadBytes: number; authEnabled: boolean }>(
      "/api/health",
    ),
  listDocuments: () => request<{ documents: DocumentSummary[] }>("/api/documents").then((r) => r.documents),
  createDocument: (body: { title?: string; text?: string; profile?: EditingProfile }) =>
    request<{ document: DocumentRecord }>("/api/documents", { method: "POST", body: JSON.stringify(body) }).then((r) => r.document),
  getDocument: (id: string) => request<{ document: DocumentRecord }>(`/api/documents/${id}`).then((r) => r.document),
  updateDocument: (id: string, patch: { title?: string; draftText?: string; profile?: EditingProfile }) =>
    request<{ document: DocumentRecord }>(`/api/documents/${id}`, { method: "PATCH", body: JSON.stringify(patch) }).then((r) => r.document),
  deleteDocument: (id: string) => request<{ deleted: boolean }>(`/api/documents/${id}`, { method: "DELETE" }),
  listVersions: (id: string) => request<{ versions: VersionSummary[] }>(`/api/documents/${id}/versions`).then((r) => r.versions),
  getVersion: (id: string) => request<{ version: VersionRecord }>(`/api/versions/${id}`).then((r) => r.version),
  createVersion: (docId: string, body: { text: string; kind: "manual" | "merged" | "import"; label?: string; runId?: string }) =>
    request<{ version: VersionRecord; document: DocumentRecord }>(`/api/documents/${docId}/versions`, { method: "POST", body: JSON.stringify(body) }),
  listRuns: (docId?: string) => request<{ runs: RunSummary[] }>(docId ? `/api/documents/${docId}/runs` : "/api/runs").then((r) => r.runs),
  getRun: (id: string) => request<{ run: RunRecord }>(`/api/runs/${id}`).then((r) => r.run),
  getSettings: () => request<{ defaultProfile: EditingProfile }>("/api/settings").then((r) => r.defaultProfile),
  putSettings: (p: EditingProfile) => request<{ defaultProfile: EditingProfile }>("/api/settings", { method: "PUT", body: JSON.stringify(p) }),
  deleteAll: () => request<{ deleted: number }>("/api/settings?confirm=delete-all", { method: "DELETE" }),
  upload: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{ title: string; text: string; format: string }>("/api/upload", { method: "POST", body: form });
  },
  login: (password: string) => request<{ ok: boolean }>("/api/auth/login", { method: "POST", body: JSON.stringify({ password }) }),
  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
};

/** Streams an edit run; resolves with the finished run or rejects with ApiError. */
export async function streamEdit(
  body: { documentId: string; text: string; mode: ModeId; profile: EditingProfile },
  onEvent: (e: EditStreamEvent) => void,
  signal?: AbortSignal,
): Promise<RunRecord> {
  let res: Response;
  try {
    res = await fetch("/api/edit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  } catch {
    throw new ApiError("Network error — the request did not reach the server.", 0, "network");
  }
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status, data.code);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished: RunRecord | null = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      const event = JSON.parse(line) as EditStreamEvent;
      onEvent(event);
      if (event.type === "done") finished = event.run;
      if (event.type === "error") throw new ApiError(`${event.message} (ref ${event.requestId.slice(0, 8)})`, 502, event.code);
    }
    if (done) break;
  }
  if (!finished) throw new ApiError("The connection closed before the edit finished. Check Writing history — the run may still have been saved.", 0, "incomplete");
  return finished;
}

/**
 * Downloads an export. The request is validated with fetch first so errors can be
 * shown; the file itself is then fetched by a form POST into a hidden frame, so the
 * browser names it from the server's UTF-8 Content-Disposition (blob downloads lose
 * non-ASCII file names in some browsers).
 */
export async function downloadExport(title: string, text: string, format: "docx" | "pdf" | "txt", language: LanguageId) {
  const payload = { title: title.slice(0, 200), text, format, language };
  const res = await fetch("/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error ?? "Export failed", res.status);
  }
  await res.body?.cancel();
  const frameName = "scholaris-download";
  let frame = document.querySelector<HTMLIFrameElement>(`iframe[name="${frameName}"]`);
  if (!frame) {
    frame = document.createElement("iframe");
    frame.name = frameName;
    frame.style.display = "none";
    document.body.appendChild(frame);
  }
  const form = document.createElement("form");
  form.method = "POST";
  form.action = "/api/export";
  form.target = frameName;
  form.enctype = "application/x-www-form-urlencoded";
  for (const [k, v] of Object.entries(payload)) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = k;
    input.value = v;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
  form.remove();
}

export function notifyDocsChanged() {
  window.dispatchEvent(new Event("scholaris:docs-changed"));
}
