import "server-only";

import { studentUrl } from "@/lib/help/address";
import { PHOTOS, photoPath } from "@/lib/help/photos";
import { allRows } from "@/lib/supabase/all-rows";
import type { createClient } from "@/lib/supabase/server";
import {
  ENTRY_COLS,
  ISSUE_COLS,
  type About,
  type Entry,
  type HelpSetup,
  type HistoryEntry,
  type SameSender,
  type Issue,
  type IssueDetail,
  type IssuesSetup,
} from "@/lib/issues/types";

type Client = Awaited<ReturnType<typeof createClient>>;

export async function getIssuesSetup(supabase: Client): Promise<IssuesSetup> {
  const [setup, help] = await Promise.all([supabase.rpc("student_issues_setup"), supabase.rpc("student_help_setup")]);
  const error = setup.error ?? help.error;
  if (error) throw new Error(error.message);
  return { ...(setup.data as Omit<IssuesSetup, "help">), help: { ...(help.data as Omit<HelpSetup, "url">), url: studentUrl() } };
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
  const [photo, sender] = await Promise.all([
    rest.photo ? supabase.storage.from(PHOTOS).createSignedUrl(photoPath(id), 600) : null,
    rest.from_student ? supabase.rpc("student_help_sender", { p_id: id }) : null,
  ]);
  return { issue: rest, sheet: sheet as IssueDetail["sheet"], entries: entries.data as Entry[], about: about.data as About, photo: photo?.data?.signedUrl ?? null, sender: (sender?.data ?? null) as SameSender | null };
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
