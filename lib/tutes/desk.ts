import { parseCount } from "@/lib/class-desk/count";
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

const COUNT_ORDER: Record<string, number> = { not_counted: 0, out: 1, low: 2 };

/** The booklets in use (plus an archived one asked for by id), in the order to count them: uncounted, out, low, then the rest. */
export function countQueue(rows: TuteStockRow[], startId?: string): TuteStockRow[] {
  const queue = rows
    .filter((r) => r.is_active || r.tute_id === startId)
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (COUNT_ORDER[a.r.status] ?? 3) - (COUNT_ORDER[b.r.status] ?? 3) || a.i - b.i)
    .map(({ r }) => r);
  const at = startId ? queue.findIndex((r) => r.tute_id === startId) : -1;
  return at > 0 ? [...queue.slice(at), ...queue.slice(0, at)] : queue;
}

/** The shelf after a hand-out: copies left per booklet, and whether it asks for more than is there. */
export function stockAfterHandOut(
  rows: TuteStockRow[],
  items: { tute_id: string; qty: number }[],
): { tute_id: string; left: number; short: boolean }[] {
  const onHand = new Map(rows.map((r) => [r.tute_id, r.on_hand]));
  return items.map((it) => {
    const have = onHand.get(it.tute_id) ?? 0;
    return { tute_id: it.tute_id, left: have - it.qty, short: it.qty > have };
  });
}

/** A hand-out error after some tutes were already saved ("2 tutes saved, then: …"), so retrying would give them twice. */
export const savedSome = (error: string) => /^\d+ tutes? saved, then:/.test(error);

/** The copies typed per tute in a hand-out: blanks and 0 are skipped, and text that is not a number is flagged, not read as 0. */
export function handOutItems(
  qty: Record<string, string>,
  ids: string[],
): { items: { tute_id: string; qty: number }[]; invalid: string[] } {
  const items: { tute_id: string; qty: number }[] = [];
  const invalid: string[] = [];
  for (const id of ids) {
    const text = (qty[id] ?? "").trim();
    if (!text) continue;
    const n = parseCount(text);
    if (n === null) invalid.push(id);
    else if (n > 0) items.push({ tute_id: id, qty: n });
  }
  return { items, invalid };
}
