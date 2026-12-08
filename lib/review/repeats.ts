/** A title reduced to letters and digits, lowercased. Digits stay, so "RFP 01" and "RFP 02" differ. */
export function titleKey(title: string): string {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** Another item from the same member in the same month with the same title, if there is one. */
export function findRepeat<T extends { id: string; userId: string; month: string; title: string }>(
  rows: T[],
  row: T,
): T | null {
  const k = titleKey(row.title);
  if (!k) return null;
  return rows.find((r) => r.id !== row.id && r.userId === row.userId && r.month === row.month && titleKey(r.title) === k) ?? null;
}
