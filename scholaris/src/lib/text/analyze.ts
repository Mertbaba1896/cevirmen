import type { LanguageId } from "../options";
import { extractCitations, extractNumbers, extractQuotations, type Citation } from "./citations";
import { readability, type Readability } from "./readability";
import { analyzeRepetition, type RepetitionReport } from "./repetition";
import { textStats, type TextStats } from "./stats";
import { analyzeTerminology, type TerminologyReport } from "./terminology";

export interface TextAnalysis {
  language: LanguageId;
  stats: TextStats;
  readability: Readability;
  repetition: RepetitionReport;
  terminology: TerminologyReport;
  protected: {
    citations: Citation[];
    quotations: string[];
    numbers: string[];
  };
  /** Heuristic check that the text is written in the selected language. */
  languageCheck: { detected: LanguageId | null; matches: boolean; confidence: number };
}

export function analyzeText(text: string, lang: LanguageId, glossary: string[] = []): TextAnalysis {
  const terminology = analyzeTerminology(text, lang, glossary);
  return {
    language: lang,
    stats: textStats(text, lang),
    readability: readability(text, lang),
    repetition: analyzeRepetition(text, lang, terminology.terms.map((t) => t.term)),
    terminology,
    protected: {
      citations: extractCitations(text),
      quotations: extractQuotations(text),
      numbers: extractNumbers(text),
    },
    languageCheck: checkLanguage(text, lang),
  };
}

const MARKERS: Record<LanguageId, RegExp> = {
  en: /\b(?:the|and|of|to|is|that|which|with|for|are|this|be)\b/gi,
  de: /\b(?:der|die|das|und|ist|nicht|mit|sich|von|den|zu|ein|eine|dass|auch)\b/gi,
  tr: /(?<![\p{L}])(?:ve|bir|bu|ile|için|olarak|da|de|olan|daha|gibi|ancak|ise)(?![\p{L}])/giu,
};

export function detectLanguage(text: string): { detected: LanguageId | null; confidence: number } {
  const sample = text.slice(0, 20000);
  const scores = (Object.keys(MARKERS) as LanguageId[]).map((l) => ({ l, n: (sample.match(MARKERS[l]) ?? []).length }));
  const trChars = (sample.match(/[ğışİĞŞ]/g) ?? []).length;
  const deChars = (sample.match(/[ßäÄ]/g) ?? []).length;
  scores.find((s) => s.l === "tr")!.n += trChars * 2;
  scores.find((s) => s.l === "de")!.n += deChars * 2;
  scores.sort((a, b) => b.n - a.n);
  const total = scores.reduce((a, s) => a + s.n, 0);
  if (total < 5) return { detected: null, confidence: 0 };
  return { detected: scores[0].l, confidence: Math.round((scores[0].n / total) * 100) / 100 };
}

function checkLanguage(text: string, lang: LanguageId) {
  const { detected, confidence } = detectLanguage(text);
  return { detected, confidence, matches: detected === null || detected === lang || confidence < 0.55 };
}
