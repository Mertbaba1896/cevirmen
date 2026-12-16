# Scholaris

An academic writing editor built on Claude. Scholaris edits academic texts in
English, Turkish and German while keeping their meaning, arguments, terminology,
citations, quotations and authorial voice intact. Every change is shown for review,
an independent quality check runs after each edit, and nothing reaches your
document until you accept it.

Architecture, API flow and database schema: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Features

- **Five editing modes:** A Academic Refinement · B Natural Academic Expression ·
  C Structural Editing · D Academic Proofreading · E Deep Academic Review (language
  edits kept separate from substantive recommendations, which are never applied to the text).
- **Editing profile:** language, subject area, academic level, intensity, writing
  style, citation format, and a list of protected terms.
- **Protected elements:** citations (author–date, narrative, numeric, footnote
  markers, DOIs, URLs), quotations, numbers and technical terms are extracted by
  code, sent to Claude as an explicit preservation list, and verified afterwards.
- **Quality assurance:** rule checks (citations, quotations, numbers, terms, length,
  paragraph count, readability, repetition, language) plus an independent Claude
  reviewer that looks for meaning changes, removed arguments, unsupported claims,
  changed hedging and replaced terminology. Each run gets a verdict:
  *passed*, *needs review* or *flagged*.
- **Comparison:** inline, side-by-side and final views; phrase- or sentence-level
  change grouping; accept/reject each change, accept all, restore original; keyboard
  shortcuts.
- **Documents:** autosaved drafts, rename, delete, immutable version history with
  any-to-any comparison and restore, writing history of all edit runs.
- **Import/export:** upload `.docx`, `.txt`, `.md`; export DOCX, PDF (embedded
  DejaVu fonts for Turkish and German characters) and TXT. Paragraphs, `# `
  headings and `- ` list items are kept; other formatting (fonts, tables, footnote
  layout) is not.
- **Live text insights** in the editor: readability (Flesch / Amstad / Ateşman),
  repetition, formulaic connectors, terminology consistency, acronym definitions,
  mixed British/American spelling.

## Requirements

- Node.js 20.9 or later (developed on Node 22)
- A Claude API key from the [Claude Console](https://platform.claude.com/)

## Setup

```bash
cd scholaris
npm install
cp .env.example .env.local     # then set ANTHROPIC_API_KEY
npm run build
npm start                      # http://localhost:3000
```

For development: `npm run dev`.

### Configuration (`.env.local`)

| Variable | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | Claude API key. Read only on the server. |
| `SCHOLARIS_MODEL` | `claude-opus-5-5` | Model for editing. Needs a model with adaptive thinking and structured outputs (Claude 4.6 or later). |
| `SCHOLARIS_REVIEW_MODEL` | same as above | Model for the independent quality review. |
| `SCHOLARIS_SERVER_FALLBACKS` | `true` | Server-side refusal fallback (Anthropic API only). Set `false` when using Bedrock, Vertex, Foundry or a proxy that does not support it. |
| `SCHOLARIS_ACCESS_PASSWORD` | — | If set, the whole app requires this password. **Set it before exposing the app on any network.** |
| `SCHOLARIS_SESSION_SECRET` | — | Required with a password: at least 32 random characters, used to sign the session cookie. |
| `SCHOLARIS_DB_PATH` | `./data/scholaris.db` | SQLite database file. |
| `SCHOLARIS_MAX_CHARS` | `60000` | Character limit per edit (~9,000 words). |
| `SCHOLARIS_EDITS_PER_MINUTE` | `6` | Rate limit per client for edit requests. |
| `SCHOLARIS_MAX_UPLOAD_BYTES` | `5242880` | Upload size limit. |

The session cookie is marked `Secure` in production; serve the app over HTTPS
(or set `SCHOLARIS_INSECURE_COOKIE=true` for a plain-HTTP intranet test).

## Tests

```bash
npm test         # unit + integration tests (vitest)
npm run lint     # type check
```

The integration tests run the real edit pipeline — the actual Anthropic SDK,
streaming, structured-output parsing, validation, retries, error mapping, QA and
persistence — against a local stand-in for the Messages API
(`tests/mock-anthropic.mjs`). `tests/e2e-mock-server.mjs` runs that stand-in on a
port so the whole app can be clicked through without an API key:

```bash
node tests/e2e-mock-server.mjs 4010 &
ANTHROPIC_BASE_URL=http://127.0.0.1:4010 ANTHROPIC_API_KEY=test npm start
```

The stand-in returns canned, rule-based edits; it says nothing about the quality of
Claude's real edits.

## Privacy

- Documents are stored only in the local SQLite file. Deleting a document removes
  its versions and edit runs; *Settings → Delete all documents* wipes everything.
- Text is sent to the Anthropic API only when an edit is started. Under Anthropic's
  commercial terms, API data is not used for model training by default.
- Logs contain identifiers, sizes, timings and error classes — never document text.

## Known limitations

- Single workspace: there are no user accounts; the optional password protects the
  whole instance.
- Texts above the per-edit limit must be split manually (e.g. one chapter per
  document); there is no automatic chunking yet.
- PDF upload is not supported (export is).
- The rate limiter is in-memory, so it applies per server process.
- Citation, term and language detection are heuristic. They catch common formats
  (APA, MLA, Chicago author–date, Harvard, IEEE/Vancouver numeric, German and
  Turkish author–year forms); unusual formats may be missed, which is why the
  independent reviewer also checks citations.
