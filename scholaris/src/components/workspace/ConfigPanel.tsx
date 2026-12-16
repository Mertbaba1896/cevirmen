"use client";
import { useEffect, useState } from "react";
import {
  ACADEMIC_LEVELS, CITATION_FORMATS, DISCIPLINES, INTENSITIES, LANGUAGES, MODES, STYLES,
  type EditingProfile, type ModeId,
} from "@/lib/options";
import { Icon, ICONS } from "../AppShell";
import { Button, cx, Section, Select, Spinner } from "../ui";

interface Props {
  profile: EditingProfile;
  onProfile: (p: EditingProfile) => void;
  mode: ModeId;
  onMode: (m: ModeId) => void;
  onRun: () => void;
  running: boolean;
  disabledReason: string | null;
}

export function ProfileFields({ profile, onProfile }: { profile: EditingProfile; onProfile: (p: EditingProfile) => void }) {
  const known = (DISCIPLINES as readonly string[]).includes(profile.discipline);
  const [custom, setCustom] = useState(!known);
  const [glossary, setGlossary] = useState(profile.glossary.join("\n"));
  useEffect(() => setGlossary(profile.glossary.join("\n")), [profile.glossary]);
  const set = <K extends keyof EditingProfile>(k: K, v: EditingProfile[K]) => onProfile({ ...profile, [k]: v });

  return (
    <div className="space-y-3">
      <Select label="Language" value={profile.language} onChange={(e) => set("language", e.target.value as EditingProfile["language"])}>
        {LANGUAGES.map((l) => (
          <option key={l.id} value={l.id}>
            {l.label}
          </option>
        ))}
      </Select>
      <div>
        <Select
          label="Subject area"
          value={custom ? "__other" : profile.discipline}
          onChange={(e) => {
            if (e.target.value === "__other") {
              setCustom(true);
            } else {
              setCustom(false);
              set("discipline", e.target.value);
            }
          }}
        >
          {DISCIPLINES.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
          <option value="__other">Other…</option>
        </Select>
        {custom && (
          <input
            className="mt-1.5 h-9 w-full rounded-md border border-ink-200 px-2.5 text-sm focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-100"
            placeholder="e.g. Ottoman history, Biostatistics"
            maxLength={80}
            value={known ? "" : profile.discipline}
            onChange={(e) => e.target.value.trim() && set("discipline", e.target.value)}
            aria-label="Custom subject area"
          />
        )}
      </div>
      <Select label="Academic level" value={profile.level} onChange={(e) => set("level", e.target.value as EditingProfile["level"])}>
        {ACADEMIC_LEVELS.map((l) => (
          <option key={l.id} value={l.id}>
            {l.label}
          </option>
        ))}
      </Select>
      <div>
        <span className="mb-1 block text-xs font-medium text-ink-500">Editing intensity</span>
        <div className="grid grid-cols-3 rounded-md border border-ink-200 bg-ink-50 p-0.5" role="radiogroup" aria-label="Editing intensity">
          {INTENSITIES.map((i) => (
            <button
              key={i.id}
              role="radio"
              aria-checked={profile.intensity === i.id}
              title={i.hint}
              onClick={() => set("intensity", i.id)}
              className={cx(
                "rounded px-2 py-1 text-xs font-medium",
                profile.intensity === i.id ? "bg-white text-ink-900 shadow-sm ring-1 ring-ink-150" : "text-ink-500 hover:text-ink-800",
              )}
            >
              {i.label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-ink-400">{INTENSITIES.find((i) => i.id === profile.intensity)?.hint}</p>
      </div>
      <Select label="Writing style" value={profile.style} onChange={(e) => set("style", e.target.value as EditingProfile["style"])}>
        {STYLES.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </Select>
      <Select label="Citation format" value={profile.citationFormat} onChange={(e) => set("citationFormat", e.target.value as EditingProfile["citationFormat"])}>
        {CITATION_FORMATS.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </Select>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-ink-500">Protected terms (one per line)</span>
        <textarea
          rows={3}
          value={glossary}
          onChange={(e) => setGlossary(e.target.value)}
          onBlur={() =>
            set(
              "glossary",
              [...new Set(glossary.split(/\n|;/).map((s) => s.trim()).filter(Boolean))].slice(0, 200).map((s) => s.slice(0, 120)),
            )
          }
          placeholder={"e.g. habitus\nDasein\nlongue durée"}
          className="w-full rounded-md border border-ink-200 px-2.5 py-1.5 text-sm focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-100"
        />
      </label>
    </div>
  );
}

export function ConfigPanel({ profile, onProfile, mode, onMode, onRun, running, disabledReason }: Props) {
  return (
    <>
      <Section title="Editing mode">
        <div className="space-y-1.5" role="radiogroup" aria-label="Editing mode">
          {MODES.map((m) => (
            <button
              key={m.id}
              role="radio"
              aria-checked={mode === m.id}
              onClick={() => onMode(m.id)}
              className={cx(
                "flex w-full items-start gap-2.5 rounded-md border px-2.5 py-2 text-left",
                mode === m.id ? "border-accent-500 bg-accent-50" : "border-ink-150 hover:border-ink-300",
              )}
            >
              <span
                className={cx(
                  "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-semibold",
                  mode === m.id ? "bg-accent-600 text-white" : "bg-ink-100 text-ink-600",
                )}
              >
                {m.letter}
              </span>
              <span>
                <span className="block text-sm font-medium text-ink-900">{m.label}</span>
                <span className="block text-xs leading-snug text-ink-500">{m.short}</span>
              </span>
            </button>
          ))}
        </div>
        <Button variant="primary" className="mt-3 w-full" onClick={onRun} disabled={running || !!disabledReason} title={disabledReason ?? undefined}>
          {running ? <Spinner /> : <Icon d={ICONS.sparkle} />}
          {running ? "Editing…" : "Edit with Claude"}
        </Button>
        {disabledReason && !running && <p className="mt-1.5 text-[11px] text-ink-500">{disabledReason}</p>}
        <p className="mt-2 text-[11px] leading-snug text-ink-400">
          Nothing is changed in your document until you review and accept the edits.
        </p>
      </Section>
      <Section title="Editing configuration">
        <ProfileFields profile={profile} onProfile={onProfile} />
      </Section>
    </>
  );
}
