import type { WorkIssueCategory, WorkIssueKind, WorkIssueState } from "@/lib/supabase/database.types";

export type IssueView = {
  id: string;
  kind: WorkIssueKind;
  category: WorkIssueCategory;
  state: WorkIssueState;
  note: string | null;
  version: number;
  reopened: number;
  createdAt: string;
};

export const BLOCKER_CATEGORIES: WorkIssueCategory[] = ["missing_info", "waiting_on_someone", "file_problem", "tools", "other"];
export const CORRECTION_CATEGORIES: WorkIssueCategory[] = ["accuracy", "format", "missing_part", "language", "other"];

export const CATEGORY_LABEL: Record<WorkIssueCategory, string> = {
  missing_info: "Missing information",
  waiting_on_someone: "Waiting on someone",
  file_problem: "File problem",
  tools: "Tools or access",
  accuracy: "Accuracy",
  format: "Format or layout",
  missing_part: "Missing part",
  language: "Language",
  other: "Other",
};

export const STATE_LABEL: Record<WorkIssueState, string> = { open: "Open", acknowledged: "Seen", resolved: "Resolved" };

type Row = {
  id: string;
  kind: WorkIssueKind;
  category: WorkIssueCategory;
  state: WorkIssueState;
  note: string | null;
  version: number;
  reopened: number;
  created_at: string;
};

export const toIssueView = (r: Row): IssueView => ({
  id: r.id,
  kind: r.kind,
  category: r.category,
  state: r.state,
  note: r.note,
  version: r.version,
  reopened: r.reopened,
  createdAt: r.created_at,
});

/** Open first, then newest. */
export const sortIssues = (list: IssueView[]) =>
  [...list].sort((a, b) => Number(a.state === "resolved") - Number(b.state === "resolved") || b.createdAt.localeCompare(a.createdAt));

/** Kinds of problem, most frequent first, split into blockers and corrections. */
export function recurringProblems(rows: { kind: WorkIssueKind; category: WorkIssueCategory }[]) {
  const by = new Map<WorkIssueCategory, { category: WorkIssueCategory; blockers: number; corrections: number; total: number }>();
  for (const r of rows) {
    const p = by.get(r.category) ?? { category: r.category, blockers: 0, corrections: 0, total: 0 };
    if (r.kind === "blocker") p.blockers += 1;
    else p.corrections += 1;
    p.total += 1;
    by.set(r.category, p);
  }
  return [...by.values()].sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));
}

/** A blocker or correction on My Day: one I raised, or one I have to act on. */
export type MyIssue = {
  id: string;
  kind: WorkIssueKind;
  category: WorkIssueCategory;
  state: WorkIssueState;
  title: string;
  href: string;
  raisedByMe: boolean;
};

type MyIssueRow = {
  id: string;
  kind: WorkIssueKind;
  category: WorkIssueCategory;
  state: WorkIssueState;
  raised_by: string | null;
  task: { title: string } | null;
  stage: { paper: { id: string; title: string } | null } | null;
  submission: { id: string; title: string } | null;
};

export function toMyIssue(me: string, r: MyIssueRow): MyIssue {
  const raisedByMe = r.raised_by === me;
  const [title, href] = r.task
    ? [r.task.title, raisedByMe ? "/tasks" : "/admin/tasks"]
    : r.stage?.paper
      ? [r.stage.paper.title, `/papers/${r.stage.paper.id}`]
      : r.submission
        ? [r.submission.title, `/work/${r.submission.id}`]
        : ["Work you can't open any more", "/dashboard"];
  return { id: r.id, kind: r.kind, category: r.category, state: r.state, title, href, raisedByMe };
}
