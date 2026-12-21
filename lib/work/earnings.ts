// The member's pay estimate for a pay month, in whole cents so sums never drift.
// Read only: nothing here writes salary or payroll.

/** Rupees, as the database keeps them, to whole cents. */
export const toCents = (rupees: number | string | null | undefined) => Math.round((Number(rupees) || 0) * 100);

/**
 * base: the fixed salary for the month plus approved work.
 * possible: base plus work still waiting for review, if all of it is approved.
 * Rejected work is never counted.
 */
export function estimateEarnings(
  fixedCents: number,
  approvedCents: number,
  pendingCents: number,
): { baseCents: number; possibleCents: number } {
  const baseCents = fixedCents + approvedCents;
  return { baseCents, possibleCents: baseCents + pendingCents };
}

/**
 * The fixed salary built up so far: day 1 is the 11th and the last day is the 10th.
 * Shown beside the estimate as progress, never added to it.
 */
export function accruedCents(fixedCents: number, day: number, days: number): number {
  if (days <= 0) return 0;
  return Math.round((fixedCents * Math.min(Math.max(day, 0), days)) / days);
}
