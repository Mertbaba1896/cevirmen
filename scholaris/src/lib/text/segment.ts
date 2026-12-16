import type { LanguageId } from "../options";

export interface Span {
  text: string;
  start: number;
  end: number;
}

/**
 * Paragraphs are separated by blank lines. Texts pasted without blank lines but
 * with single line breaks (common from PDFs/Word) are split on each line break.
 */
export function splitParagraphs(text: string): Span[] {
  const normalized = text.replace(/\r\n?/g, "\n");
  const hasBlankLines = /\n[ \t]*\n/.test(normalized);
  const sep = hasBlankLines ? /\n[ \t]*\n+/g : /\n/g;
  const spans: Span[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  const push = (s: number, e: number) => {
    const raw = normalized.slice(s, e);
    const lead = raw.length - raw.trimStart().length;
    const t = raw.trim();
    if (t) spans.push({ text: t, start: s + lead, end: s + lead + t.length });
  };
  while ((m = sep.exec(normalized))) {
    push(last, m.index);
    last = m.index + m[0].length;
  }
  push(last, normalized.length);
  return spans;
}

const ABBREVIATIONS: Record<LanguageId, string[]> = {
  en: [
    "e.g", "i.e", "etc", "cf", "vs", "al", "fig", "figs", "eq", "eqs", "no", "nos", "vol", "vols", "pp", "p",
    "ed", "eds", "dr", "prof", "mr", "mrs", "ms", "st", "ca", "approx", "ch", "chap", "sec", "tab", "viz", "resp",
    "inc", "ltd", "jr", "sr", "op", "cit", "ibid", "n.d", "trans", "rev", "dept", "univ", "est", "repr", "suppl",
  ],
  de: [
    "z.b", "d.h", "u.a", "bzw", "vgl", "ca", "etc", "usw", "abb", "tab", "bd", "bde", "hrsg", "s", "nr", "dr", "prof",
    "f", "ff", "jh", "jhd", "ggf", "evtl", "sog", "u.ä", "o.ä", "z.t", "i.d.r", "bspw", "insb", "kap", "aufl", "anm",
    "dt", "engl", "frz", "lat", "o.j", "u.u", "v.a", "zit", "a.a.o", "ebd", "vs", "al", "u.v.m", "z.zt", "geb",
  ],
  tr: [
    "vb", "vs", "bkz", "dr", "prof", "doç", "yrd", "öğr", "gör", "s", "ss", "age", "a.g.e", "a.g.m", "yy", "örn",
    "ed", "çev", "haz", "no", "c", "sy", "vd", "al", "akt", "ins", "m.ö", "m.s", "t.y", "sf", "bl",
  ],
};

const ABBREV_SETS: Record<LanguageId, Set<string>> = {
  en: new Set(ABBREVIATIONS.en),
  de: new Set(ABBREVIATIONS.de),
  tr: new Set(ABBREVIATIONS.tr),
};

const GERMAN_ORDINAL_CONTEXT = new Set([
  "der", "die", "das", "dem", "den", "des", "am", "im", "vom", "zum", "zur", "bis", "seit", "ab", "ins", "beim",
  "dieser", "dieses", "diesem", "diesen", "jedem", "jeden", "jeder", "ihrem", "seinem", "seiner", "ihrer",
]);

const CLOSERS =`"'”’»«)]}`;
const OPENERS = `"'“‘„«»([{¿¡`;

/** Lower-case with Turkish-aware dotted/dotless i handling. */
export function lower(word: string, lang: LanguageId): string {
  return lang === "tr" ? word.toLocaleLowerCase("tr") : word.toLowerCase();
}

/**
 * Rule-based sentence segmentation tuned for academic prose: respects
 * abbreviations (per language), initials, decimal numbers, German ordinals
 * and citation parentheses such as "et al. (2020)".
 */
export function splitSentences(text: string, lang: LanguageId, offset = 0): Span[] {
  const spans: Span[] = [];
  let start = 0;
  const n = text.length;
  for (let i = 0; i < n; i++) {
    const ch = text[i];
    if (ch !== "." && ch !== "!" && ch !== "?" && ch !== "…") continue;
    // consume runs like "?!" or "..."
    let j = i;
    while (j + 1 < n && ".!?…".includes(text[j + 1])) j++;
    // consume closing quotes / brackets
    let k = j;
    while (k + 1 < n && CLOSERS.includes(text[k + 1])) k++;
    // must be followed by whitespace or end
    if (k + 1 < n && !/\s/.test(text[k + 1])) {
      i = j;
      continue;
    }
    // find next non-space char
    let next = k + 1;
    while (next < n && /\s/.test(text[next])) next++;
    const atEnd = next >= n;
    if (!atEnd && !isBoundary(text, i, j, next, lang)) {
      i = j;
      continue;
    }
    pushSpan(spans, text, start, k + 1, offset);
    start = next;
    i = k;
  }
  if (start < n) pushSpan(spans, text, start, n, offset);
  return spans;
}

function pushSpan(spans: Span[], text: string, s: number, e: number, offset: number) {
  const raw = text.slice(s, e);
  const lead = raw.length - raw.trimStart().length;
  const t = raw.trim();
  if (t) spans.push({ text: t, start: offset + s + lead, end: offset + s + lead + t.length });
}

function isBoundary(text: string, i: number, j: number, next: number, lang: LanguageId): boolean {
  const nextCh = text[next];
  // Next sentence must start with an upper-case letter, a digit or an opening quote/bracket.
  const startsSentence = /\p{Lu}/u.test(nextCh) || /\d/.test(nextCh) || OPENERS.includes(nextCh);
  if (!startsSentence) return false;
  if (text[i] !== "." || j > i) return true; // ! ? … and runs are strong boundaries

  // Token immediately before the period.
  let b = i - 1;
  while (b >= 0 && !/\s/.test(text[b]) && !OPENERS.includes(text[b])) b--;
  const token = text.slice(b + 1, i);
  if (!token) return true;
  const tokenLower = lower(token, lang).replace(/^[^\p{L}\p{N}]+/u, "");

  if (ABBREV_SETS[lang].has(tokenLower)) {
    // "et al." directly followed by a year or parenthesis is never a boundary;
    // other abbreviations are only boundaries when followed by an obviously new sentence is unknowable → no split.
    return false;
  }
  // Single-letter initials: "J. Smith"
  if (/^\p{Lu}$/u.test(token)) return false;
  // Multi-dot abbreviations not in the list (e.g. "U.S.")
  if (/^(\p{L}\.)+\p{L}$/u.test(token)) return false;
  // German ordinals: "am 3. Mai", "im 19. Jahrhundert" — a number preceded by an article/preposition.
  if (lang === "de" && /^\d{1,3}$/.test(token)) {
    const before = text.slice(0, b + 1).trimEnd().split(/\s+/).pop()?.toLowerCase() ?? "";
    if (GERMAN_ORDINAL_CONTEXT.has(before)) return false;
  }
  return true;
}

const WORD_RE = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;

export function words(text: string): string[] {
  return text.match(WORD_RE) ?? [];
}

export interface WordToken {
  word: string;
  start: number;
  end: number;
}

export function wordTokens(text: string): WordToken[] {
  const out: WordToken[] = [];
  for (const m of text.matchAll(WORD_RE)) {
    out.push({ word: m[0], start: m.index!, end: m.index! + m[0].length });
  }
  return out;
}

export function sentencesOf(text: string, lang: LanguageId): Span[] {
  return splitParagraphs(text).flatMap((p) => splitSentences(p.text, lang, p.start));
}
