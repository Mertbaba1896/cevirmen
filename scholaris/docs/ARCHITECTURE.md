# Scholaris — Architecture & Implementation Plan

Scholaris is a self-hosted academic writing editor. A user writes or uploads an
academic text, chooses an editing mode and a profile (language, discipline,
level, intensity, style, citation format), and receives an edited version that is
**never applied silently**: every change is shown as a reviewable hunk, an
independent quality-assurance pass checks the edit, and the user decides what
enters the document.

## 1. System architecture

```
┌──────────────────────────── Browser (Next.js client components) ───────────────────────────┐
│  Sidebar (docs, history, settings) │ Editor (textarea + undo/redo + stats) │ Config panel   │
│  Review view: hunk diff, accept/reject, QA report, assessment, structural/substantive notes │
└───────────────▲───────────────────────────────────────────────▲────────────────────────────┘
                │ JSON (CRUD)                                     │ NDJSON progress stream
┌───────────────┴──────────────── Next.js route handlers (Node runtime) ─────────────────────┐
│ proxy.ts ── optional password gate (HMAC-signed cookie)                                     │
│ /api/documents* ── documents, versions, runs (zod-validated)                                │
│ /api/edit ──────── pipeline: analyse → edit (Claude) → validate → QA (rules + Claude) → save │
│ /api/analyze ───── deterministic text analysis only                                         │
│ /api/upload ────── .txt/.md/.docx → plain text (size + type validated)                     │
│ /api/export ────── DOCX / PDF / TXT generation                                              │
└───────┬───────────────────────────────┬────────────────────────────────────────────────────┘
        │                               │ HTTPS (server-side only, key from env)
┌───────▼────────┐            ┌─────────▼──────────┐
│ SQLite (WAL)   │            │ Anthropic Messages │  editor call + independent reviewer call
│ data/*.db      │            │ API (Claude)       │  structured JSON output, streaming
└────────────────┘            └────────────────────┘
```

* **One stack** — Next.js App Router with Node route handlers. No separate Python
  service: text processing is written in TypeScript so the same code runs in the
  browser (live statistics, diff) and on the server (validation, QA).
* **Server-only AI** — the Anthropic SDK is imported only from `src/lib/ai/*`,
  which carry `import "server-only"`. Credentials come from `ANTHROPIC_API_KEY`
  (or any credential the SDK resolves); nothing is sent to the client.
* **Deterministic first, model second** — citations, quotations, numbers and
  technical terms are extracted by code *before* the model is called. They are
  sent to Claude as an explicit "protected elements" list and then verified by
  code *after* the model answers. The model's own claims about what it preserved
  are displayed but never trusted on their own.

## 2. Folder structure

```
scholaris/
  docs/ARCHITECTURE.md
  src/
    proxy.ts                     optional access gate
    app/                         pages + route handlers
      page.tsx                   dashboard
      documents/[id]/page.tsx    workspace
      history/page.tsx           writing history (all edit runs)
      settings/page.tsx          default profile, data deletion, configuration status
      login/page.tsx
      api/…                      see §4
    components/                  UI (workspace, editor, review, panels, primitives)
    lib/
      options.ts                 modes, languages, levels, intensities, styles, formats
      config.ts                  env parsing
      db.ts, repo.ts             SQLite schema, migrations, data access
      validation.ts              zod request schemas
      text/                      segmentation, stats, readability, repetition,
                                 terminology, citations/quotations/numbers, analyze
      diff/hunks.ts              change hunks, accept/reject merge
      ai/                        client, JSON schemas, prompts, editor, reviewer
      qa/                        deterministic checks + verdict
      pipeline.ts                orchestrates one edit run
      export/                    docx, pdf, txt
      upload.ts, auth.ts, ratelimit.ts, logger.ts
  tests/                         vitest unit tests + mock Anthropic server (integration)
```

## 3. Dependencies

| Purpose | Package |
|---|---|
| Framework / UI | `next` 16, `react` 19, `tailwindcss` 4 |
| Claude | `@anthropic-ai/sdk` |
| Validation | `zod` 4 |
| Persistence | `better-sqlite3` |
| Diff | `diff` (jsdiff, `diffArrays`) |
| Import | `mammoth` (.docx → text) |
| Export | `docx` (DOCX), `pdfkit` + bundled DejaVu fonts (PDF with Turkish/German glyphs) |
| Tests | `vitest` |

## 4. API communication flow

### Edit run — `POST /api/edit` (NDJSON stream)

1. **Validate** body with zod: `documentId`, `text` (1…60 000 chars), `mode`,
   `profile` (language, discipline, level, intensity, style, citationFormat).
   Rate limit per client.
2. **Snapshot** the submitted text as an immutable version (`kind = source`) unless
   identical to the latest version. Emit `{stage:"analyzing"}`.
3. **Analyse** deterministically: paragraphs, sentences, readability, repetition,
   terminology, protected elements (citations, quotations, numbers, terms).
4. **Edit** — emit `{stage:"editing"}`; call Claude (streaming) with a stable
   system prompt + mode prompt + language conventions + the profile + the
   protected-element list + the text inside `<document>` tags (declared as data,
   not instructions). Output is constrained with `output_config.format`
   (JSON schema) and re-validated with zod. One automatic retry on invalid JSON.
   Refusals, truncation (`max_tokens`) and API errors become typed errors.
5. **Quality assurance** — emit `{stage:"reviewing"}`:
   * rule checks: citations / quotations / numbers / technical terms preserved,
     length ratio (verbosity), paragraph count, readability and repetition deltas,
     language unchanged;
   * an independent Claude reviewer receives original + edited text and reports
     meaning shifts, removed arguments, unsupported claims, term replacements,
     coherence problems.
   * verdict: `pass` / `review` / `flagged` (any high-severity finding).
6. **Persist** the run (`edit_runs`) including model, tokens, timing, result, QA.
   Emit `{stage:"done", run}`.
7. The client builds change hunks (word- or sentence-level) between the source and
   the edited text. The user accepts/rejects hunks; **Apply** stores the merged
   result as a new version (`kind = merged`) — earlier versions are never modified.

### Other endpoints

| Method & path | Purpose |
|---|---|
| `GET/POST /api/documents` | list / create |
| `GET/PATCH/DELETE /api/documents/:id` | read, rename + save draft + profile, hard delete (cascade) |
| `GET/POST /api/documents/:id/versions` | version list / create manual snapshot |
| `GET /api/versions/:id` | single version text |
| `GET /api/runs`, `GET /api/runs/:id` | writing history |
| `POST /api/analyze` | deterministic analysis |
| `POST /api/upload` | file → text |
| `POST /api/export` | text → DOCX/PDF/TXT |
| `GET/PUT /api/settings` | default profile |
| `DELETE /api/settings` | delete all documents |
| `GET /api/health` | configuration status (never returns secrets) |
| `POST /api/auth/login`, `POST /api/auth/logout` | optional access gate |

## 5. Database schema (SQLite)

```sql
documents (
  id TEXT PRIMARY KEY, title TEXT NOT NULL,
  draft_text TEXT NOT NULL DEFAULT '',          -- autosaved working text
  profile_json TEXT NOT NULL,                   -- language, discipline, level, …
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL)

versions (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('source','edited','merged','manual','import')),
  label TEXT, text TEXT NOT NULL, run_id TEXT, created_at TEXT NOT NULL)

edit_runs (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  source_version_id TEXT NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  mode TEXT NOT NULL, profile_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('completed','failed')),
  edited_text TEXT, result_json TEXT, qa_json TEXT, analysis_json TEXT,
  verdict TEXT, model TEXT, input_tokens INTEGER, output_tokens INTEGER,
  duration_ms INTEGER, error TEXT, created_at TEXT NOT NULL)

app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)
```

Deleting a document removes its versions and runs (`ON DELETE CASCADE`).
Logs never contain document text.

## 6. Privacy & security

* API key only in server env; SDK only in server modules.
* Optional access password (`SCHOLARIS_ACCESS_PASSWORD`) enforced by `proxy.ts`
  with an HMAC-signed, `HttpOnly`, `SameSite=Strict` cookie. Without it the app is
  meant for local, single-user use — set it before exposing the app on a network.
* Anthropic's commercial API terms: API inputs are not used for model training by
  default. Scholaris keeps documents in a local SQLite file only.
* Upload whitelist (`.txt`, `.md`, `.docx`), 5 MB file limit, 60 000-character
  edit limit, per-client rate limit on `/api/edit`, generic error messages to the
  client with request ids, details in server logs.

## 7. Implementation stages

1. Scaffold, options, config, DB + repository, request validation.
2. Text processing library (+ unit tests).
3. Diff/hunk engine (+ unit tests).
4. Prompt system, JSON schemas, Claude editor + reviewer, rule-based QA, pipeline
   (+ tests against a local mock of the Messages API, exercising the real SDK).
5. Route handlers.
6. UI: shell, dashboard, workspace, editor, config panel, review view, history,
   settings.
7. Upload/export.
8. End-to-end check in a browser against the mock API; build.
