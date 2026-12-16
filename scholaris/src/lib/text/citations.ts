/**
 * Extraction of elements that an editor must never alter: citations,
 * quotations, numbers/statistics, DOIs and URLs. Used to instruct the model
 * (protected elements) and to verify its output (QA).
 */

export type CitationKind = "parenthetical" | "narrative" | "numeric" | "footnote" | "doi" | "url";

export interface Citation {
  kind: CitationKind;
  text: string;
  /** For narrative citations: the author part and the year part, checked separately. */
  author?: string;
  year?: string;
}

const YEAR = String.raw`(?:1[5-9]\d\d|20\d\d)[a-z]?|n\.\s?d\.|o\.\s?J\.|t\.\s?y\.|in press|im Druck|baskıda|forthcoming`;
const NAME = String.raw`\p{Lu}[\p{L}'’\-]+`;
const JOIN = String.raw`(?:\s*(?:,|and|&|und|ve|ile)\s*)`;

const PAREN_RE = new RegExp(String.raw`\((?=[^()]*(?:${YEAR}))[^()]{1,300}\)`, "gu");
const MLA_RE = new RegExp(String.raw`\(${NAME}(?:${JOIN}${NAME})*(?:\s+(?:et al\.|vd\.|u\.\s?a\.))?\s+\d+(?:[–\-]\d+)?\)`, "gu");
const NARRATIVE_RE = new RegExp(
  String.raw`(${NAME}(?:${JOIN}${NAME})*(?:\s+(?:et al\.|vd\.|u\.\s?a\.|ve ark\.|ve arkadaşları))?(?:['’]s?)?)\s*\(((?:${YEAR})(?:[,;:]\s*[^()]{0,40})?)\)`,
  "gu",
);
const NUMERIC_RE = /\[\s*\d+(?:\s*[–\-,;]\s*\d+)*\s*\]/g;
const FOOTNOTE_RE = /[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g;
const DOI_RE = /\b10\.\d{4,9}\/[^\s"<>()\]]+[^\s"<>()\].,;:]/g;
const URL_RE = /\bhttps?:\/\/[^\s"<>)\]]+[^\s"<>)\].,;:]/g;

export function extractCitations(text: string): Citation[] {
  const out: Citation[] = [];
  const seenParen = new Set<number>();
  for (const m of text.matchAll(NARRATIVE_RE)) {
    const parenIndex = m.index! + m[0].indexOf("(");
    seenParen.add(parenIndex);
    out.push({ kind: "narrative", text: m[0], author: m[1].replace(/['’]s?$/, ""), year: m[2] });
  }
  for (const m of text.matchAll(PAREN_RE)) {
    if (seenParen.has(m.index!)) continue;
    out.push({ kind: "parenthetical", text: m[0] });
  }
  for (const m of text.matchAll(MLA_RE)) out.push({ kind: "parenthetical", text: m[0] });
  for (const m of text.matchAll(NUMERIC_RE)) out.push({ kind: "numeric", text: m[0] });
  for (const m of text.matchAll(FOOTNOTE_RE)) out.push({ kind: "footnote", text: m[0] });
  for (const m of text.matchAll(DOI_RE)) out.push({ kind: "doi", text: m[0] });
  for (const m of text.matchAll(URL_RE)) if (!/doi\.org/.test(m[0])) out.push({ kind: "url", text: m[0] });
  return out;
}

const QUOTE_PAIRS: [string, string][] = [
  ["“", "”"],
  ["„", "“"],
  ["„", "”"],
  ["«", "»"],
  ["»", "«"],
  ['"', '"'],
];

/** Direct quotations (at least three characters). Single quotes are ignored to avoid apostrophes. */
export function extractQuotations(text: string): string[] {
  const found: { start: number; text: string }[] = [];
  const taken: [number, number][] = [];
  for (const [open, close] of QUOTE_PAIRS) {
    const re = new RegExp(`${escape(open)}([^${escape(open)}${escape(close)}\\n]{3,1500}?)${escape(close)}`, "g");
    for (const m of text.matchAll(re)) {
      const s = m.index!;
      const e = s + m[0].length;
      if (taken.some(([a, b]) => s < b && e > a)) continue;
      taken.push([s, e]);
      found.push({ start: s, text: m[1].trim() });
    }
  }
  return found.sort((a, b) => a.start - b.start).map((f) => f.text);
}

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\"-]/g, "\\$&");
}

/** Numbers, percentages and statistical values, normalised for comparison. */
export function extractNumbers(text: string): string[] {
  const re = /(?<![\p{L}\d])(?:[<>≤≥=]\s*)?[-−]?\d+(?:[.,]\d+)*(?:\s?%)?/gu;
  return (text.match(re) ?? []).map((n) => n.replace(/\s+/g, "").replace("−", "-"));
}

/** Multiset difference: items in `a` that are missing (by count) from `b`. */
export function missingFrom(a: string[], b: string[]): string[] {
  const counts = new Map<string, number>();
  for (const x of b) counts.set(x, (counts.get(x) ?? 0) + 1);
  const missing: string[] = [];
  for (const x of a) {
    const c = counts.get(x) ?? 0;
    if (c > 0) counts.set(x, c - 1);
    else missing.push(x);
  }
  return missing;
}

export function normalizeSpace(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}
