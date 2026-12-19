import "server-only";

import { after } from "next/server";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/core/env";
import { APP_TIME_ZONE, monthKeyToDate } from "@/lib/core/month";

export type MonthDeadline = {
  /** "YYYY-MM" */
  month: string;
  /** First moment work is no longer accepted from members (ISO), or null when there is no deadline. */
  deadline: string | null;
  /** The last day work is accepted, e.g. "3 Nov 2026". */
  lastDayLabel: string | null;
  /** The last day as "YYYY-MM-DD" (for date inputs). */
  lastDay: string | null;
  passed: boolean;
  /** Whole days left (1 = last day today), or null when passed / no deadline. */
  daysLeft: number | null;
  /** A main admin gave this month a different deadline. */
  extended: boolean;
};

const DAY_MS = 86_400_000;

function lastDayOf(deadline: string): { label: string; iso: string } {
  const last = new Date(new Date(deadline).getTime() - 1000);
  const label = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: APP_TIME_ZONE,
  }).format(last);
  const iso = new Intl.DateTimeFormat("en-CA", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: APP_TIME_ZONE,
  }).format(last);
  return { label, iso };
}

/** Deadlines for several months ("YYYY-MM"). Works for every signed-in user. */
export async function getDeadlines(
  supabase: SupabaseClient<Database>,
  months: string[],
  now = Date.now(),
): Promise<Map<string, MonthDeadline>> {
  const result = new Map<string, MonthDeadline>();
  if (months.length === 0) return result;

  const [{ data }, { data: overrides }] = await Promise.all([
    supabase.rpc("work_deadlines", { p_months: months.map(monthKeyToDate) }),
    supabase.from("month_deadlines").select("month").in("month", months.map(monthKeyToDate)),
  ]);
  const extended = new Set((overrides ?? []).map((o) => o.month.slice(0, 7)));

  for (const month of months) {
    const row = (data ?? []).find((r) => r.month.slice(0, 7) === month);
    const deadline = row?.deadline ?? null;
    if (!deadline) {
      result.set(month, {
        month,
        deadline: null,
        lastDayLabel: null,
        lastDay: null,
        passed: false,
        daysLeft: null,
        extended: false,
      });
      continue;
    }
    const due = new Date(deadline).getTime();
    const passed = now >= due;
    const { label, iso } = lastDayOf(deadline);
    result.set(month, {
      month,
      deadline,
      lastDayLabel: label,
      lastDay: iso,
      passed,
      daysLeft: passed ? null : Math.ceil((due - now) / DAY_MS),
      extended: extended.has(month),
    });
  }
  return result;
}

/**
 * Sends any due deadline and task reminders (each one only once) AFTER the
 * page has been sent, so dashboards don't wait for it. The daily job sends
 * them too; this just catches up when someone opens the app.
 */
export async function sendDueRemindersLater(
  supabase: SupabaseClient<Database>,
  fn: "send_deadline_reminders" | "send_tute_stock_alerts" | "remind_equipment_returns" = "send_deadline_reminders",
): Promise<void> {
  // Request data (the session cookie) must be read before the page finishes.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) return;
  after(async () => {
    try {
      const client = createSupabaseClient<Database>(getSupabaseUrl(), getSupabaseAnonKey(), {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      await client.rpc(fn);
    } catch {
      // Best effort.
    }
  });
}
