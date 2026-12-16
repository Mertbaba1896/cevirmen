"use client";
import { useCallback, useRef, useState } from "react";

const LIMIT = 300;
const COALESCE_MS = 900;

/**
 * Undo/redo history for the editor. Typing is coalesced into one step per
 * pause; programmatic changes (upload, clear, apply) are always their own step,
 * so they can be undone.
 */
export function useTextHistory(initial: string) {
  const [state, setState] = useState({ past: [] as string[], present: initial, future: [] as string[] });
  const lastTyping = useRef(0);

  const set = useCallback((next: string, kind: "typing" | "replace" = "replace") => {
    setState((s) => {
      if (next === s.present) return s;
      const t = Date.now();
      const coalesce = kind === "typing" && t - lastTyping.current < COALESCE_MS && s.past.length > 0;
      lastTyping.current = kind === "typing" ? t : 0;
      return {
        past: coalesce ? s.past : [...s.past, s.present].slice(-LIMIT),
        present: next,
        future: [],
      };
    });
  }, []);

  const undo = useCallback(() => {
    lastTyping.current = 0;
    setState((s) => (s.past.length ? { past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future] } : s));
  }, []);

  const redo = useCallback(() => {
    lastTyping.current = 0;
    setState((s) => (s.future.length ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) } : s));
  }, []);

  const reset = useCallback((value: string) => {
    lastTyping.current = 0;
    setState({ past: [], present: value, future: [] });
  }, []);

  return { text: state.present, set, undo, redo, reset, canUndo: state.past.length > 0, canRedo: state.future.length > 0 };
}
