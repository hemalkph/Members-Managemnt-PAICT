/** The row before or after `current` in on-screen order, or null at either end. */
export function stepRow(ids: string[], current: string, dir: 1 | -1): string | null {
  const i = ids.indexOf(current);
  if (i === -1) return null;
  return ids[i + dir] ?? null;
}

/** The next waiting row after `current`, wrapping to the top; null when nothing else waits. */
export function nextWaiting(rows: { id: string; status: string }[], current: string): string | null {
  const i = rows.findIndex((r) => r.id === current);
  const order = [...rows.slice(i + 1), ...rows.slice(0, Math.max(0, i))];
  return order.find((r) => r.status === "pending" && r.id !== current)?.id ?? null;
}

/** Work review opened on the waiting work, in the month of the oldest item so the count matches what shows. */
export function reviewQueueHref(oldestMonth: string | null): string {
  return oldestMonth ? `/admin/review?status=pending&month=${oldestMonth.slice(0, 7)}` : "/admin/review?status=pending";
}

/** Where focus goes when the review panel closes: the row last viewed, or the one now in its place. */
export function focusAfterClose(ids: string[], last: string, lastIndex: number): string | null {
  if (ids.includes(last)) return last;
  return ids[Math.min(lastIndex, ids.length - 1)] ?? null;
}

export type FilterKey = "section" | "role" | "member";

/** The active Work review filters as removable chips, named; an id with no name is skipped. */
export function filterChips(
  params: Partial<Record<FilterKey, string>>,
  names: Record<string, string>,
): { key: FilterKey; label: string }[] {
  return (["section", "role", "member"] as const).flatMap((key) => {
    const id = params[key];
    const label = id ? names[id] : undefined;
    return label ? [{ key, label }] : [];
  });
}

/** My work's `?status=`: only "rejected" (the sent-back list) is a filter; anything else shows all. */
export function parseWorkStatus(v: string | string[] | undefined): "rejected" | null {
  return v === "rejected" ? "rejected" : null;
}
