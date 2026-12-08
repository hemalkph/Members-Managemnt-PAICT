import { plural, type TodoItem } from "@/lib/class-desk/todos";
import type { TuteStockRow } from "@/lib/supabase/database.types";
import { leftThisMonth } from "@/lib/tutes/helpers";

/** The status control on Tute stock. A booklet can be in two groups (low and at press). */
export type ShelfGroup = "out" | "low" | "not_counted" | "at_press" | "ready";

export const SHELF_GROUPS: { key: ShelfGroup; label: string }[] = [
  { key: "out", label: "Out" },
  { key: "low", label: "Low" },
  { key: "not_counted", label: "Not counted" },
  { key: "at_press", label: "At press" },
  { key: "ready", label: "Ready" },
];

export function inShelfGroup(row: Pick<TuteStockRow, "status" | "in_print">, group: ShelfGroup): boolean {
  if (group === "at_press") return row.in_print > 0;
  if (group === "ready") return row.status === "ok";
  return row.status === group;
}

/** How many booklets in use sit in each group. */
export function shelfGroupCounts(rows: TuteStockRow[]): Record<ShelfGroup, number> {
  const counts = { out: 0, low: 0, not_counted: 0, at_press: 0, ready: 0 };
  for (const r of rows) {
    if (!r.is_active) continue;
    for (const g of SHELF_GROUPS) if (inShelfGroup(r, g.key)) counts[g.key] += 1;
  }
  return counts;
}

/** How full the shelf is against what is still needed this month and next, 0 to 1. */
export function fillRatio(row: Pick<TuteStockRow, "on_hand" | "need_this" | "given_this" | "need_next">): number {
  const needed = leftThisMonth(row) + row.need_next;
  if (needed === 0) return row.on_hand > 0 ? 1 : 0;
  return Math.min(Math.max(row.on_hand / needed, 0), 1);
}

/** What Tute stock asks for next: shelf counts, then print orders. */
export function tuteTodos({
  rows,
  canEdit,
  onCount,
  onOrder,
}: {
  rows: TuteStockRow[];
  canEdit: boolean;
  onCount: () => void;
  onOrder: () => void;
}): TodoItem[] {
  const active = rows.filter((r) => r.is_active);
  const uncounted = active.filter((r) => r.status === "not_counted").length;
  const toOrder = active.filter((r) => r.print_now > 0).length;
  const items: TodoItem[] = [
    { key: "count", count: uncounted, text: `Count ${plural(uncounted, "booklet")} on the shelf` },
    { key: "order", count: toOrder, text: `Order ${plural(toOrder, "booklet")} from the press` },
  ];
  if (canEdit) {
    items[0].action = { onSelect: onCount };
    items[1].action = { onSelect: onOrder };
  }
  return items.filter((i) => i.count > 0);
}
