import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { formatDate } from "@/lib/core/format";
import { getPaperDrafts } from "@/lib/papers/drafts";
import { getMemberRoles, getRatesForRoles } from "@/lib/organisation/structure";
import type { Database } from "@/lib/supabase/database.types";
import { defaultMonthId, listMonthFolders, listVideos } from "@/lib/work/drive";
import { isVideoRole } from "@/lib/work/drive-videos";
import { getMarkingRates } from "@/lib/work/marking";
import { deskMarking, loadMarkingPapers } from "@/lib/work/marking-desk";
import {
  buildSuggestions,
  type MarkingSource,
  type TaskSource,
  type VideoSource,
  type WorkSuggestion,
} from "@/lib/work/suggestion-rules";

type Client = SupabaseClient<Database>;

const DAY = 24 * 60 * 60 * 1000;

/**
 * Finished work the member has not logged: paper stages, tasks with a quantity, papers marked on
 * the Marks desk and unclaimed edited videos. Nothing is submitted here; the member confirms.
 */
export async function getWorkSuggestions(client: Client, userId: string): Promise<WorkSuggestion[]> {
  // Request time, for the 60 and 90 day windows.
  const now = Date.now();
  const roles = await getMemberRoles(client, userId);
  const roleIds = roles.map((r) => r.id);
  const [papers, tasks, rates, marking, video, dismissed] = await Promise.all([
    getPaperDrafts(client, userId),
    client
      .from("tasks")
      .select("id, title, completed_at, quantity, paper_stage_id, role_id, submissions(count)")
      .eq("assignee_id", userId)
      .eq("status", "done")
      .is("paper_stage_id", null)
      .not("quantity", "is", null)
      .not("role_id", "is", null)
      .gte("completed_at", new Date(now - 60 * DAY).toISOString())
      .order("completed_at", { ascending: false })
      .limit(50),
    getRatesForRoles(client, roleIds),
    markingSources(client, userId, now),
    roles.some((r) => isVideoRole(r.name)) ? videoSource(client) : Promise.resolve(null),
    client.from("work_suggestion_dismissals").select("ref, version").eq("user_id", userId),
  ]);

  const roleName = new Map(roles.map((r) => [r.id, r.name]));
  const taskSources: TaskSource[] = (tasks.data ?? []).map((t) => ({
    id: t.id,
    title: t.title,
    completedAt: t.completed_at,
    quantity: t.quantity,
    paperStage: Boolean(t.paper_stage_id),
    logged: (t.submissions?.[0]?.count ?? 0) > 0,
    // A task for a role the member no longer holds has no rate here, so it goes to the full form.
    roleName: (t.role_id && roleName.get(t.role_id)) ?? null,
    rates: (t.role_id && roleName.has(t.role_id) && rates.get(t.role_id)) || [],
  }));

  return buildSuggestions({
    papers: papers.map((p) => ({
      taskId: p.taskId,
      title: p.title,
      stageLabel: p.stageLabel,
      completedAt: p.completedAt,
      rate: p.rate && { rateName: p.rate.rateName, roleName: p.rate.roleName, price: p.rate.price },
    })),
    tasks: taskSources,
    marking,
    video,
    dismissed: new Map((dismissed.data ?? []).map((d) => [d.ref, d.version])),
    formatDay: (iso) => formatDate(iso),
  });
}

/** The last few exams this person marked papers for on the Marks desk, with what is left to log. */
async function markingSources(client: Client, userId: string, now: number): Promise<MarkingSource[]> {
  const { data } = await client
    .from("mark_entries")
    .select("sheet:mark_sheets!inner(exam_id)")
    .eq("marked_by", userId)
    .eq("status", "marked")
    .gte("marked_at", new Date(now - 90 * DAY).toISOString())
    .order("marked_at", { ascending: false })
    .limit(500);
  const examIds = [...new Set((data ?? []).map((e) => e.sheet.exam_id))].slice(0, 3);
  if (examIds.length === 0) return [];
  const [rates, papers] = await Promise.all([getMarkingRates(client, userId), loadMarkingPapers(client)]);
  if (!rates.mcq && !rates.essay && !rates.full) return [];
  const desks = await Promise.all(examIds.map((id) => deskMarking(client, id, userId, rates, papers)));
  return desks.flatMap((d) => {
    if (!d?.result) return [];
    const left = Object.values(d.result.left).reduce(
      (sum, counts) => sum + Object.values(counts).reduce((n, c) => n + (c ?? 0), 0),
      0,
    );
    return [{ examId: d.exam.id, examName: d.exam.name, left, noHall: d.result.noHall }];
  });
}

/** Edited videos in this month's Drive folder that no work entry claims. Drive trouble: no suggestion. */
async function videoSource(client: Client): Promise<VideoSource | null> {
  try {
    const months = await listMonthFolders();
    const monthId = defaultMonthId(months);
    const month = months.find((m) => m.id === monthId);
    if (!month) return null;
    const videos = [
      ...(await listVideos(months, month.id, "edited")),
      ...(await listVideos(months, month.id, "external")),
    ];
    if (videos.length === 0) return null;
    const { data: claims } = await client.rpc("claimed_drive_videos", { p_ids: videos.map((v) => v.id) });
    const claimed = new Set((claims ?? []).map((c) => c.drive_file_id));
    return { monthId: month.id, monthName: month.name, waiting: videos.filter((v) => !claimed.has(v.id)).length };
  } catch {
    return null;
  }
}
