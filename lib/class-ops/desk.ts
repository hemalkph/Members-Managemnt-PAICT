import { isPaidCountStale } from "@/lib/class-ops/helpers";
import type { ClassRow, PlannedTute } from "@/lib/class-ops/queries";
import { plural, type TodoItem } from "@/lib/class-desk/todos";

/** What the Classes page asks for next: today's paid counts, then next month's tutes. */
export function classTodos({
  classes,
  isThisMonth,
  nextMonthLabel,
  canEdit,
  onCount,
  onPlan,
  nowMs,
}: {
  classes: ClassRow[];
  isThisMonth: boolean;
  nextMonthLabel: string;
  canEdit: boolean;
  onCount: () => void;
  onPlan: () => void;
  nowMs?: number;
}): TodoItem[] {
  const active = classes.filter((c) => c.is_active);
  const stale = isThisMonth ? active.filter((c) => isPaidCountStale(c.paid_at, true, nowMs)).length : 0;
  const unplanned = active.filter((c) => c.tutes_next === 0).length;
  const items: TodoItem[] = [
    { key: "count", count: stale, text: `Count today's paid for ${plural(stale, "class", "classes")}` },
    {
      key: "plan",
      count: unplanned,
      text: `Plan ${nextMonthLabel} tutes for ${plural(unplanned, "class", "classes")}`,
    },
  ];
  if (!canEdit) return items.filter((i) => i.count > 0);
  items[0].action = { onSelect: onCount };
  items[1].action = { onSelect: onPlan };
  return items.filter((i) => i.count > 0);
}

/** One pair of bars per active class: last month's paid students against this month so far. */
export function paidChartRows(classes: ClassRow[]): { id: string; name: string; lastMonth: number; soFar: number }[] {
  return classes
    .filter((c) => c.is_active)
    .map((c) => ({ id: c.class_id, name: c.name, lastMonth: c.last_month ?? 0, soFar: c.paid ?? 0 }));
}

/** How one class's month reads on the plan board. */
export function planCellState(classRow: ClassRow, month: string, plan: PlannedTute[]): "planned" | "needs" | "inactive" {
  if (!classRow.is_active) return "inactive";
  return plan.some((p) => p.classId === classRow.class_id && p.month === month) ? "planned" : "needs";
}
