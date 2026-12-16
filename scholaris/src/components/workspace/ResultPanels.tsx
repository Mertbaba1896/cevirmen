"use client";
import type { RunRecord } from "@/lib/types";
import { Badge, cx, ScoreBar, Section } from "../ui";

const VERDICT_TEXT = {
  pass: { title: "Quality check passed", body: "No problems were detected by the rule checks or the independent reviewer. Review the changes before applying them.", cls: "border-emerald-200 bg-emerald-50 text-emerald-900" },
  review: { title: "Review recommended", body: "Some changes need your attention before you accept them. See the items below.", cls: "border-amber-200 bg-amber-50 text-amber-900" },
  flagged: { title: "Significant problems detected", body: "The edit may have changed meaning, citations, quotations, data or key terms. Do not accept the affected changes without checking them.", cls: "border-red-200 bg-red-50 text-red-900" },
};

const LABELS: Record<string, string> = {
  argument_removed: "Argument removed", meaning_changed: "Meaning changed", citation_altered: "Citation altered",
  terminology_replaced: "Terminology replaced", unsupported_claim: "Unsupported claim", hedging_changed: "Claim strength changed",
  verbosity: "Verbosity", coherence_deteriorated: "Coherence", register_shift: "Register shift", translation: "Translation", other: "Other",
  argument_strength: "Argument strength", analytical_depth: "Analytical depth", evidence_quality: "Evidence quality",
  conceptual_accuracy: "Conceptual accuracy", academic_register: "Academic register", logical_consistency: "Logical consistency",
  unsupported_conclusion: "Unsupported conclusion",
};

const sevTone = (s: string) => (s === "high" ? "red" : s === "medium" ? "amber" : "neutral") as "red" | "amber" | "neutral";

export function ResultPanels({ run }: { run: RunRecord }) {
  const qa = run.qa;
  const res = run.result;
  if (!qa || !res) return <p className="p-4 text-xs text-ink-500">No result data.</p>;
  const v = VERDICT_TEXT[qa.verdict];
  const sa = res.structural_analysis;
  const hasStructure = sa.overview || sa.paragraphs.length || sa.recommendations.length;

  return (
    <div>
      <div className={cx("m-4 rounded-md border px-3 py-2.5", v.cls)} role={qa.verdict === "flagged" ? "alert" : "status"}>
        <div className="text-sm font-semibold">{v.title}</div>
        <p className="mt-0.5 text-xs leading-snug">{v.body}</p>
      </div>

      <Section title="Quality assurance">
        <ul className="space-y-2">
          {qa.checks.map((c) => (
            <li key={c.id} className="text-xs">
              <div className="flex items-center gap-1.5">
                <span
                  className={cx(
                    "inline-block h-2 w-2 shrink-0 rounded-full",
                    c.status === "ok" ? "bg-emerald-500" : c.status === "skipped" ? "bg-ink-300" : c.status === "fail" || c.severity === "high" ? "bg-red-500" : c.severity === "medium" ? "bg-amber-500" : "bg-ink-400",
                  )}
                  aria-hidden
                />
                <span className="font-medium text-ink-800">{c.label}</span>
              </div>
              <p className="ml-3.5 text-ink-500">{c.detail}</p>
              {c.items && (
                <ul className="ml-3.5 mt-0.5 space-y-0.5 font-mono text-[11px] text-ink-600">
                  {c.items.slice(0, 10).map((it, i) => (
                    <li key={i} className="break-words">
                      {it}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Independent review">
        {qa.reviewerError ? (
          <p className="text-xs text-amber-800">The reviewer could not run: {qa.reviewerError} The rule checks above still apply.</p>
        ) : !qa.reviewer ? (
          <p className="text-xs text-ink-500">No changes were made, so no review was needed.</p>
        ) : (
          <>
            <div className="mb-2 flex items-center gap-1.5 text-xs">
              <span className="text-ink-500">Meaning preserved:</span>
              <Badge tone={qa.reviewer.meaning_preserved === "yes" ? "green" : qa.reviewer.meaning_preserved === "minor_shift" ? "amber" : "red"}>
                {qa.reviewer.meaning_preserved === "yes" ? "Yes" : qa.reviewer.meaning_preserved === "minor_shift" ? "Minor shifts" : "Major shift"}
              </Badge>
            </div>
            <div className="space-y-1.5">
              <ScoreBar label="Meaning fidelity" value={qa.reviewer.scores.meaning_fidelity} />
              <ScoreBar label="Terminology" value={qa.reviewer.scores.terminology_fidelity} />
              <ScoreBar label="Coherence" value={qa.reviewer.scores.coherence} />
              <ScoreBar label="Improvement" value={qa.reviewer.scores.improvement} />
            </div>
            {qa.reviewer.overall_comment && <p className="mt-2 text-xs text-ink-600">{qa.reviewer.overall_comment}</p>}
            {qa.reviewer.findings.length > 0 && (
              <ul className="mt-3 space-y-2.5">
                {qa.reviewer.findings.map((f, i) => (
                  <li key={i} className="rounded-md border border-ink-150 bg-white p-2.5 text-xs">
                    <div className="mb-1 flex items-center gap-1.5">
                      <Badge tone={sevTone(f.severity)}>{f.severity}</Badge>
                      <span className="font-medium text-ink-800">{LABELS[f.type] ?? f.type}</span>
                    </div>
                    {f.original_excerpt && <p className="font-serif"><span className="diff-del">{f.original_excerpt}</span></p>}
                    {f.edited_excerpt && <p className="mt-0.5 font-serif"><span className="diff-ins">{f.edited_excerpt}</span></p>}
                    <p className="mt-1 text-ink-600">{f.explanation}</p>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Section>

      {res.substantive_review.length > 0 && (
        <Section title="Substantive recommendations (not applied)">
          <p className="mb-2 text-[11px] text-ink-500">These concern the scholarship itself. They are suggestions for you as the author; none of them was applied to the text.</p>
          <ul className="space-y-2.5">
            {res.substantive_review.map((s, i) => (
              <li key={i} className="rounded-md border border-ink-150 bg-white p-2.5 text-xs">
                <div className="mb-1 flex items-center gap-1.5">
                  <Badge tone={sevTone(s.severity)}>{s.severity}</Badge>
                  <span className="font-medium text-ink-800">{LABELS[s.dimension] ?? s.dimension}</span>
                </div>
                {s.excerpt && <p className="font-serif italic text-ink-600">“{s.excerpt}”</p>}
                <p className="mt-1 text-ink-700">{s.observation}</p>
                <p className="mt-1 text-ink-900">
                  <span className="font-medium">Recommendation: </span>
                  {s.recommendation}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {hasStructure ? (
        <Section title="Structure">
          {sa.overview && <p className="text-xs text-ink-700">{sa.overview}</p>}
          {sa.paragraphs.length > 0 && (
            <ol className="mt-2 space-y-2">
              {sa.paragraphs.map((p) => (
                <li key={p.paragraph} className="text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium tabular-nums text-ink-800">¶{p.paragraph}</span>
                    <span className="text-ink-600">{p.role}</span>
                    <Badge tone={p.topic_sentence === "clear" ? "green" : p.topic_sentence === "weak" ? "amber" : p.topic_sentence === "missing" ? "red" : "neutral"}>
                      topic sentence: {p.topic_sentence.replace("_", " ")}
                    </Badge>
                  </div>
                  {p.issues.length > 0 && <ul className="ml-4 mt-0.5 list-disc text-ink-500">{p.issues.map((x, i) => <li key={i}>{x}</li>)}</ul>}
                  {p.recommendation && <p className="ml-4 mt-0.5 text-ink-700">→ {p.recommendation}</p>}
                </li>
              ))}
            </ol>
          )}
          {sa.recommendations.length > 0 && (
            <ul className="mt-3 space-y-2">
              {sa.recommendations.map((r, i) => (
                <li key={i} className="rounded-md border border-ink-150 bg-white p-2.5 text-xs">
                  <div className="flex items-center gap-1.5">
                    <Badge tone={sevTone(r.priority)}>{r.priority}</Badge>
                    <span className="font-medium text-ink-800">{r.recommendation}</span>
                  </div>
                  <p className="mt-1 text-ink-600">{r.rationale}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null}

      <Section title="Assessment of the original">
        <div className="space-y-1.5">
          <ScoreBar label="Clarity" value={res.academic_assessment.clarity} />
          <ScoreBar label="Coherence" value={res.academic_assessment.coherence} />
          <ScoreBar label="Terminology" value={res.academic_assessment.terminology} />
          <ScoreBar label="Argumentation" value={res.academic_assessment.argumentation} />
          <ScoreBar label="Grammar" value={res.academic_assessment.grammar} />
        </div>
        <p className="mt-2 text-[11px] text-ink-400">Model judgement, calibrated to the selected academic level.</p>
      </Section>

      {res.editing_summary.length > 0 && (
        <Section title="What was changed">
          <ul className="space-y-1.5 text-xs">
            {res.editing_summary.map((e, i) => (
              <li key={i}>
                <Badge>{e.category.replace(/_/g, " ")}</Badge> <span className="text-ink-700">{e.description}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {res.potential_issues.length > 0 && (
        <Section title="Issues for the author">
          <ul className="space-y-2 text-xs">
            {res.potential_issues.map((p, i) => (
              <li key={i}>
                <Badge tone={sevTone(p.severity)}>{p.severity}</Badge> <span className="text-ink-800">{p.description}</span>
                {p.excerpt && <p className="mt-0.5 font-serif italic text-ink-500">“{p.excerpt}”</p>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {res.preserved_elements.length > 0 && (
        <Section title="Preserved (reported by the editor)">
          <ul className="space-y-1 text-xs text-ink-600">
            {res.preserved_elements.slice(0, 30).map((p, i) => (
              <li key={i}>
                <span className="text-ink-400">{p.type}:</span> {p.content}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-ink-400">Self-reported by the model; the rule checks above verify citations, quotations, numbers and terms independently.</p>
        </Section>
      )}

      <Section title="Run details">
        <dl className="grid grid-cols-2 gap-1 text-[11px] text-ink-500">
          <dt>Model</dt>
          <dd className="text-ink-700">{run.model}</dd>
          <dt>Duration</dt>
          <dd className="text-ink-700">{run.durationMs ? `${(run.durationMs / 1000).toFixed(1)} s` : "—"}</dd>
          <dt>Tokens (in / out)</dt>
          <dd className="text-ink-700 tabular-nums">
            {run.inputTokens?.toLocaleString() ?? "—"} / {run.outputTokens?.toLocaleString() ?? "—"}
          </dd>
          <dt>Length ratio</dt>
          <dd className="text-ink-700">{Math.round(qa.metrics.lengthRatio * 100)}%</dd>
        </dl>
      </Section>
    </div>
  );
}
