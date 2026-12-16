/** Types shared between server and client. Kept free of server-only imports. */
import type { EditingProfile, ModeId } from "./options";
import type { TextAnalysis } from "./text/analyze";
import type { EditResult, ReviewerResult } from "./ai/schemas";

export type VersionKind = "source" | "edited" | "merged" | "manual" | "import";

export interface DocumentSummary {
  id: string;
  title: string;
  wordCount: number;
  createdAt: string;
  updatedAt: string;
  runCount: number;
}

export interface DocumentRecord {
  id: string;
  title: string;
  draftText: string;
  profile: EditingProfile;
  createdAt: string;
  updatedAt: string;
}

export interface VersionSummary {
  id: string;
  documentId: string;
  kind: VersionKind;
  label: string | null;
  runId: string | null;
  wordCount: number;
  createdAt: string;
}

export interface VersionRecord extends VersionSummary {
  text: string;
}

export type QaSeverity = "low" | "medium" | "high";
export type Verdict = "pass" | "review" | "flagged";

export interface QaCheck {
  id: string;
  label: string;
  status: "ok" | "warn" | "fail" | "skipped";
  severity: QaSeverity;
  detail: string;
  /** Concrete items (e.g. missing citations) shown to the user. */
  items?: string[];
}

export interface QaReport {
  verdict: Verdict;
  checks: QaCheck[];
  reviewer: ReviewerResult | null;
  reviewerError: string | null;
  metrics: {
    lengthRatio: number;
    paragraphsBefore: number;
    paragraphsAfter: number;
    readabilityBefore: number | null;
    readabilityAfter: number | null;
    repetitionBefore: number;
    repetitionAfter: number;
  };
}

export interface RunSummary {
  id: string;
  documentId: string;
  documentTitle: string;
  mode: ModeId;
  status: "completed" | "failed";
  verdict: Verdict | null;
  model: string | null;
  durationMs: number | null;
  createdAt: string;
  error: string | null;
}

export interface RunRecord extends RunSummary {
  sourceVersionId: string;
  sourceText: string;
  profile: EditingProfile;
  editedText: string | null;
  result: EditResult | null;
  qa: QaReport | null;
  analysis: TextAnalysis | null;
  inputTokens: number | null;
  outputTokens: number | null;
}

/** Events streamed (NDJSON) from POST /api/edit. */
export type EditStreamEvent =
  | { type: "stage"; stage: "analyzing" | "editing" | "reviewing" | "saving"; message: string }
  | { type: "done"; run: RunRecord }
  | { type: "error"; message: string; code: string; requestId: string };
