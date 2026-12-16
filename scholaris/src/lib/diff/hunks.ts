import { diffArrays } from "diff";
import type { LanguageId } from "../options";
import { sentencesOf } from "../text/segment";

export type Granularity = "word" | "sentence";
export type Decision = "accepted" | "rejected" | "pending";

export interface Hunk {
  id: number;
  kind: "added" | "removed" | "modified";
  original: string;
  edited: string;
}

export type Segment = { type: "equal"; text: string } | { type: "change"; hunk: Hunk };

export interface DiffResult {
  segments: Segment[];
  hunks: Hunk[];
  stats: { added: number; removed: number; modified: number; wordsAdded: number; wordsRemoved: number };
}

const WORD_TOKEN = /\s+|[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]/gu;

export function tokenize(text: string, granularity: Granularity, lang: LanguageId): string[] {
  if (granularity === "word") return text.match(WORD_TOKEN) ?? [];
  const spans = sentencesOf(text, lang);
  const out: string[] = [];
  let pos = 0;
  for (const s of spans) {
    if (s.start > pos) out.push(text.slice(pos, s.start));
    out.push(text.slice(s.start, s.end));
    pos = s.end;
  }
  if (pos < text.length) out.push(text.slice(pos));
  return out;
}

const countWords = (s: string) => (s.match(/[\p{L}\p{N}]+/gu) ?? []).length;

/**
 * Computes reviewable change hunks between two texts. Concatenating the
 * segments with every hunk resolved to `original` reproduces `original`
 * exactly; resolving every hunk to `edited` reproduces `edited` exactly.
 */
export function computeDiff(original: string, edited: string, granularity: Granularity, lang: LanguageId): DiffResult {
  const a = tokenize(original, granularity, lang);
  const b = tokenize(edited, granularity, lang);
  const parts = diffArrays(a, b);

  // First pass: raw segments.
  type Raw = { type: "equal"; text: string } | { type: "change"; original: string; edited: string };
  const raw: Raw[] = [];
  for (const p of parts) {
    const text = p.value.join("");
    if (!p.added && !p.removed) {
      raw.push({ type: "equal", text });
      continue;
    }
    const last = raw[raw.length - 1];
    if (last && last.type === "change") {
      if (p.added) last.edited += text;
      else last.original += text;
    } else {
      raw.push({ type: "change", original: p.removed ? text : "", edited: p.added ? text : "" });
    }
  }

  // Second pass: merge changes separated only by whitespace (word mode), so a
  // rewritten phrase becomes one hunk rather than many one-word hunks.
  const merged: Raw[] = [];
  for (let i = 0; i < raw.length; i++) {
    const cur = raw[i];
    const prev = merged[merged.length - 1];
    const next = raw[i + 1];
    if (
      granularity === "word" &&
      cur.type === "equal" &&
      /^[ \t]+$/.test(cur.text) &&
      prev?.type === "change" &&
      next?.type === "change"
    ) {
      prev.original += cur.text + next.original;
      prev.edited += cur.text + next.edited;
      i++;
      continue;
    }
    if (cur.type === "change" && prev?.type === "change") {
      prev.original += cur.original;
      prev.edited += cur.edited;
      continue;
    }
    merged.push(cur.type === "equal" ? { ...cur } : { ...cur });
  }

  const hunks: Hunk[] = [];
  const segments: Segment[] = merged.map((r) => {
    if (r.type === "equal") return r;
    const kind: Hunk["kind"] = r.original === "" ? "added" : r.edited === "" ? "removed" : "modified";
    const hunk: Hunk = { id: hunks.length, kind, original: r.original, edited: r.edited };
    hunks.push(hunk);
    return { type: "change", hunk };
  });

  const stats = { added: 0, removed: 0, modified: 0, wordsAdded: 0, wordsRemoved: 0 };
  for (const h of hunks) {
    stats[h.kind]++;
    stats.wordsAdded += countWords(h.edited);
    stats.wordsRemoved += countWords(h.original);
  }
  return { segments, hunks, stats };
}

/** Builds the merged text. Pending hunks keep the original wording. */
export function applyDecisions(segments: Segment[], decisions: Record<number, Decision>): string {
  return segments
    .map((s) => (s.type === "equal" ? s.text : decisions[s.hunk.id] === "accepted" ? s.hunk.edited : s.hunk.original))
    .join("");
}

/** Short context around a hunk for list views. */
export function hunkContext(segments: Segment[], hunkId: number, width = 60): { before: string; after: string } {
  const idx = segments.findIndex((s) => s.type === "change" && s.hunk.id === hunkId);
  let before = "";
  for (let i = idx - 1; i >= 0 && before.length < width; i--) {
    const s = segments[i];
    before = (s.type === "equal" ? s.text : s.hunk.original) + before;
  }
  let after = "";
  for (let i = idx + 1; i < segments.length && after.length < width; i++) {
    const s = segments[i];
    after += s.type === "equal" ? s.text : s.hunk.original;
  }
  const b = before.slice(-width).replace(/\s+/g, " ");
  const a = after.slice(0, width).replace(/\s+/g, " ");
  return { before: (before.length > width ? "…" : "") + b, after: a + (after.length > width ? "…" : "") };
}
