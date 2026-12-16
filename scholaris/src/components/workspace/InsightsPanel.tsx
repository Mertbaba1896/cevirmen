"use client";
import { useDeferredValue, useMemo } from "react";
import type { LanguageId } from "@/lib/options";
import { analyzeText } from "@/lib/text/analyze";
import { Badge, Section } from "../ui";

/** Live deterministic analysis of the draft (runs in the browser; no API call). */
export function InsightsPanel({ text, language, glossary }: { text: string; language: LanguageId; glossary: string[] }) {
  const deferred = useDeferredValue(text);
  const a = useMemo(() => (deferred.trim().length > 40 ? analyzeText(deferred, language, glossary) : null), [deferred, language, glossary]);
  if (!a) {
    return (
      <Section title="Text insights">
        <p className="text-xs text-ink-400">Insights appear once there is some text: readability, repetition, terminology and citations.</p>
      </Section>
    );
  }
  const r = a.readability;
  const rep = a.repetition;
  const cits = a.protected.citations;
  return (
    <Section title="Text insights">
      {!a.languageCheck.matches && (
        <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
          The text looks like <b>{a.languageCheck.detected?.toUpperCase()}</b>, but the selected language is <b>{language.toUpperCase()}</b>. Scholaris never translates — check the language setting.
        </div>
      )}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
        <Stat label="Sentences" value={a.stats.sentences} />
        <Stat label="Avg. sentence" value={`${a.stats.avgSentenceLength} words`} />
        <Stat label={r.formula} value={r.score ?? "—"} hint={`${r.band}. Academic prose typically scores low; use it to compare versions.`} />
        {r.grade !== null ? <Stat label="Grade level" value={r.grade} /> : <Stat label="Syllables / word" value={r.avgSyllablesPerWord} />}
        <Stat label={`Sentences > ${r.longSentenceThreshold} words`} value={r.longSentences} />
        <Stat label="Repetition index" value={rep.score} hint="Repetition events per 100 words" />
      </dl>

      <Group title="Citations & quotations">
        <div className="flex flex-wrap gap-1">
          <Badge tone="blue">{cits.length} citations</Badge>
          <Badge tone="blue">{a.protected.quotations.length} quotations</Badge>
          <Badge tone="blue">{a.protected.numbers.length} numbers</Badge>
        </div>
        {cits.length > 0 && <p className="mt-1.5 line-clamp-3 text-[11px] text-ink-500">{cits.slice(0, 6).map((c) => c.text).join(" · ")}</p>}
      </Group>

      {(rep.closeRepetitions.length > 0 || rep.repeatedPhrases.length > 0 || rep.formulaic.length > 0 || rep.repeatedOpeners.length > 0) && (
        <Group title="Repetition">
          <ul className="space-y-1 text-xs text-ink-700">
            {rep.closeRepetitions.slice(0, 4).map((c) => (
              <li key={c.stem}>
                <b>{c.forms.slice(0, 3).join(" / ")}</b> repeated {c.count}× in close succession
              </li>
            ))}
            {rep.repeatedPhrases.slice(0, 3).map((p) => (
              <li key={p.phrase}>
                “{p.phrase}” ×{p.count}
              </li>
            ))}
            {rep.repeatedOpeners.slice(0, 3).map((o) => (
              <li key={o.opener}>
                {o.count} sentences open with “{o.opener}”
              </li>
            ))}
            {rep.formulaic.filter((f) => f.count > 0).slice(0, 4).map((f) => (
              <li key={f.phrase} className="text-ink-500">
                formulaic: “{f.phrase}” ×{f.count}
              </li>
            ))}
          </ul>
        </Group>
      )}

      <Group title={`Terminology (${a.terminology.terms.length} terms)`}>
        {a.terminology.issues.length === 0 ? (
          <p className="text-xs text-ink-500">No consistency problems detected.</p>
        ) : (
          <ul className="space-y-1.5 text-xs text-ink-700">
            {a.terminology.issues.map((i, n) => (
              <li key={n}>
                {i.message} <span className="text-ink-500">{i.items.slice(0, 6).join(", ")}</span>
              </li>
            ))}
          </ul>
        )}
        {a.terminology.terms.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {a.terminology.terms.slice(0, 14).map((t) => (
              <Badge key={t.term} tone={t.source === "glossary" ? "blue" : "neutral"}>
                {t.term}
              </Badge>
            ))}
          </div>
        )}
      </Group>
    </Section>
  );
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div title={hint}>
      <dt className="text-ink-500">{label}</dt>
      <dd className="font-medium tabular-nums text-ink-900">{value}</dd>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-4">
      <h4 className="mb-1.5 text-xs font-medium text-ink-600">{title}</h4>
      {children}
    </div>
  );
}
