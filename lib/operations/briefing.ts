import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { pageAccess } from "@/lib/auth/page-access";
import { friendlyDbError } from "@/lib/core/action-result";
import { addDaysISO } from "@/lib/team/availability";
import { getClassMargins, getMoneyPage } from "@/lib/money/queries";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;
type Account = Parameters<typeof pageAccess>[0];

export type BriefingItem = {
  key: string;
  label: string;
  href: string;
  /** null when the source could not be checked: never shown as zero. */
  total: number | null;
  /** New since the day before. The rest is carried over. */
  fresh: number;
  names: string[];
};
export type BriefingSection = {
  key: "done" | "today" | "open";
  title: string;
  day: string;
  empty: string;
  items: BriefingItem[];
};
export type Briefing = { day: string; checkedAt: string; sections: BriefingSection[] };

/** Every fact a briefing can hold, in display order, and the page that shows the same rows. */
const ITEMS: Record<string, { one: string; many: string; href: string }> = {
  tasks_done: { one: "task finished", many: "tasks finished", href: "/admin/tasks?view=done" },
  stages_done: { one: "paper stage finished", many: "paper stages finished", href: "/admin/papers" },
  work_approved: { one: "submission approved", many: "submissions approved", href: "/admin/review?status=approved" },
  sessions_held: { one: "class held", many: "classes held", href: "/admin/class-ops?tab=sessions" },
  tasks_due: { one: "task due", many: "tasks due", href: "/admin/tasks" },
  stages_due: { one: "paper stage due", many: "paper stages due", href: "/admin/papers" },
  sessions_today: { one: "class today", many: "classes today", href: "/admin/class-ops?tab=sessions" },
  late_tasks: { one: "late task", many: "late tasks", href: "/admin/tasks" },
  late_stages: { one: "late paper stage", many: "late paper stages", href: "/admin/papers" },
  blockers: { one: "blocker open", many: "blockers open", href: "/admin/tasks" },
  corrections: { one: "correction waiting", many: "corrections waiting", href: "/admin/review?status=rejected" },
  margins: {
    one: "class below its costs this month",
    many: "classes below their costs this month",
    href: "/admin/money",
  },
};
const ORDER = Object.keys(ITEMS);

export const briefingLabel = (key: string, n: number | null) => (n === 1 ? ITEMS[key].one : ITEMS[key].many);

/** Classes whose known income does not cover their costs. Money is for main admins only. */
async function marginWarning(client: Client, account: Account, day: string) {
  if (!account.is_admin || !account.is_main_admin) return null;
  const row = { section: "open", key: "margins", total: null as number | null, fresh: 0, names: [] as string[] };
  try {
    const { months, fees, error } = await getMoneyPage(client, day.slice(0, 7));
    const month = months.at(-1);
    if (error || !month) return row;
    const { report } = await getClassMargins(client, month, fees);
    const low = report.classes
      .filter((c) => !c.incomeMissing && c.marginCents < 0)
      .sort((a, b) => a.marginCents - b.marginCents);
    return { ...row, total: low.length, names: low.slice(0, 3).map((c) => c.name) };
  } catch {
    return row;
  }
}

/**
 * Yesterday's finished work, today's deadlines and what is still open, for one Colombo day.
 * The database checks each source against the reader's pages, so a hidden page gives no row.
 */
export async function getBriefing(client: Client, account: Account, day: string): Promise<Briefing> {
  const [{ data, error }, margins] = await Promise.all([
    client.rpc("daily_briefing", { p_day: day }),
    marginWarning(client, account, day),
  ]);
  if (error) throw new Error(friendlyDbError(error));
  const rows = [...(data ?? []), ...(margins ? [margins] : [])].filter((r) => r.key in ITEMS);
  const items = (section: string): BriefingItem[] =>
    rows
      .filter((r) => r.section === section)
      .sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key))
      .map((r) => ({
        key: r.key,
        label: briefingLabel(r.key, r.total),
        href: ITEMS[r.key].href,
        total: r.total,
        fresh: r.fresh,
        names: [...new Set(r.names ?? [])],
      }));
  const sections: BriefingSection[] = [
    {
      key: "done",
      title: "Finished yesterday",
      day: addDaysISO(day, -1),
      empty: "Nothing was finished",
      items: items("done"),
    },
    { key: "today", title: "Due today", day, empty: "Nothing is due", items: items("today") },
    { key: "open", title: "Still open", day, empty: "Nothing is late or blocked", items: items("open") },
  ];
  return { day, checkedAt: new Date().toISOString(), sections: sections.filter((s) => s.items.length > 0) };
}
