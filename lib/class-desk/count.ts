/** A typed count: a whole number from 0 to max (spaces and thousands commas allowed), or null. */
export function parseCount(text: string, max = 100_000): number | null {
  const clean = text.replace(/[\s,]/g, "");
  if (!/^\d+$/.test(clean)) return null;
  const n = Number(clean);
  return n <= max ? n : null;
}
