"use client";

import { Badge } from "@/components/ui/badge";
import type { PillOption } from "@/components/rare-ui/pill-switcher";
import type { Centre } from "@/lib/marks/details-queries";
import type { Score } from "@/lib/marks/score";
import type { EntryStatus, Me, Part, TeamMember } from "@/lib/marks/types";
import { cn } from "@/lib/utils";

export { WROTE } from "@/lib/marks/score";

/** 51.75, and 51 rather than 51.00. */
export const markText = (n: number | null) => (n === null ? "" : String(n));
export const entryText = (e: { status: EntryStatus; marks: number | null }) =>
  e.status === "marked" ? markText(e.marks) : e.status === "missing" ? "Did not write" : "Waiting";

/** Marks line up in mono; words do not. */
export function EntryText({ entry }: { entry: { status: EntryStatus; marks: number | null } }) {
  return <span className={entry.status === "marked" ? "font-mono tabular-nums" : undefined}>{entryText(entry)}</span>;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const GRADE: Record<string, string> = {
  A: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  B: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  C: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  S: "bg-amber-500/20 text-amber-800 dark:text-amber-300",
};

/** The same grades as solid marks in a chart. Checked to stay apart for colour blind readers, light and dark. */
const GRADE_FILL: Record<string, string> = { A: "bg-emerald-600", B: "bg-sky-600", C: "bg-violet-600", S: "bg-amber-600", F: "bg-rose-600" };
export const gradeFill = (grade: string) => GRADE_FILL[grade] ?? "bg-muted-foreground";

export const gradeTint = (grade: string | null) => GRADE[grade ?? ""] ?? "bg-destructive/10 text-destructive";

/** The grade is never shown without the real mark beside it, so this takes both. */
export function FinalMark({ score, className }: { score: Score; className?: string }) {
  if (score.state === "absent") return <span className={cn("text-muted-foreground text-sm", className)}>Absent</span>;
  if (score.state !== "complete") return null;
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span className="font-mono tabular-nums">{markText(score.total)}</span>
      <Badge variant="secondary" className={gradeTint(score.grade)}>
        {score.grade}
      </Badge>
    </span>
  );
}

/** The halls someone can put a paper in: a marker only their own, an Operator every one or none. */
export const hallChoices = (me: Me, centres: Centre[], chosen: string | null, none?: string): PillOption[] =>
  me.halls ? centres.filter((c) => me.halls!.includes(c.id)).map((c) => ({ value: c.id, label: c.name })) : centreOptions(centres, chosen, none);

export const hallNames = (member: TeamMember, centres: Centre[]) =>
  member.halls ? centres.filter((c) => member.halls!.includes(c.id)).map((c) => c.name).join(", ") : "every hall";

/** Halls for a switcher. One no longer in use shows only where it is already chosen. */
export function centreOptions(centres: Centre[], chosen: string | null, none = "No hall"): PillOption[] {
  return [
    { value: "", label: none },
    ...centres.filter((c) => c.active || c.id === chosen).map((c) => ({ value: c.id, label: c.name })),
  ];
}

export const shortPart = (p: Part) => (p.kind === "mcq" ? "MCQ" : p.kind === "essay" ? "Essay" : p.name);

export type People = ReadonlyMap<string, TeamMember>;
export const nameIn = (people: People, id: string | null) => (id ? (people.get(id)?.fullName ?? "another marker") : null);

/** Away today, or the next day off within two weeks. */
export function dayOff(member: TeamMember, today: string): "today" | "soon" | null {
  if (!member.daysOff.length) return null;
  return member.daysOff.some((d) => d.from <= today && d.to >= today) ? "today" : "soon";
}
