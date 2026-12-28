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

export function getOpenIssues(supabase: Client): Promise<Issue[]> {
  return allRows<Issue>((from, to) =>
    supabase.from("student_issues").select(ISSUE_COLS).eq("state", "open").is("removed_at", null).order("no").range(from, to),
  );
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
    .select(`${ENTRY_COLS}, issue:student_issues!inner(id, student_name, kind, details, tutes, state)`)
    .is("removed_at", null)
    .is("issue.removed_at", null);
  if (person) q = q.eq("author", person);
  const { data, error } = await q
    .order("at", { ascending: false, nullsFirst: false })
    .order("id", { ascending: false })
    .range(skip, skip + HISTORY_PAGE - 1);
  return error ? null : (data as unknown as HistoryEntry[]);
}
