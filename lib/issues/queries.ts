import "server-only";

import { allRows } from "@/lib/supabase/all-rows";
import type { createClient } from "@/lib/supabase/server";
import {
  ENTRY_COLS,
  ISSUE_COLS,
  type About,
  type Entry,
  type HistoryEntry,
  type Issue,
  type IssueDetail,
  type IssuesSetup,
} from "@/lib/issues/types";

type Client = Awaited<ReturnType<typeof createClient>>;

export async function getIssuesSetup(supabase: Client): Promise<IssuesSetup> {
  const { data, error } = await supabase.rpc("student_issues_setup");
  if (error) throw new Error(error.message);
  return data as IssuesSetup;
}

/** Resolved issues leave the page after this many days without a change. The page can still ask for all of them. */
const RESOLVED_DAYS = 90;

export async function getIssues(supabase: Client, all: boolean): Promise<{ issues: Issue[]; older: number }> {
  const since = new Date(Date.now() - RESOLVED_DAYS * 86_400_000).toISOString();
  const table = () => supabase.from("student_issues");
  const [issues, old] = await Promise.all([
    allRows<Issue>((from, to) => {
      const q = table().select(ISSUE_COLS).is("removed_at", null);
      return (all ? q : q.or(`state.eq.open,updated_at.gte.${since}`)).order("no").range(from, to);
    }),
    all ? null : table().select("id", { count: "exact", head: true }).is("removed_at", null).eq("state", "solved").lt("updated_at", since),
  ]);
  return { issues, older: old?.count ?? 0 };
}

export async function getIssue(supabase: Client, id: string): Promise<IssueDetail | null> {
  const [issue, entries, about] = await Promise.all([
    supabase.from("student_issues").select(`${ISSUE_COLS}, sheet`).eq("id", id).maybeSingle(),
    supabase.from("student_issue_entries").select(ENTRY_COLS).eq("issue_id", id).is("removed_at", null).order("id"),
    supabase.rpc("student_issue_about", { p_id: id }),
  ]);
  if (issue.error || entries.error || about.error || !issue.data) return null;
  const { sheet, ...rest } = issue.data;
  return { issue: rest, sheet: sheet as IssueDetail["sheet"], entries: entries.data as Entry[], about: about.data as About };
}

export const HISTORY_PAGE = 60;

/** What people did, newest first. Rows solved in the Excel sheet have no time and come last. */
export async function getIssueHistory(supabase: Client, person: string | null, skip: number): Promise<HistoryEntry[] | null> {
  let q = supabase
    .from("student_issue_entries")
    .select(`${ENTRY_COLS}, issue:student_issues!inner(id, ticket, student_name, kind, details, tutes)`)
    .is("removed_at", null)
    .is("issue.removed_at", null);
  if (person) q = q.eq("author", person);
  const { data, error } = await q
    .order("at", { ascending: false, nullsFirst: false })
    .order("id", { ascending: false })
    .range(skip, skip + HISTORY_PAGE - 1);
  return error ? null : (data as unknown as HistoryEntry[]);
}
