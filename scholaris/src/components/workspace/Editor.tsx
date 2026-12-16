"use client";
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { quickStats } from "@/lib/text/stats";
import { Icon, ICONS } from "../AppShell";
import { Button, Dialog, Spinner } from "../ui";

interface Props {
  text: string;
  onType: (t: string) => void;
  onReplace: (t: string, label: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUpload: (file: File) => Promise<void>;
  maxChars: number;
  readOnly?: boolean;
}

export function Editor({ text, onType, onReplace, onUndo, onRedo, canUndo, canRedo, onUpload, maxChars, readOnly }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const [uploading, setUploading] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [pasteError, setPasteError] = useState<string | null>(null);
  const stats = useMemo(() => quickStats(text), [text]);
  const over = text.length > maxChars;

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    const mod = e.metaKey || e.ctrlKey;
    if (!mod) return;
    const key = e.key.toLowerCase();
    if (key === "z" && !e.shiftKey) {
      e.preventDefault();
      onUndo();
    } else if ((key === "z" && e.shiftKey) || key === "y") {
      e.preventDefault();
      onRedo();
    }
  }

  async function pasteFromClipboard() {
    setPasteError(null);
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip) return setPasteError("The clipboard is empty.");
      const el = areaRef.current;
      if (el && text) {
        const next = text.slice(0, el.selectionStart) + clip + text.slice(el.selectionEnd);
        onReplace(next, "paste");
      } else onReplace(clip, "paste");
    } catch {
      setPasteError("Clipboard access was blocked by the browser — use Ctrl/⌘+V in the editor instead.");
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-1 border-b border-ink-150 px-4 py-1.5">
        <Button variant="ghost" size="sm" onClick={pasteFromClipboard} disabled={readOnly} title="Paste text from clipboard">
          <Icon d={ICONS.clipboard} /> Paste
        </Button>
        <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()} disabled={readOnly || uploading} title="Upload .txt, .md or .docx">
          {uploading ? <Spinner /> : <Icon d={ICONS.upload} />} Upload
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".txt,.md,.docx,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setUploading(true);
            try {
              await onUpload(f);
            } finally {
              setUploading(false);
            }
          }}
        />
        <Button variant="ghost" size="sm" onClick={() => setConfirmClear(true)} disabled={readOnly || !text} title="Clear the editor">
          <Icon d={ICONS.trash} /> Clear
        </Button>
        <span className="mx-1 h-4 w-px bg-ink-200" />
        <Button variant="ghost" size="sm" onClick={onUndo} disabled={!canUndo || readOnly} title="Undo (Ctrl/⌘+Z)" aria-label="Undo">
          <Icon d={ICONS.undo} />
        </Button>
        <Button variant="ghost" size="sm" onClick={onRedo} disabled={!canRedo || readOnly} title="Redo (Ctrl/⌘+Shift+Z)" aria-label="Redo">
          <Icon d={ICONS.redo} />
        </Button>
        <div className="ml-auto flex items-center gap-3 text-xs tabular-nums text-ink-500" aria-live="polite">
          <span>{stats.words.toLocaleString()} words</span>
          <span className={over ? "font-medium text-red-600" : ""} title={`Limit per edit: ${maxChars.toLocaleString()}`}>
            {stats.characters.toLocaleString()} characters
          </span>
          <span>{stats.paragraphs} paragraphs</span>
        </div>
      </div>
      {pasteError && <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-900">{pasteError}</div>}
      {over && (
        <div className="border-b border-red-200 bg-red-50 px-4 py-1.5 text-xs text-red-800">
          The text exceeds the {maxChars.toLocaleString()}-character limit for one edit. Split it into sections (e.g. one chapter per document).
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <textarea
          ref={areaRef}
          value={text}
          readOnly={readOnly}
          onChange={(e) => onType(e.target.value)}
          onKeyDown={onKeyDown}
          spellCheck
          placeholder={"Paste or write your academic text here, or upload a .docx / .txt file.\n\nSeparate paragraphs with a blank line. Lines starting with “# ” are treated as headings on export."}
          className="prose-academic mx-auto block h-full min-h-[60vh] w-full max-w-3xl resize-none bg-transparent px-6 py-8 text-ink-900 placeholder:font-sans placeholder:text-sm placeholder:text-ink-400 focus:outline-none md:px-10"
          aria-label="Document text"
        />
      </div>
      <Dialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title="Clear the editor?"
        footer={
          <>
            <Button onClick={() => setConfirmClear(false)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                onReplace("", "clear");
                setConfirmClear(false);
              }}
            >
              Clear text
            </Button>
          </>
        }
      >
        The text is removed from the editor. You can bring it back with Undo, and every version submitted for editing stays in the version history.
      </Dialog>
    </div>
  );
}
