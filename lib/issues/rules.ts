// What needs whom, in which order, and which issues are the same problem. No database here.

import type { Issue, IssueJob, Teammate } from "@/lib/issues/types";

/** A student waiting longer than this many days is waiting too long. */
export const LATE_DAYS = 3;

const dayNo = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
export const daysWaiting = (i: Pick<Issue, "waiting_since">, today: string) => Math.max(0, dayNo(today) - dayNo(i.waiting_since));
export const isLate = (i: Pick<Issue, "waiting_since">, today: string) => daysWaiting(i, today) > LATE_DAYS;

/** "today", "5 days", "3 weeks", "2 months". */
export function waited(days: number): string {
  if (days < 1) return "today";
  if (days < 14) return days === 1 ? "1 day" : `${days} days`;
  if (days < 61) return `${Math.floor(days / 7)} weeks`;
  return `${Math.floor(days / 30.4)} months`;
}

/** How far the colour runs along a row, 0 to 1. The first days move it most, a month fills it. */
export const waitShare = (days: number) => Math.min(1, Math.log1p(days) / Math.log1p(30));

/** The tutes this student still waits for. */
export const missing = (i: Pick<Issue, "tutes" | "tutes_done">) => i.tutes.filter((t) => !i.tutes_done.includes(t));

/** What is wrong, in one line. */
export function whatIsWrong(i: Pick<Issue, "kind" | "tutes" | "tutes_done" | "details">): string {
  const left = missing(i).length ? missing(i) : i.tutes;
  return left.length ? left.join(", ") : i.details;
}

/** Who has the issue. Someone who left the team no longer has it. */
export const holderOf = (i: Pick<Issue, "holder">, team: Teammate[]) => team.find((t) => t.id === i.holder) ?? null;

export const isLater = (i: Pick<Issue, "later_until">, today: string) => Boolean(i.later_until && i.later_until > today);

/** Late ones first, then the kind of work this person usually does, then who has waited longest. */
export function inOrder(issues: Issue[], job: IssueJob | null, today: string): Issue[] {
  const own = (i: Issue) => (job === null ? 0 : (i.kind === "lms") === (job === "lms") ? 0 : 1);
  return [...issues].sort(
    (a, b) =>
      Number(isLate(b, today)) - Number(isLate(a, today)) ||
      own(a) - own(b) ||
      a.waiting_since.localeCompare(b.waiting_since) ||
      a.no - b.no,
  );
}

export type Mine = { mine: Issue[]; waiting: Issue[]; later: Issue[] };

/** My list: what I have, what nobody has, and what I put off to another day. */
export function forMe(issues: Issue[], me: string, team: Teammate[], today: string): Mine {
  const job = team.find((t) => t.id === me)?.job ?? null;
  const open = inOrder(issues.filter((i) => i.state === "open" && !i.removed_at), job, today);
  const own = open.filter((i) => i.holder === me);
  return {
    mine: own.filter((i) => !isLater(i, today)),
    waiting: open.filter((i) => !holderOf(i, team)),
    later: own.filter((i) => isLater(i, today)),
  };
}

export type SameProblem = { key: string; kind: Issue["kind"]; title: string; tute: string | null; issues: Issue[] };

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Two or more students with the same problem, biggest group first. One student can be in two groups (two missing tutes). */
export function sameProblems(issues: Issue[]): SameProblem[] {
  const groups = new Map<string, SameProblem>();
  const put = (i: Issue, title: string, tute: string | null) => {
    if (!words(title)) return;
    const key = `${i.kind}:${words(title)}`;
    const g = groups.get(key) ?? { key, kind: i.kind, title, tute, issues: [] };
    g.issues.push(i);
    groups.set(key, g);
  };
  for (const i of issues) {
    if (i.state !== "open" || i.removed_at) continue;
    if (i.tutes.length) for (const t of missing(i)) put(i, t, t);
    else put(i, i.details, null);
  }
  return [...groups.values()].filter((g) => g.issues.length > 1).sort((a, b) => b.issues.length - a.issues.length || a.title.localeCompare(b.title));
}

/** The words people wrote more than once for this kind, so nobody types them again. */
export function usualWords(issues: Issue[], kind: Issue["kind"], base: string[]): string[] {
  const seen = new Map<string, { text: string; n: number }>();
  for (const i of issues) {
    if (i.kind !== kind || !i.details || i.details.length > 40) continue;
    const w = seen.get(words(i.details)) ?? { text: i.details, n: 0 };
    seen.set(words(i.details), { ...w, n: w.n + 1 });
  }
  const often = [...seen.values()].filter((w) => w.n > 1).sort((a, b) => b.n - a.n).map((w) => w.text);
  return [...new Set([...often, ...base])].slice(0, 5);
}

/** A name to use when writing to someone: the first word that is not only initials. */
export const callName = (name: string) => name.split(/[\s.]+/).find((w) => w.length > 2) ?? name;

/** The message that tells the student it is done. */
export function answerMessage(i: Pick<Issue, "student_name" | "kind">, body: string, tutes: string[], waybill: string): string {
  return [
    `Hello ${callName(i.student_name)}, this is the PA ICT team.`,
    tutes.length ? `Your tutes: ${tutes.join(", ")}.` : null,
    body ? `${body.replace(/[.\s]+$/, "")}.` : "This is done now.",
    waybill ? `Speed Post tracking number: ${waybill}` : null,
    "If anything is still wrong, reply here. Thank you.",
  ]
    .filter(Boolean)
    .join("\n");
}
