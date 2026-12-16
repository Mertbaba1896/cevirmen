import type { LanguageId } from "../options";
import { lower, sentencesOf, words } from "./segment";
import { escapeRe, isStopword } from "./repetition";

export interface Term {
  term: string;
  count: number;
  source: "glossary" | "acronym" | "definition" | "hyphenated" | "proper" | "quoted" | "frequent" | "symbolic";
}

export interface TerminologyIssue {
  kind: "variant" | "acronym-undefined" | "acronym-redefined" | "acronym-before-definition" | "spelling-convention";
  message: string;
  items: string[];
}

export interface TerminologyReport {
  terms: Term[];
  issues: TerminologyIssue[];
}

const ACRONYM_RE = /(?<![\p{L}\d])(?:[a-z]?\p{Lu}{2,}[\p{Lu}\d]*|\p{Lu}[a-z]?\p{Lu}+)(?:s)?(?![\p{L}\d])/gu;
const DEFINITION_RE = /((?:\p{L}[\p{L}\-]*\s+){1,7}?)\(\s*(\p{Lu}[\p{Lu}\d&\-]{1,9}s?)\s*\)/gu;
const ROMAN = new Set(["II", "III", "IV", "VI", "VII", "VIII", "IX", "XI", "XII", "XIII", "XIV", "XV", "XIX", "XX", "XXI"]);
const COMMON_CAPS = new Set(["OK", "TV", "US", "UK", "EU", "UN", "AI", "A", "I"]);

export function countTerm(text: string, term: string, lang: LanguageId): number {
  if (!term.trim()) return 0;
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(term)}(?![\\p{L}\\p{N}])`, lang === "de" ? "gu" : "giu");
  return (text.match(re) ?? []).length;
}

/**
 * Candidate technical terms: glossary entries, acronyms and their definitions,
 * hyphenated compounds, mid-sentence proper/capitalised phrases (EN/TR),
 * quoted terms, symbolic tokens (with digits/Greek) and frequent long words.
 */
export function extractTerms(text: string, lang: LanguageId, glossary: string[] = []): Term[] {
  const map = new Map<string, Term>();
  const add = (term: string, source: Term["source"]) => {
    const t = term.trim();
    if (t.length < 2) return;
    const key = lang === "de" ? t : lower(t, lang);
    if (map.has(key)) return;
    const count = countTerm(text, t, lang);
    if (count === 0 && source !== "glossary") return;
    map.set(key, { term: t, count, source });
  };

  for (const g of glossary) add(g, "glossary");

  for (const m of text.matchAll(DEFINITION_RE)) {
    const acronym = m[2];
    const phraseWords = m[1].trim().split(/\s+/);
    const letters = acronym.replace(/s$/, "").length;
    const expansion = phraseWords.slice(-Math.min(phraseWords.length, Math.max(letters, 1) + 1));
    while (expansion.length > 1 && isStopword(expansion[0], lang)) expansion.shift();
    add(expansion.join(" "), "definition");
    add(acronym, "acronym");
  }

  for (const m of text.matchAll(ACRONYM_RE)) {
    if (ROMAN.has(m[0]) || COMMON_CAPS.has(m[0])) continue;
    add(m[0], "acronym");
  }

  for (const w of new Set(words(text))) {
    if (w.includes("-") && w.length >= 6 && /\p{L}/u.test(w)) add(w, "hyphenated");
    if (/\d/.test(w) && /\p{L}/u.test(w) && w.length >= 3) add(w, "symbolic");
    if (/[α-ωΑ-Ω]/.test(w)) add(w, "symbolic");
  }

  for (const m of text.matchAll(/[‘'“„«»"]([\p{L}\-]+(?:\s[\p{L}\-]+){0,2})[’'”“»«"]/gu)) {
    if (m[1].length >= 4) add(m[1], "quoted");
  }

  if (lang !== "de") {
    // Capitalised multi-word expressions that do not start a sentence.
    for (const s of sentencesOf(text, lang)) {
      const re = /(?<=\s)(\p{Lu}[\p{L}\-]+(?:\s+(?:of|the|and|for|ve|için)?\s*\p{Lu}[\p{L}\-]+)+)/gu;
      for (const m of s.text.matchAll(re)) add(m[1].replace(/\s+/g, " "), "proper");
    }
  }

  // Frequent long content words — likely discipline-specific vocabulary.
  const freq = new Map<string, { form: string; count: number }>();
  for (const w of words(text)) {
    if (w.length < (lang === "de" ? 12 : 9) || isStopword(w, lang) || !/^\p{L}+$/u.test(w)) continue;
    const k = lower(w, lang);
    const e = freq.get(k) ?? { form: w, count: 0 };
    e.count++;
    freq.set(k, e);
  }
  for (const e of [...freq.values()].filter((e) => e.count >= 2).sort((a, b) => b.count - a.count).slice(0, 20)) {
    add(e.form, "frequent");
  }

  const priority: Term["source"][] = ["glossary", "definition", "acronym", "symbolic", "hyphenated", "quoted", "proper", "frequent"];
  return [...map.values()]
    .sort((a, b) => priority.indexOf(a.source) - priority.indexOf(b.source) || b.count - a.count)
    .slice(0, 80);
}

const BRITISH_OUR = ["behaviour", "colour", "favour", "labour", "honour", "neighbour", "humour", "rumour", "vigour"];

export function terminologyConsistency(text: string, lang: LanguageId, terms: Term[]): TerminologyIssue[] {
  const issues: TerminologyIssue[] = [];

  // Variant spellings of the same compound: "decision-making" / "decision making" / "decisionmaking".
  const groups = new Map<string, Map<string, number>>();
  const candidates = new Set<string>();
  for (const w of words(text)) if (w.includes("-")) candidates.add(w);
  for (const c of candidates) {
    const parts = c.split("-");
    const forms = [c, parts.join(" "), parts.join("")];
    for (const f of forms) {
      const n = countTerm(text, f, lang);
      if (n > 0) {
        const key = lower(parts.join(""), lang);
        const g = groups.get(key) ?? new Map<string, number>();
        g.set(lang === "de" ? f : lower(f, lang), n);
        groups.set(key, g);
      }
    }
  }
  for (const g of groups.values()) {
    if (g.size > 1) {
      issues.push({
        kind: "variant",
        message: "The same compound term is written in different ways.",
        items: [...g.entries()].map(([f, n]) => `${f} (${n}×)`),
      });
    }
  }

  // Acronyms: definitions and usage order.
  const definitions = new Map<string, number[]>();
  for (const m of text.matchAll(DEFINITION_RE)) {
    const a = m[2].replace(/s$/, "");
    const at = m.index! + m[0].indexOf("(");
    definitions.set(a, [...(definitions.get(a) ?? []), at]);
  }
  const undefinedAcronyms: string[] = [];
  const beforeDef: string[] = [];
  for (const t of terms.filter((t) => t.source === "acronym")) {
    const base = t.term.replace(/s$/, "");
    const defs = definitions.get(base);
    if (!defs) {
      if (base.length >= 3 && t.count >= 1) undefinedAcronyms.push(base);
      continue;
    }
    const first = text.search(new RegExp(`(?<![\\p{L}\\d])${escapeRe(base)}(?![\\p{L}\\d])`, "u"));
    if (first >= 0 && first < defs[0] - 1) beforeDef.push(base);
  }
  const redefined = [...definitions.entries()].filter(([, at]) => at.length > 1).map(([a]) => a);
  if (undefinedAcronyms.length)
    issues.push({ kind: "acronym-undefined", message: "Acronyms used without an explicit definition (may be field-standard).", items: undefinedAcronyms.slice(0, 15) });
  if (beforeDef.length)
    issues.push({ kind: "acronym-before-definition", message: "Acronyms used before they are defined.", items: beforeDef });
  if (redefined.length)
    issues.push({ kind: "acronym-redefined", message: "Acronyms defined more than once.", items: redefined });

  // English spelling conventions: -ise/-ize and -our/-or mixtures.
  if (lang === "en") {
    const lw = words(text).map((w) => w.toLowerCase());
    const set = new Set(lw);
    const ization = lw.filter((w) => /ization(?:s)?$/.test(w));
    const isation = lw.filter((w) => /isation(?:s)?$/.test(w));
    const pairs = [...set].filter((w) => /is(?:e|es|ed|ing)$/.test(w) && set.has(w.replace(/is(e|es|ed|ing)$/, "iz$1")));
    const our = [...set].filter((w) => BRITISH_OUR.some((b) => w.startsWith(b)));
    const or = [...set].filter((w) => BRITISH_OUR.some((b) => w.startsWith(b.replace("our", "or"))));
    const mixed = (our.length > 0 && or.length > 0) || (ization.length > 0 && isation.length > 0) || pairs.length > 0;
    if (mixed) {
      issues.push({
        kind: "spelling-convention",
        message: "British and American spelling conventions are mixed.",
        items: [...new Set([...our, ...or, ...ization, ...isation, ...pairs.flatMap((w) => [w, w.replace(/is(e|es|ed|ing)$/, "iz$1")])])].slice(0, 12),
      });
    }
  }
  return issues;
}

export function analyzeTerminology(text: string, lang: LanguageId, glossary: string[] = []): TerminologyReport {
  const terms = extractTerms(text, lang, glossary);
  return { terms, issues: terminologyConsistency(text, lang, terms) };
}
