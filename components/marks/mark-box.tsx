"use client";

import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { SuffixNumberInput } from "@/components/21st/suffix-number-input";
import type { MarkSign } from "@/components/reactbits/status-mark";
import type { PaperState } from "@/components/marks/use-desk";
import { parseMark } from "@/lib/marks/mark-flow";
import type { Entry, EntryStatus } from "@/lib/marks/types";
import { cn } from "@/lib/utils";

export type MarkBoxHandle = {
  focus: () => void;
  /** Save what was typed. false when it is not a mark, and the box then says why. */
  commit: () => boolean;
  missing: () => void;
};

type Draft = { text: string; version: number } | null;

export const signOf = (entry: Entry, state: PaperState): MarkSign =>
  state === "clash" || state === "refused" ? "look" : (state ?? (entry.status === "waiting" ? "empty" : "saved"));

/**
 * The one box a mark is typed in. What is typed stays here until Enter or leaving the box, so the rest of
 * the page does no work while typing. Esc brings the saved mark back.
 */
export function MarkBox({
  ref,
  label,
  entry,
  max,
  compact = false,
  onCommit,
  onEnter,
  onEscape,
  onMove,
  onPasteList,
  onFocus,
  cell,
}: {
  ref?: Ref<MarkBoxHandle>;
  label: string;
  entry: Entry;
  max: number;
  compact?: boolean;
  /** `version` is the one on screen when the typing started. */
  onCommit: (status: EntryStatus, marks: number | null, version: number) => void;
  onEnter?: () => void;
  onEscape?: () => void;
  /** Arrow up and down. */
  onMove?: (by: 1 | -1) => void;
  /** Several lines were pasted. */
  onPasteList?: (text: string) => void;
  onFocus?: () => void;
  /** A name the list uses to find this box. */
  cell?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Draft>(null);
  // Enter saves and moves on, and moving on leaves the box before React has drawn again. The box must
  // already know then that there is nothing left to save.
  const live = useRef<Draft>(null);
  const [error, setError] = useState<string | null>(null);
  const text = draft?.text ?? (entry.status === "marked" ? String(entry.marks) : "");

  const change = (next: Draft) => {
    live.current = next;
    setDraft(next);
    setError(null);
  };
  const reset = () => change(null);
  const commit = () => {
    const draft = live.current;
    if (!draft) return true;
    if (!draft.text.trim()) {
      // Emptying a saved mark takes it back. The history keeps it.
      if (entry.status === "marked") onCommit("waiting", null, draft.version);
      reset();
      return true;
    }
    const mark = parseMark(draft.text, max);
    if (!mark.ok) {
      setError(mark.reason);
      return false;
    }
    onCommit("marked", mark.marks, draft.version);
    reset();
    return true;
  };
  const missing = () => {
    onCommit("missing", null, live.current?.version ?? entry.version);
    reset();
  };
  useImperativeHandle(ref, () => ({ focus: () => input.current?.focus(), commit, missing }));

  return (
    <span className="relative block">
      <SuffixNumberInput
        ref={input}
        suffix={compact ? undefined : `/ ${max}`}
        aria-label={`${label}, out of ${max}`}
        aria-invalid={Boolean(error)}
        data-cell={cell}
        placeholder={entry.status !== "missing" ? undefined : compact ? "Not written" : "Did not write"}
        value={text}
        onChange={(e) => change({ text: e.target.value, version: live.current?.version ?? entry.version })}
        onFocus={(e) => {
          e.currentTarget.select();
          onFocus?.();
        }}
        onBlur={commit}
        onPaste={(e) => {
          const pasted = e.clipboardData.getData("text");
          if (!onPasteList || !/[\r\n]\s*\S/.test(pasted)) return;
          e.preventDefault();
          onPasteList(pasted);
        }}
        onKeyDown={(e) => {
          if (e.metaKey || e.ctrlKey || e.altKey) return;
          if (e.key === "Enter") {
            e.preventDefault();
            if (commit()) onEnter?.();
          } else if (e.key === "Escape") {
            if (draft) {
              e.stopPropagation();
              reset();
            } else onEscape?.();
          } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && onMove) {
            e.preventDefault();
            if (commit()) onMove(e.key === "ArrowUp" ? -1 : 1);
          } else if (/^\p{L}$/u.test(e.key)) {
            // A letter is never part of a mark.
            e.preventDefault();
            if (e.key.toLowerCase() === "n" && !text) {
              missing();
              onEnter?.();
            }
          }
        }}
        className={cn("placeholder:font-sans placeholder:text-xs", compact && "h-8 px-2 md:text-sm", !compact && "h-12 text-xl")}
        groupClassName={compact ? "h-8" : "h-12"}
      />
      {error && (
        <span
          role="alert"
          className={cn(
            "text-destructive text-xs",
            compact ? "bg-popover absolute top-full left-0 z-10 rounded-md border px-2 py-1 whitespace-nowrap" : "mt-1 block",
          )}
        >
          {error}
        </span>
      )}
    </span>
  );
}
