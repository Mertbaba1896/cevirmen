import type { LanguageId } from "../options";
import { lower, sentencesOf, words } from "./segment";
import { round1 } from "./stats";

export interface Readability {
  formula: string;
  score: number | null;
  band: string;
  /** Flesch–Kincaid grade (English only). */
  grade: number | null;
  avgSentenceLength: number;
  avgSyllablesPerWord: number;
  longSentences: number;
  longSentenceThreshold: number;
  complexWordRatio: number;
}

export function countSyllables(word: string, lang: LanguageId): number {
  const w = lower(word, lang).replace(/[^\p{L}]/gu, "");
  if (!w) return 0;
  if (lang === "tr") {
    return Math.max(1, (w.match(/[aeıioöuüâîû]/g) ?? []).length);
  }
  if (lang === "de") {
    return Math.max(1, (w.match(/[aeiouyäöü]+/g) ?? []).length);
  }
  if (w.length <= 3) return 1;
  const trimmed = w
    .replace(/(?:[^laeiouy]es|[^laeiouy]ed|[^laeiouy]e)$/, (m) => m[0])
    .replace(/^y/, "");
  return Math.max(1, (trimmed.match(/[aeiouy]{1,2}/g) ?? []).length);
}

const LONG_SENTENCE: Record<LanguageId, number> = { en: 35, de: 30, tr: 25 };

function band(score: number): string {
  if (score >= 70) return "easy";
  if (score >= 50) return "fairly difficult";
  if (score >= 30) return "difficult";
  return "very difficult";
}

/**
 * Language-specific Flesch adaptations: Flesch Reading Ease (English),
 * Amstad (German), Ateşman (Turkish). Academic prose normally scores low; the
 * value is used comparatively (before vs. after), not as a target.
 */
export function readability(text: string, lang: LanguageId): Readability {
  const sents = sentencesOf(text, lang);
  const ws = words(text).filter((w) => /\p{L}/u.test(w));
  const formula = lang === "en" ? "Flesch Reading Ease" : lang === "de" ? "Flesch–Amstad" : "Ateşman";
  const threshold = LONG_SENTENCE[lang];
  if (ws.length === 0 || sents.length === 0) {
    return {
      formula, score: null, band: "n/a", grade: null, avgSentenceLength: 0, avgSyllablesPerWord: 0,
      longSentences: 0, longSentenceThreshold: threshold, complexWordRatio: 0,
    };
  }
  let syllables = 0;
  let complex = 0;
  for (const w of ws) {
    const s = countSyllables(w, lang);
    syllables += s;
    if (s >= (lang === "tr" ? 4 : 3)) complex++;
  }
  const asl = ws.length / sents.length;
  const asw = syllables / ws.length;
  let score: number;
  if (lang === "en") score = 206.835 - 1.015 * asl - 84.6 * asw;
  else if (lang === "de") score = 180 - asl - 58.5 * asw;
  else score = 198.825 - 40.175 * asw - 2.61 * asl;
  const longSentences = sents.filter((s) => words(s.text).length > threshold).length;
  return {
    formula,
    score: round1(score),
    band: band(score),
    grade: lang === "en" ? round1(0.39 * asl + 11.8 * asw - 15.59) : null,
    avgSentenceLength: round1(asl),
    avgSyllablesPerWord: Math.round(asw * 100) / 100,
    longSentences,
    longSentenceThreshold: threshold,
    complexWordRatio: Math.round((complex / ws.length) * 1000) / 1000,
  };
}
