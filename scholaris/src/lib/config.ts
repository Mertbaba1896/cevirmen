import "server-only";
import path from "node:path";

function int(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function bool(name: string, fallback: boolean): boolean {
  const raw = process.env[name]?.trim().toLowerCase();
  if (!raw) return fallback;
  return raw === "1" || raw === "true" || raw === "yes";
}

export const config = {
  get model() {
    return process.env.SCHOLARIS_MODEL?.trim() || "claude-opus-5-5";
  },
  get reviewModel() {
    return process.env.SCHOLARIS_REVIEW_MODEL?.trim() || this.model;
  },
  get serverFallbacks() {
    return bool("SCHOLARIS_SERVER_FALLBACKS", true);
  },
  get dbPath() {
    return path.resolve(/*turbopackIgnore: true*/ process.env.SCHOLARIS_DB_PATH?.trim() || "./data/scholaris.db");
  },
  get maxChars() {
    return int("SCHOLARIS_MAX_CHARS", 60000, 1000, 200000);
  },
  get editsPerMinute() {
    return int("SCHOLARIS_EDITS_PER_MINUTE", 6, 1, 120);
  },
  get maxUploadBytes() {
    return int("SCHOLARIS_MAX_UPLOAD_BYTES", 5 * 1024 * 1024, 1024, 50 * 1024 * 1024);
  },
  /** True when an explicit credential is present. The SDK may also resolve an `ant auth login` profile. */
  get credentialConfigured() {
    return Boolean(process.env.ANTHROPIC_API_KEY?.trim() || process.env.ANTHROPIC_AUTH_TOKEN?.trim());
  },
  get accessPassword() {
    return process.env.SCHOLARIS_ACCESS_PASSWORD ?? "";
  },
};
