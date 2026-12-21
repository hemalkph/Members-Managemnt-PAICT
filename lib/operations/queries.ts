import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { pageAccess } from "@/lib/auth/page-access";
import { reviewQueueHref } from "@/lib/review/navigation";
import { OPERATION_SOURCE, unavailable, type OperationGroup, type OperationKey } from "@/lib/operations/summary";

type Client = SupabaseClient<Database>;
type Account = Parameters<typeof pageAccess>[0];

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/**
 * One group for Overview, checked against its source page first. Counts come
 * from the database (head counts and summaries), never from loading rows.
 * Returns null when the account cannot open the source.
 */
export async function getOperation(client: Client, account: Account, key: OperationKey, day: string): Promise<OperationGroup | null> {
  const source = OPERATION_SOURCE[key];
  if (pageAccess(account, source.page) === "none") return null;
  const checkedAt = new Date().toISOString();
  const group = (count: number, detail: string, severity: OperationGroup["severity"], href = source.href): OperationGroup => ({
    key,
    label: source.label,
    count,
    detail,
    severity: count === 0 ? "clear" : severity,
    href,
    checkedAt,
  });

  try {
    switch (key) {
      case "late_tasks": {
        const { count, error } = await client
          .from("tasks")
          .select("id", { count: "exact", head: true })
          .eq("status", "open")
          .is("paper_stage_id", null)
          .lt("due_date", day);
        if (error || count === null) return unavailable(key);
        return group(count, count ? `${plural(count, "open task", "open tasks")} past the due day` : "Nothing late", "act");
      }
      case "late_stages": {
        const { count, error } = await client
          .from("paper_stages")
          .select("id, paper:papers!inner(status)", { count: "exact", head: true })
          .eq("status", "in_progress")
          .eq("paper.status", "in_progress")
          .lt("due_date", day);
        if (error || count === null) return unavailable(key);
        return group(count, count ? `${plural(count, "stage", "stages")} past the due day` : "Nothing late", "act");
      }
      case "blockers": {
        // Blockers on tasks and paper stages; RLS counts only those this reader may see.
        const blockers = () =>
          client.from("work_issues").select("id", { count: "exact", head: true }).eq("kind", "blocker");
        const [all, unseen] = await Promise.all([blockers().neq("state", "resolved"), blockers().eq("state", "open")]);
        if (all.error || unseen.error || all.count === null || unseen.count === null) return unavailable(key);
        return group(
          all.count,
          all.count ? (unseen.count ? `${unseen.count.toLocaleString()} not seen yet` : "All seen, not yet resolved") : "Nobody is blocked",
          unseen.count ? "act" : "watch",
        );
      }
      case "review": {
        const [{ data, error }, { data: limit }] = await Promise.all([
          client.rpc("review_waiting_summary"),
          client.rpc("review_limit_hours"),
        ]);
        const row = Array.isArray(data) ? data[0] : null;
        if (error || !row) return unavailable(key);
        const hours = typeof limit === "number" ? limit : 24;
        return group(
          row.over_limit,
          row.waiting ? `${plural(row.waiting, "item", "items")} waiting, limit ${hours} h` : "Nothing waiting",
          row.over_limit ? "act" : "watch",
          reviewQueueHref(row.oldest_month),
        );
      }
      case "tutes": {
        const { data, error } = await client.rpc("tute_today");
        const t = data as { low: number; out: number; late: number; due_soon: number } | null;
        if (error || !t) return unavailable(key);
        const urgent = t.out + t.late;
        const parts = [
          t.out && `${t.out} out of stock`,
          t.low && `${t.low} low`,
          t.late && plural(t.late, "print job late", "print jobs late"),
        ].filter(Boolean);
        return group(urgent + t.low, parts.length ? parts.join(", ") : "Stock is fine", urgent ? "act" : "watch");
      }
      case "sessions": {
        // Sessions in the next three days with a check still open, and published duties with no one.
        const now = new Date();
        const soon = new Date(now.getTime() + 3 * 86_400_000).toISOString();
        const [open, gaps] = await Promise.all([
          client
            .from("session_checks")
            .select("session_id, session:class_sessions!inner(state, starts_at)")
            .eq("done", false)
            .eq("skipped", false)
            .in("session.state", ["draft", "published"])
            .gte("session.starts_at", now.toISOString())
            .lt("session.starts_at", soon)
            .limit(500),
          client
            .from("staff_shifts")
            .select("id", { count: "exact", head: true })
            .eq("state", "published")
            .is("assignee_id", null)
            .gte("starts_at", now.toISOString())
            .lt("starts_at", new Date(now.getTime() + 7 * 86_400_000).toISOString()),
        ]);
        if (open.error || gaps.error || gaps.count === null) return unavailable(key);
        const notReady = new Set((open.data ?? []).map((r) => r.session_id)).size;
        const parts = [
          notReady && `${plural(notReady, "session", "sessions")} not ready in the next 3 days`,
          gaps.count && plural(gaps.count, "duty has no one", "duties have no one"),
        ].filter(Boolean);
        return group(
          notReady + gaps.count,
          parts.length ? parts.join(", ") : "Ready, and every duty has someone",
          gaps.count ? "act" : "watch",
          gaps.count && !notReady ? "/admin/class-ops?tab=staff" : source.href,
        );
      }
    }
  } catch {
    return unavailable(key);
  }
}
