import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { monthKeyToDate, shiftMonth } from "@/lib/core/month";
import { toMyIssue, type MyIssue } from "@/lib/work/issues";
import { buildAgenda, type AgendaItem, type ReturnedRow, type StageRow, type TaskRow } from "@/lib/agenda/build";

type Client = SupabaseClient<Database>;

/**
 * The member's open work: paper stages, tasks without a stage and work sent back
 * in this pay month or the one before. Every query is limited to the member.
 */
export async function getMyAgenda(client: Client, me: string, payMonth: string): Promise<AgendaItem[]> {
  const [stages, tasks, returned] = await Promise.all([
    client
      .from("paper_stages")
      .select("id, owner_id, stage, status, start_date, due_date, due_at, paper:papers(id, title, status)")
      .eq("owner_id", me)
      .in("status", ["waiting", "in_progress"]),
    client
      .from("tasks")
      .select("id, assignee_id, title, due_date, priority, paper_stage_id, sent_back_at, fix_note")
      .eq("assignee_id", me)
      .eq("status", "open")
      .is("paper_stage_id", null),
    client
      .from("submissions")
      .select("id, user_id, title, date_done")
      .eq("user_id", me)
      .eq("status", "rejected")
      .in("work_month", [monthKeyToDate(shiftMonth(payMonth, -1)), monthKeyToDate(payMonth)]),
  ]);
  const failed = stages.error ?? tasks.error ?? returned.error;
  if (failed) throw new Error(failed.message);
  return buildAgenda(me, {
    stages: (stages.data ?? []) as unknown as StageRow[],
    tasks: (tasks.data ?? []) as TaskRow[],
    returned: (returned.data ?? []) as ReturnedRow[],
  });
}

/** Open blockers and corrections I raised or must act on, newest first. */
export async function getMyIssues(client: Client, me: string): Promise<MyIssue[]> {
  const { data, error } = await client
    .from("work_issues")
    .select(
      "id, kind, category, state, raised_by, task:tasks(title), stage:paper_stages(paper:papers(id, title)), submission:submissions(id, title)",
    )
    .or(`raised_by.eq.${me},owner_id.eq.${me}`)
    .neq("state", "resolved")
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as Parameters<typeof toMyIssue>[1][]).map((r) => toMyIssue(me, r));
}
