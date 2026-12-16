import type { EditingProfile, ModeId } from "../options";
import type { ReviewerResult } from "../ai/schemas";
import { detectLanguage, type TextAnalysis } from "../text/analyze";
import { extractCitations, extractNumbers, extractQuotations, missingFrom, normalizeSpace } from "../text/citations";
import { readability } from "../text/readability";
import { analyzeRepetition } from "../text/repetition";
import { splitParagraphs, words } from "../text/segment";
import { countTerm } from "../text/terminology";
import type { QaCheck, QaReport, QaSeverity, Verdict } from "../types";

/**
 * Rule-based verification of an edit. These checks do not rely on the model:
 * they compare what was extracted from the original with the edited text.
 */
export function ruleChecks(original: string, edited: string, mode: ModeId, profile: EditingProfile, analysis: TextAnalysis): {
  checks: QaCheck[];
  metrics: QaReport["metrics"];
} {
  const lang = profile.language;
  const checks: QaCheck[] = [];
  const editedNorm = normalizeSpace(edited);

  // 1. Citations.
  const strict = analysis.protected.citations.filter((c) => c.kind !== "narrative");
  const missingStrict = missingFrom(strict.map((c) => normalizeSpace(c.text)), extractCitations(edited).filter((c) => c.kind !== "narrative").map((c) => normalizeSpace(c.text)));
  const stillMissing = missingStrict.filter((c) => !editedNorm.includes(c));
  const narrativeProblems = analysis.protected.citations
    .filter((c) => c.kind === "narrative")
    .filter((c) => !editedNorm.includes(normalizeSpace(c.author ?? "")) || !editedNorm.includes(normalizeSpace(c.year ?? "")))
    .map((c) => c.text);
  const originalCitationSet = new Set(analysis.protected.citations.map((c) => normalizeSpace(c.text)));
  const originalNorm = normalizeSpace(original);
  const introduced = extractCitations(edited)
    .map((c) => normalizeSpace(c.text))
    .filter((c) => !originalCitationSet.has(c) && !originalNorm.includes(c));
  if (analysis.protected.citations.length === 0 && introduced.length === 0) {
    checks.push(check("citations", "Citations preserved", "skipped", "low", "No citations were detected in the original text."));
  } else if (stillMissing.length || introduced.length) {
    checks.push(
      check(
        "citations",
        "Citations preserved",
        "fail",
        "high",
        [
          stillMissing.length ? `${stillMissing.length} citation(s) missing or altered.` : "",
          introduced.length ? `${introduced.length} citation(s) not present in the original were introduced.` : "",
        ].filter(Boolean).join(" "),
        [...stillMissing.map((c) => `missing: ${c}`), ...introduced.map((c) => `new: ${c}`)],
      ),
    );
  } else if (narrativeProblems.length) {
    checks.push(check("citations", "Citations preserved", "warn", "medium", "Some narrative citations were rephrased; check that author and year are intact.", narrativeProblems));
  } else {
    checks.push(check("citations", "Citations preserved", "ok", "low", `All ${analysis.protected.citations.length} detected citation(s) are present unchanged.`));
  }

  // 2. Quotations.
  const quotes = analysis.protected.quotations;
  const editedQuotes = extractQuotations(edited).map(normalizeSpace);
  const missingQuotes = quotes.filter((q) => !editedNorm.includes(normalizeSpace(q)) && !editedQuotes.includes(normalizeSpace(q)));
  if (quotes.length === 0) checks.push(check("quotations", "Quotations verbatim", "skipped", "low", "No direct quotations were detected."));
  else if (missingQuotes.length)
    checks.push(check("quotations", "Quotations verbatim", "fail", "high", `${missingQuotes.length} quotation(s) were changed or removed.`, missingQuotes));
  else checks.push(check("quotations", "Quotations verbatim", "ok", "low", `All ${quotes.length} quotation(s) are unchanged.`));

  // 3. Numbers.
  const nOrig = analysis.protected.numbers;
  const nEdit = extractNumbers(edited);
  const lostNumbers = missingFrom(nOrig, nEdit);
  const newNumbers = missingFrom(nEdit, nOrig);
  if (nOrig.length === 0 && newNumbers.length === 0) checks.push(check("numbers", "Numbers and data unchanged", "skipped", "low", "No numbers were detected."));
  else if (lostNumbers.length || newNumbers.length)
    checks.push(
      check(
        "numbers",
        "Numbers and data unchanged",
        "warn",
        newNumbers.length ? "high" : "medium",
        [
          lostNumbers.length ? `${lostNumbers.length} number(s) from the original are missing.` : "",
          newNumbers.length ? `${newNumbers.length} number(s) appear that were not in the original.` : "",
        ].filter(Boolean).join(" "),
        [...lostNumbers.map((n) => `missing: ${n}`), ...newNumbers.map((n) => `new: ${n}`)],
      ),
    );
  else checks.push(check("numbers", "Numbers and data unchanged", "ok", "low", `All ${nOrig.length} number(s) are present.`));

  // 4. Terminology.
  const lostTerms: { term: string; source: string }[] = [];
  for (const t of analysis.terminology.terms) {
    if (t.count === 0 && t.source !== "glossary") continue;
    if (t.source === "glossary" && countTerm(original, t.term, lang) === 0) continue;
    if (countTerm(edited, t.term, lang) === 0) lostTerms.push({ term: t.term, source: t.source });
  }
  const severeTerms = lostTerms.filter((t) => ["glossary", "acronym", "definition", "symbolic"].includes(t.source));
  if (analysis.terminology.terms.length === 0) checks.push(check("terminology", "Technical terms preserved", "skipped", "low", "No technical terms were detected."));
  else if (severeTerms.length)
    checks.push(
      check("terminology", "Technical terms preserved", severeTerms.some((t) => t.source === "glossary") ? "fail" : "warn",
        severeTerms.some((t) => t.source === "glossary") ? "high" : "medium",
        `${severeTerms.length} key term(s) no longer appear in the edited text.`, lostTerms.map((t) => `${t.term} (${t.source})`)),
    );
  else if (lostTerms.length)
    checks.push(check("terminology", "Technical terms preserved", "warn", "low", `${lostTerms.length} term(s) no longer appear (possibly a legitimate spelling or style correction).`, lostTerms.map((t) => `${t.term} (${t.source})`)));
  else checks.push(check("terminology", "Technical terms preserved", "ok", "low", `${analysis.terminology.terms.length} detected term(s) are all present.`));

  // 5. Length / verbosity.
  const wOrig = Math.max(1, words(original).length);
  const wEdit = words(edited).length;
  const ratio = Math.round((wEdit / wOrig) * 100) / 100;
  const [lo, hi] = mode === "proofread" ? [0.9, 1.1] : [0.8, 1.2];
  if (ratio > 1.5 || ratio < 0.6)
    checks.push(check("length", "Length proportionate", "fail", "high", `The edited text is ${pct(ratio)} of the original length (${wOrig} → ${wEdit} words). Content may have been ${ratio > 1 ? "added" : "removed"}.`));
  else if (ratio > hi)
    checks.push(check("length", "Length proportionate", "warn", "medium", `The edited text is ${pct(ratio)} of the original length (${wOrig} → ${wEdit} words) — possibly unnecessarily verbose.`));
  else if (ratio < lo)
    checks.push(check("length", "Length proportionate", "warn", "medium", `The edited text is ${pct(ratio)} of the original length (${wOrig} → ${wEdit} words) — check that no content was removed.`));
  else checks.push(check("length", "Length proportionate", "ok", "low", `${wOrig} → ${wEdit} words (${pct(ratio)}).`));

  // 6. Paragraph structure.
  const pBefore = splitParagraphs(original).length;
  const pAfter = splitParagraphs(edited).length;
  if (pBefore !== pAfter)
    checks.push(check("paragraphs", "Paragraph structure kept", "warn", "medium", `Paragraph count changed from ${pBefore} to ${pAfter}.`));
  else checks.push(check("paragraphs", "Paragraph structure kept", "ok", "low", `${pAfter} paragraph(s), unchanged.`));

  // 7. Readability (comparative only).
  const rBefore = analysis.readability.score;
  const rAfter = readability(edited, lang).score;
  if (rBefore !== null && rAfter !== null && rAfter < rBefore - 10)
    checks.push(check("readability", "Readability not degraded", "warn", "low", `${analysis.readability.formula} fell from ${rBefore} to ${rAfter}; the edited text may be harder to read.`));
  else
    checks.push(check("readability", "Readability not degraded", "ok", "low", rBefore === null || rAfter === null ? "Not enough text to compare." : `${analysis.readability.formula}: ${rBefore} → ${rAfter}.`));

  // 8. Repetition.
  const repBefore = analysis.repetition.score;
  const repAfter = analyzeRepetition(edited, lang, analysis.terminology.terms.map((t) => t.term)).score;
  if (repAfter > repBefore + 1)
    checks.push(check("repetition", "Repetition not increased", "warn", "low", `Repetition index rose from ${repBefore} to ${repAfter} per 100 words.`));
  else checks.push(check("repetition", "Repetition not increased", "ok", "low", `Repetition index ${repBefore} → ${repAfter} per 100 words.`));

  // 9. Language unchanged.
  const det = detectLanguage(edited);
  if (det.detected && det.detected !== lang && det.confidence >= 0.6 && analysis.languageCheck.detected === lang)
    checks.push(check("language", "Language unchanged", "fail", "high", `The edited text appears to be in a different language (${det.detected}).`));
  else checks.push(check("language", "Language unchanged", "ok", "low", "The edited text is in the original language."));

  return {
    checks,
    metrics: {
      lengthRatio: ratio,
      paragraphsBefore: pBefore,
      paragraphsAfter: pAfter,
      readabilityBefore: rBefore,
      readabilityAfter: rAfter,
      repetitionBefore: repBefore,
      repetitionAfter: repAfter,
    },
  };
}

export function verdictFor(checks: QaCheck[], reviewer: ReviewerResult | null, reviewerError: string | null): Verdict {
  const high =
    checks.some((c) => (c.status === "fail" || c.status === "warn") && c.severity === "high") ||
    (reviewer !== null && (reviewer.meaning_preserved === "major_shift" || reviewer.findings.some((f) => f.severity === "high")));
  if (high) return "flagged";
  const medium =
    checks.some((c) => c.status !== "ok" && c.status !== "skipped" && c.severity === "medium") ||
    (reviewer !== null && (reviewer.meaning_preserved === "minor_shift" || reviewer.findings.some((f) => f.severity === "medium"))) ||
    reviewerError !== null;
  return medium ? "review" : "pass";
}

function check(id: string, label: string, status: QaCheck["status"], severity: QaSeverity, detail: string, items?: string[]): QaCheck {
  return { id, label, status, severity, detail, ...(items && items.length ? { items: items.slice(0, 30) } : {}) };
}

function pct(r: number) {
  return `${Math.round(r * 100)}%`;
}
