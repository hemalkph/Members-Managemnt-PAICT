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
