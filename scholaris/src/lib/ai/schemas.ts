/**
 * Output contracts for the editor and the reviewer. Each has a JSON Schema sent
 * to the API (`output_config.format`, constrained decoding) and a zod schema
 * used to validate the parsed result before anything is stored or displayed.
 */
import { z } from "zod";

const score = z
  .number()
  .transform((n) => Math.max(0, Math.min(10, Math.round(n))));
const severity = z.enum(["low", "medium", "high"]);

export const EDIT_SUMMARY_CATEGORIES = [
  "grammar", "punctuation", "spelling", "syntax", "clarity", "vocabulary", "concision", "transitions",
  "paragraph_structure", "coherence", "terminology", "register", "consistency", "structure", "other",
] as const;

export const PRESERVED_TYPES = ["citation", "quotation", "terminology", "argument", "data", "hedging", "voice", "other"] as const;

export const SUBSTANTIVE_DIMENSIONS = [
  "argument_strength", "analytical_depth", "evidence_quality", "conceptual_accuracy",
  "academic_register", "logical_consistency", "unsupported_conclusion",
] as const;

export const EditResultSchema = z.object({
  edited_text: z.string(),
  editing_summary: z.array(z.object({ category: z.enum(EDIT_SUMMARY_CATEGORIES), description: z.string() })),
  preserved_elements: z.array(z.object({ type: z.enum(PRESERVED_TYPES), content: z.string() })),
  potential_issues: z.array(z.object({ severity, description: z.string(), excerpt: z.string() })),
  academic_assessment: z.object({
    clarity: score,
    coherence: score,
    terminology: score,
    argumentation: score,
    grammar: score,
  }),
  structural_analysis: z.object({
    overview: z.string(),
    paragraphs: z.array(
      z.object({
        paragraph: z.number().int(),
        role: z.string(),
        topic_sentence: z.enum(["clear", "weak", "missing", "not_applicable"]),
        issues: z.array(z.string()),
        recommendation: z.string(),
      }),
    ),
    recommendations: z.array(z.object({ priority: severity, recommendation: z.string(), rationale: z.string() })),
  }),
  substantive_review: z.array(
    z.object({
      dimension: z.enum(SUBSTANTIVE_DIMENSIONS),
      severity,
      excerpt: z.string(),
      observation: z.string(),
      recommendation: z.string(),
    }),
  ),
});
export type EditResult = z.infer<typeof EditResultSchema>;

export const REVIEW_FINDING_TYPES = [
  "argument_removed", "meaning_changed", "citation_altered", "terminology_replaced", "unsupported_claim",
  "hedging_changed", "verbosity", "coherence_deteriorated", "register_shift", "translation", "other",
] as const;

export const ReviewerResultSchema = z.object({
  meaning_preserved: z.enum(["yes", "minor_shift", "major_shift"]),
  findings: z.array(
    z.object({
      type: z.enum(REVIEW_FINDING_TYPES),
      severity,
      original_excerpt: z.string(),
      edited_excerpt: z.string(),
      explanation: z.string(),
    }),
  ),
  scores: z.object({ meaning_fidelity: score, terminology_fidelity: score, coherence: score, improvement: score }),
  overall_comment: z.string(),
});
export type ReviewerResult = z.infer<typeof ReviewerResultSchema>;

// ---- JSON Schemas (strict: every object closed, every property required) ----

type Json = Record<string, unknown>;
const str = (description?: string): Json => ({ type: "string", ...(description ? { description } : {}) });
const int = (description: string): Json => ({ type: "integer", description });
const enm = (values: readonly string[], description?: string): Json => ({ type: "string", enum: [...values], ...(description ? { description } : {}) });
const arr = (items: Json, description?: string): Json => ({ type: "array", items, ...(description ? { description } : {}) });
const obj = (properties: Record<string, Json>, description?: string): Json => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
  ...(description ? { description } : {}),
});

const SEVERITY = enm(["low", "medium", "high"]);
const SCORE = (what: string) => int(`${what}, integer 0-10`);

export const EDIT_RESULT_JSON_SCHEMA: Json = obj({
  edited_text: str("The complete edited text, all paragraphs, separated by blank lines exactly as in the input."),
  editing_summary: arr(obj({ category: enm(EDIT_SUMMARY_CATEGORIES), description: str() })),
  preserved_elements: arr(obj({ type: enm(PRESERVED_TYPES), content: str() })),
  potential_issues: arr(obj({ severity: SEVERITY, description: str(), excerpt: str("Verbatim excerpt from the original text") })),
  academic_assessment: obj({
    clarity: SCORE("Clarity of the ORIGINAL text"),
    coherence: SCORE("Coherence of the ORIGINAL text"),
    terminology: SCORE("Terminological precision of the ORIGINAL text"),
    argumentation: SCORE("Argumentation of the ORIGINAL text"),
    grammar: SCORE("Grammatical accuracy of the ORIGINAL text"),
  }),
  structural_analysis: obj({
    overview: str(),
    paragraphs: arr(
      obj({
        paragraph: int("1-based paragraph number"),
        role: str(),
        topic_sentence: enm(["clear", "weak", "missing", "not_applicable"]),
        issues: arr(str()),
        recommendation: str(),
      }),
    ),
    recommendations: arr(obj({ priority: SEVERITY, recommendation: str(), rationale: str() })),
  }),
  substantive_review: arr(
    obj({ dimension: enm(SUBSTANTIVE_DIMENSIONS), severity: SEVERITY, excerpt: str(), observation: str(), recommendation: str() }),
  ),
});

export const REVIEWER_JSON_SCHEMA: Json = obj({
  meaning_preserved: enm(["yes", "minor_shift", "major_shift"]),
  findings: arr(
    obj({
      type: enm(REVIEW_FINDING_TYPES),
      severity: SEVERITY,
      original_excerpt: str("Verbatim excerpt from ORIGINAL, or empty"),
      edited_excerpt: str("Verbatim excerpt from EDITED, or empty"),
      explanation: str(),
    }),
  ),
  scores: obj({
    meaning_fidelity: SCORE("How faithfully EDITED preserves the meaning of ORIGINAL"),
    terminology_fidelity: SCORE("How faithfully technical terminology is preserved"),
    coherence: SCORE("Coherence of EDITED"),
    improvement: SCORE("How much EDITED improves on ORIGINAL linguistically (5 = no net change)"),
  }),
  overall_comment: str(),
});
