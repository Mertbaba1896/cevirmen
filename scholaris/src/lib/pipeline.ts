import "server-only";
import { AiError, structuredCall } from "./ai/claude";
import { buildEditorUserMessage, buildReviewerUserMessage, DEFAULT_EFFORT, EDITOR_SYSTEM_PROMPT, REVIEWER_SYSTEM_PROMPT } from "./ai/prompts";
import { EDIT_RESULT_JSON_SCHEMA, EditResultSchema, REVIEWER_JSON_SCHEMA, ReviewerResultSchema, type ReviewerResult } from "./ai/schemas";
import { config } from "./config";
import { errorFields, log } from "./logger";
import { MODES, type EditingProfile, type ModeId } from "./options";
import { ruleChecks, verdictFor } from "./qa/checks";
import { getDocument, insertRun, insertVersion, snapshotSource } from "./repo";
import { analyzeText } from "./text/analyze";
import type { EditStreamEvent, QaReport, RunRecord } from "./types";

export class PipelineError extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message);
  }
}

export interface EditInput {
  documentId: string;
  text: string;
  mode: ModeId;
  profile: EditingProfile;
}

/**
 * One complete edit run. The submitted text is snapshotted as an immutable
 * version before anything else happens, and every outcome — success or
 * failure — is recorded.
 */
export async function runEdit(input: EditInput, emit: (e: EditStreamEvent) => void, requestId: string): Promise<RunRecord> {
  const text = input.text.replace(/\r\n?/g, "\n");
  if (!text.trim()) throw new PipelineError("empty", "The document is empty.");
  if (text.length > config.maxChars)
    throw new PipelineError("too_long", `The text has ${text.length.toLocaleString()} characters; the limit per edit is ${config.maxChars.toLocaleString()}. Edit it in sections.`);
  const doc = getDocument(input.documentId);
  if (!doc) throw new PipelineError("not_found", "Document not found.", 404);

  const started = Date.now();
  const source = snapshotSource(doc.id, text);

  emit({ type: "stage", stage: "analyzing", message: "Analysing structure, terminology and citations…" });
  const analysis = analyzeText(text, input.profile.language, input.profile.glossary);

  emit({ type: "stage", stage: "editing", message: "Editing with Claude…" });
  let edit;
  try {
    edit = await structuredCall({
      label: `edit:${input.mode}`,
      model: config.model,
      system: EDITOR_SYSTEM_PROMPT,
      user: buildEditorUserMessage(text, input.mode, input.profile, analysis),
      jsonSchema: EDIT_RESULT_JSON_SCHEMA,
      schema: EditResultSchema,
      effort: DEFAULT_EFFORT[input.mode],
    });
  } catch (err) {
    const message = err instanceof AiError ? err.message : "The edit failed unexpectedly.";
    log.error("edit.failed", { requestId, documentId: doc.id, mode: input.mode, ...errorFields(err) });
    insertRun({
      documentId: doc.id, sourceVersionId: source.id, mode: input.mode, profile: input.profile, status: "failed",
      analysis, model: config.model, durationMs: Date.now() - started, error: message,
    });
    throw new PipelineError(err instanceof AiError ? err.code : "edit_failed", message, 502);
  }

  const editedText = edit.data.edited_text.replace(/\r\n?/g, "\n").trim();
  if (!editedText) throw new PipelineError("invalid_output", "The model returned an empty text.", 502);

  emit({ type: "stage", stage: "reviewing", message: "Independent quality review…" });
  const rules = ruleChecks(text, editedText, input.mode, input.profile, analysis);
  let reviewer: ReviewerResult | null = null;
  let reviewerError: string | null = null;
  let reviewTokens = { in: 0, out: 0 };
  if (editedText === text.trim()) {
    reviewerError = null; // nothing changed; nothing to review
  } else {
    try {
      const r = await structuredCall({
        label: "review",
        model: config.reviewModel,
        system: REVIEWER_SYSTEM_PROMPT,
        user: buildReviewerUserMessage(text, editedText, input.mode, input.profile),
        jsonSchema: REVIEWER_JSON_SCHEMA,
        schema: ReviewerResultSchema,
        effort: "medium",
        maxTokens: 32000,
      });
      reviewer = r.data;
      reviewTokens = { in: r.inputTokens, out: r.outputTokens };
    } catch (err) {
      reviewerError = err instanceof AiError ? err.message : "The quality review failed.";
      log.warn("review.failed", { requestId, documentId: doc.id, ...errorFields(err) });
    }
  }

  const qa: QaReport = {
    verdict: verdictFor(rules.checks, reviewer, reviewerError),
    checks: rules.checks,
    reviewer,
    reviewerError,
    metrics: rules.metrics,
  };

  emit({ type: "stage", stage: "saving", message: "Saving the result…" });
  const result = { ...edit.data, edited_text: editedText };
  const run = insertRun({
    documentId: doc.id, sourceVersionId: source.id, mode: input.mode, profile: input.profile, status: "completed",
    editedText, result, qa, analysis, verdict: qa.verdict, model: edit.model,
    inputTokens: edit.inputTokens + reviewTokens.in, outputTokens: edit.outputTokens + reviewTokens.out,
    durationMs: Date.now() - started,
  });
  // Keep the unreviewed model output as its own immutable version for later comparison.
  insertVersion(doc.id, "edited", editedText, `Claude output — ${MODES.find((m) => m.id === input.mode)?.label ?? input.mode}`, run.id);
  log.info("edit.completed", { requestId, documentId: doc.id, runId: run.id, mode: input.mode, verdict: qa.verdict, ms: Date.now() - started });
  return run;
}
