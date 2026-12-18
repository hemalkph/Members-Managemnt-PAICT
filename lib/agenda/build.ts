// One member's agenda, built from the records the app already keeps: paper
// stages, open tasks and work sent back. My Day and My week both read it.

import type { PaperStageName } from "@/lib/supabase/database.types";
import { formatDay, formatDayRange } from "@/lib/core/format";
import { dateInColombo } from "@/lib/core/month";
import { STAGE_LABEL } from "@/lib/papers";
import { SHIFT_KIND_LABEL, clockRange } from "@/lib/sessions/time";

/** My week's views, kept in the URL as ?view=. Week is the default. */
export const WEEK_VIEWS = ["agenda", "week", "month"] as const;
export type WeekView = (typeof WEEK_VIEWS)[number];

export type AgendaItem = {
  /** Unique across kinds. */
  key: string;
  kind: "stage" | "task" | "returned" | "shift";
  id: string;
  title: string;
  sub: string;
  href: string;
  /** First and last work day in Colombo ("YYYY-MM-DD"), null when undated. */
  first: string | null;
  last: string | null;
  /** A picked due time, when there is one. */
  dueAt: string | null;
  /** waiting: a stage that starts when the one before is done. fix: a task sent back to fix. */
  state: "open" | "waiting" | "fix" | "returned";
  high: boolean;
  /** Only open tasks can be marked done from a row. */
  canFinish: boolean;
};

export type StageRow = {
  id: string;
  owner_id: string;
  stage: PaperStageName;
  status: "waiting" | "in_progress";
  start_date: string | null;
  due_date: string | null;
  due_at: string | null;
  paper: { id: string; title: string; status: string } | null;
};

export type TaskRow = {
  id: string;
  assignee_id: string;
  title: string;
  due_date: string | null;
  priority: "normal" | "high";
  paper_stage_id: string | null;
  sent_back_at: string | null;
  fix_note: string | null;
};

export type ReturnedRow = { id: string; user_id: string; title: string; date_done: string | null };

/** A published duty of mine. */
export type ShiftRow = {
  id: string;
  assignee_id: string | null;
  kind: keyof typeof SHIFT_KIND_LABEL;
  venue: string;
  starts_at: string;
  ends_at: string;
  finished_at: string | null;
};

/** Builds the member's items. Rows that belong to someone else are dropped, whatever the query returned. */
export function buildAgenda(
  me: string,
  rows: { stages: StageRow[]; tasks: TaskRow[]; returned: ReturnedRow[]; shifts?: ShiftRow[] },
): AgendaItem[] {
  const stages = rows.stages.filter((s) => s.owner_id === me && s.paper?.status === "in_progress");

  const fromStages = stages.map((s): AgendaItem => {
    // A picked time decides the day in Colombo, so 1:30 am on the 18th is the 18th.
    const last = s.due_at ? dateInColombo(s.due_at) : (s.due_date ?? s.start_date);
    const first = s.start_date ?? last;
    return {
      key: `stage:${s.id}`,
      kind: "stage",
      id: s.id,
      title: `${STAGE_LABEL[s.stage]} – ${s.paper!.title}`,
      sub:
        (first || last ? `Work days ${formatDayRange(first, last)}` : "No dates yet") +
        (s.status === "waiting" ? " · starts when the stage before is done" : ""),
      href: `/papers/${s.paper!.id}`,
      first: first && last && first > last ? last : first,
      last,
      dueAt: s.due_at,
      state: s.status === "waiting" ? "waiting" : "open",
      high: false,
      canFinish: false,
    };
  });

  // A stage's own task is the stage: count it once.
  const fromTasks = rows.tasks
    .filter((t) => t.assignee_id === me && !t.paper_stage_id)
    .map(
      (t): AgendaItem => ({
        key: `task:${t.id}`,
        kind: "task",
        id: t.id,
        title: t.title,
        sub: t.sent_back_at ? (t.fix_note ? `To fix: ${t.fix_note}` : "Sent back to fix") : t.due_date ? `Due ${formatDay(t.due_date)}` : "No due date",
        href: `/work/new?task=${t.id}`,
        first: t.due_date,
        last: t.due_date,
        dueAt: null,
        state: t.sent_back_at ? "fix" : "open",
        high: t.priority === "high",
        canFinish: true,
      }),
    );

  const fromReturned = rows.returned
    .filter((r) => r.user_id === me)
    .map(
      (r): AgendaItem => ({
        key: `returned:${r.id}`,
        kind: "returned",
        id: r.id,
        title: r.title,
        sub: "Sent back from review",
        href: `/work/${r.id}/edit`,
        first: null,
        last: null,
        dueAt: null,
        state: "returned",
        high: false,
        canFinish: false,
      }),
    );

  const fromShifts = (rows.shifts ?? [])
    .filter((s) => s.assignee_id === me && !s.finished_at)
    .map((s): AgendaItem => {
      const day = dateInColombo(s.starts_at);
      return {
        key: `shift:${s.id}`,
        kind: "shift",
        id: s.id,
        title: `${SHIFT_KIND_LABEL[s.kind]} duty`,
        sub: clockRange(s.starts_at, s.ends_at) + (s.venue ? ` · ${s.venue}` : ""),
        href: `/dashboard/duty/${s.id}`,
        first: day,
        last: day,
        dueAt: s.starts_at,
        state: "open",
        high: false,
        canFinish: false,
      };
    });

  return [...fromStages, ...fromTasks, ...fromReturned, ...fromShifts];
}

const byUrgency = (a: AgendaItem, b: AgendaItem) =>
  Number(b.high) - Number(a.high) ||
  (a.last ?? "9999").localeCompare(b.last ?? "9999") ||
  (a.dueAt ?? "~").localeCompare(b.dueAt ?? "~") ||
  a.title.localeCompare(b.title);

export const isOverdue = (i: AgendaItem, today: string) => Boolean(i.last && i.last < today && i.state !== "waiting");

/** Items on a day: dated work whose window covers it. Overdue work is listed apart, never on a day. */
export function itemsOn(items: AgendaItem[], day: string, today: string): AgendaItem[] {
  return items
    .filter((i) => i.first && i.last && i.first <= day && day <= i.last && !isOverdue(i, today))
    .sort(byUrgency);
}

export type MyDay = {
  overdue: AgendaItem[];
  today: AgendaItem[];
  fix: AgendaItem[];
  returned: AgendaItem[];
  undated: AgendaItem[];
};

/** My Day groups. Each item lands in one group only. */
export function groupMyDay(items: AgendaItem[], today: string): MyDay {
  const fix = items.filter((i) => i.state === "fix").sort(byUrgency);
  const rest = items.filter((i) => i.state !== "fix");
  return {
    overdue: rest.filter((i) => isOverdue(i, today)).sort(byUrgency),
    today: itemsOn(rest, today, today),
    fix,
    returned: rest.filter((i) => i.kind === "returned"),
    undated: rest.filter((i) => i.kind !== "returned" && !i.first).sort(byUrgency),
  };
}
