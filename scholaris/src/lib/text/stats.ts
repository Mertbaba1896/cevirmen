import type { LanguageId } from "../options";
import { sentencesOf, splitParagraphs, words } from "./segment";

export interface TextStats {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  paragraphs: number;
  sentences: number;
  avgSentenceLength: number;
  readingMinutes: number;
}

/** Cheap counters suitable for live display on every keystroke. */
export function quickStats(text: string): Pick<TextStats, "words" | "characters" | "charactersNoSpaces" | "paragraphs"> {
  return {
    words: words(text).length,
    characters: text.length,
    charactersNoSpaces: text.replace(/\s/g, "").length,
    paragraphs: splitParagraphs(text).length,
  };
}

export function textStats(text: string, lang: LanguageId): TextStats {
  const q = quickStats(text);
  const sentences = sentencesOf(text, lang).length;
  return {
    ...q,
    sentences,
    avgSentenceLength: sentences ? round1(q.words / sentences) : 0,
    readingMinutes: Math.max(q.words ? 1 : 0, Math.round(q.words / 230)),
  };
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
