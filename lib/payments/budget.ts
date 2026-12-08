export type BudgetState = { pct: number; pendingPct: number; over: number; state: "none" | "under" | "near" | "over" };

/** How a month's spending sits against its budget. `pct` is capped at 100 for drawing, `over` keeps the real overrun. */
export function budgetState(spent: number, pending: number, budget: number): BudgetState {
  if (budget <= 0) return { pct: 0, pendingPct: 0, over: 0, state: "none" };
  const pct = Math.min(100, Math.round((spent / budget) * 100));
  const pendingPct = Math.min(100 - pct, Math.round((pending / budget) * 100));
  const over = Math.max(0, spent - budget);
  const state = over > 0 ? "over" : spent + pending >= budget * 0.9 ? "near" : "under";
  return { pct, pendingPct, over, state };
}
