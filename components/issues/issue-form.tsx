"use client";

import { useState } from "react";
import { usualWords } from "@/lib/issues/rules";
import { monthTutes, tuteName } from "@/lib/issues/tutes";
import { ISSUE_KINDS, KIND, type Issue, type IssueKind } from "@/lib/issues/types";
import { Mark, Pick } from "./ui";

export type Draft = {
  name: string;
  phone: string;
  student_no: string;
  year: number | null;
  kind: IssueKind | null;
  tutes: string[];
  details: string;
};

/** Tutes to pick from: the ones students miss most now, this month's and the last ones, then the whole shelf. */
export function tuteChoices(issues: Issue[], shelf: string[], today: string): string[] {
  const often = new Map<string, number>();
  for (const i of issues) for (const t of i.tutes) often.set(t, (often.get(t) ?? 0) + 1);
  const names = [...[...often].sort((a, b) => b[1] - a[1]).map(([t]) => t), ...monthTutes(today, 3), ...shelf];
  return names.filter((n, i) => names.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i);
}

const FIRST = 9;

/** Who wrote and what is wrong. Used to add an issue and to correct one. */
export function IssueForm({
  draft,
  set,
  askWho,
  issues,
  shelf,
  today,
  focus,
}: {
  draft: Draft;
  set: (part: Partial<Draft>) => void;
  /** Ask for the name, number and year too (someone new, or a correction). */
  askWho: boolean;
  issues: Issue[];
  shelf: string[];
  today: string;
  focus?: "name" | "phone" | "kind";
}) {
  const [all, setAll] = useState(false);
  const [other, setOther] = useState("");
  const choices = tuteChoices(issues, shelf, today);
  const shown = [...new Set([...choices.slice(0, all ? undefined : FIRST), ...draft.tutes])];
  const year = Number(today.slice(0, 4));
  const words = draft.kind ? usualWords(issues, draft.kind, KIND[draft.kind].words) : [];

  const toggle = (t: string) => set({ tutes: draft.tutes.includes(t) ? draft.tutes.filter((x) => x !== t) : [...draft.tutes, t] });
  const addOther = () => {
    const name = tuteName(other, choices);
    if (name && !draft.tutes.includes(name)) set({ tutes: [...draft.tutes, name] });
    setOther("");
  };

  return (
    <div className="si-form">
      {askWho && (
        <div className="si-who">
          <label className="si-field">
            <span>Name</span>
            <input value={draft.name} onChange={(e) => set({ name: e.target.value })} maxLength={160} autoComplete="off" autoFocus={focus === "name"} />
          </label>
          <label className="si-field">
            <span>WhatsApp number</span>
            <input
              value={draft.phone}
              onChange={(e) => set({ phone: e.target.value })}
              inputMode="tel"
              maxLength={30}
              autoComplete="off"
              autoFocus={focus === "phone"}
            />
          </label>
          <fieldset className="si-picks">
            <legend>A/L year</legend>
            {[...new Set([year, year + 1, year + 2, draft.year ?? year])].sort().map((y) => (
              <Pick key={y} on={draft.year === y} onClick={() => set({ year: draft.year === y ? null : y })}>
                {y}
              </Pick>
            ))}
          </fieldset>
        </div>
      )}

      <fieldset className="si-picks">
        <legend>What is wrong?</legend>
        {ISSUE_KINDS.map((k, i) => (
          <Pick
            key={k}
            data-kind={k}
            on={draft.kind === k}
            autoFocus={focus === "kind" && i === 0}
            onClick={() => set({ kind: k, ...(k !== "tute" && { tutes: [] }) })}
          >
            <Mark kind={k} />
            {KIND[k].label}
          </Pick>
        ))}
      </fieldset>

      {draft.kind === "tute" && (
        <fieldset className="si-picks" data-kind="tute">
          <legend>Which tute?</legend>
          {shown.map((t) => (
            <Pick key={t} on={draft.tutes.includes(t)} onClick={() => toggle(t)}>
              {t}
            </Pick>
          ))}
          {!all && choices.length > FIRST && (
            <button type="button" className="si-link" onClick={() => setAll(true)}>
              All {choices.length}
            </button>
          )}
          <input
            className="si-other"
            value={other}
            placeholder="Another tute"
            aria-label="Another tute"
            maxLength={120}
            onChange={(e) => setOther(e.target.value)}
            onBlur={addOther}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !other.trim()) return;
              e.preventDefault();
              addOther();
            }}
          />
        </fieldset>
      )}

      {draft.kind && (
        <div className="si-words" data-kind={draft.kind}>
          {words.length > 0 && (
            <div className="si-picks">
              {words.map((w) => (
                <Pick key={w} on={draft.details === w} onClick={() => set({ details: draft.details === w ? "" : w })}>
                  {w}
                </Pick>
              ))}
            </div>
          )}
          <input
            className="si-input"
            value={draft.details}
            onChange={(e) => set({ details: e.target.value })}
            placeholder={draft.kind === "tute" ? "Anything to add?" : "What did the student say?"}
            aria-label={draft.kind === "tute" ? "Anything to add?" : "What did the student say?"}
            maxLength={1000}
          />
        </div>
      )}
    </div>
  );
}
