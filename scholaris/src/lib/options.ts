/**
 * Option catalogues shared by client and server. Every value here is part of the
 * request contract and is validated server-side (see validation.ts).
 */

export const LANGUAGES = [
  { id: "en", label: "English", locale: "en" },
  { id: "tr", label: "Türkçe (Turkish)", locale: "tr" },
  { id: "de", label: "Deutsch (German)", locale: "de" },
] as const;
export type LanguageId = (typeof LANGUAGES)[number]["id"];

export const MODES = [
  {
    id: "refine",
    letter: "A",
    label: "Academic Refinement",
    short: "Grammar, syntax, clarity, vocabulary, paragraph structure, transitions.",
  },
  {
    id: "natural",
    letter: "B",
    label: "Natural Academic Expression",
    short: "Authorial voice, natural phrasing, fewer formulaic transitions.",
  },
  {
    id: "structural",
    letter: "C",
    label: "Structural Editing",
    short: "Paragraph progression, argument sequence, topic sentences, coherence.",
  },
  {
    id: "proofread",
    letter: "D",
    label: "Academic Proofreading",
    short: "Grammar, punctuation, spelling, terminology, consistency only.",
  },
  {
    id: "review",
    letter: "E",
    label: "Deep Academic Review",
    short: "Argument, depth, evidence, concepts, register — separated from language edits.",
  },
] as const;
export type ModeId = (typeof MODES)[number]["id"];

export const ACADEMIC_LEVELS = [
  { id: "undergraduate", label: "Undergraduate" },
  { id: "masters", label: "Master's" },
  { id: "doctoral", label: "Doctoral" },
  { id: "postdoctoral", label: "Postdoctoral / faculty" },
  { id: "journal", label: "Journal submission" },
] as const;
export type AcademicLevelId = (typeof ACADEMIC_LEVELS)[number]["id"];

export const INTENSITIES = [
  { id: "light", label: "Light", hint: "Minimal intervention; fix only clear problems." },
  { id: "moderate", label: "Moderate", hint: "Improve clarity and flow where it helps." },
  { id: "substantial", label: "Substantial", hint: "Rework sentences freely; never the argument." },
] as const;
export type IntensityId = (typeof INTENSITIES)[number]["id"];

export const STYLES = [
  { id: "preserve", label: "Preserve author's style" },
  { id: "formal", label: "Formal / conventional" },
  { id: "concise", label: "Concise" },
  { id: "discursive", label: "Discursive (humanities)" },
  { id: "technical", label: "Technical / scientific" },
] as const;
export type StyleId = (typeof STYLES)[number]["id"];

export const CITATION_FORMATS = [
  { id: "apa7", label: "APA 7" },
  { id: "mla9", label: "MLA 9" },
  { id: "chicago-ad", label: "Chicago (author–date)" },
  { id: "chicago-nb", label: "Chicago (notes–bibliography)" },
  { id: "harvard", label: "Harvard" },
  { id: "ieee", label: "IEEE" },
  { id: "vancouver", label: "Vancouver" },
  { id: "din1505", label: "DIN ISO 690 / German author–year" },
  { id: "none", label: "None / mixed" },
] as const;
export type CitationFormatId = (typeof CITATION_FORMATS)[number]["id"];

export const DISCIPLINES = [
  "General academic",
  "Linguistics",
  "Literature",
  "History",
  "Philosophy",
  "Law",
  "Political science",
  "International relations",
  "Sociology",
  "Psychology",
  "Education",
  "Economics",
  "Business & management",
  "Communication & media",
  "Anthropology",
  "Theology & religious studies",
  "Medicine",
  "Nursing & health sciences",
  "Biology",
  "Chemistry",
  "Physics",
  "Mathematics",
  "Computer science",
  "Engineering",
  "Environmental science",
  "Architecture & urban planning",
  "Arts & musicology",
] as const;

export interface EditingProfile {
  language: LanguageId;
  discipline: string;
  level: AcademicLevelId;
  intensity: IntensityId;
  style: StyleId;
  citationFormat: CitationFormatId;
  /** Optional user-supplied terms that must never be changed. */
  glossary: string[];
}

export const DEFAULT_PROFILE: EditingProfile = {
  language: "en",
  discipline: "General academic",
  level: "doctoral",
  intensity: "moderate",
  style: "preserve",
  citationFormat: "apa7",
  glossary: [],
};

export function labelOf<T extends { id: string; label: string }>(list: readonly T[], id: string): string {
  return list.find((x) => x.id === id)?.label ?? id;
}
