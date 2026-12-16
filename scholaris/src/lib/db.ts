import "server-only";
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config";

const MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS documents (
     id TEXT PRIMARY KEY,
     title TEXT NOT NULL,
     draft_text TEXT NOT NULL DEFAULT '',
     profile_json TEXT NOT NULL,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   CREATE TABLE IF NOT EXISTS versions (
     id TEXT PRIMARY KEY,
     document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
     kind TEXT NOT NULL CHECK (kind IN ('source','edited','merged','manual','import')),
     label TEXT,
     text TEXT NOT NULL,
     run_id TEXT,
     created_at TEXT NOT NULL
   );
   CREATE INDEX IF NOT EXISTS versions_doc ON versions(document_id, created_at);
   CREATE TABLE IF NOT EXISTS edit_runs (
     id TEXT PRIMARY KEY,
     document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
     source_version_id TEXT NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
     mode TEXT NOT NULL,
     profile_json TEXT NOT NULL,
     status TEXT NOT NULL CHECK (status IN ('completed','failed')),
     edited_text TEXT,
     result_json TEXT,
     qa_json TEXT,
     analysis_json TEXT,
     verdict TEXT,
     model TEXT,
     input_tokens INTEGER,
     output_tokens INTEGER,
     duration_ms INTEGER,
     error TEXT,
     created_at TEXT NOT NULL
   );
   CREATE INDEX IF NOT EXISTS runs_doc ON edit_runs(document_id, created_at);
   CREATE INDEX IF NOT EXISTS runs_created ON edit_runs(created_at);
   CREATE TABLE IF NOT EXISTS app_settings (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL
   );`,
];

let instance: Database.Database | null = null;
let instancePath: string | null = null;

export function getDb(): Database.Database {
  const file = config.dbPath;
  if (instance && instancePath === file) return instance;
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  migrate(db);
  instance = db;
  instancePath = file;
  return db;
}

function migrate(db: Database.Database) {
  const current = db.pragma("user_version", { simple: true }) as number;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[v]);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
}

/** Test helper: close and forget the connection. */
export function closeDb() {
  instance?.close();
  instance = null;
  instancePath = null;
}
