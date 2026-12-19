// Class margins: share costs between classes in whole cents, and keep what nobody chose to
// split in an unallocated row. Pure, so tests check every rule.

/** One class's share of a cost, in basis points: 100 = 1%, 10000 = all of it. */
export type Share = { classId: string; bp: number };
export type AllocationResult = { lines: { classId: string; cents: number }[]; unallocatedCents: number };

export const FULL_BP = 10000;

/**
 * Split `totalCents` by the shares. Shares may add up to less than 100%; the rest stays
 * unallocated. Each part is floored, then the leftover cents go one each by the largest
 * fractional remainder, ties by class id, with the unallocated part last.
 */
export function allocateCost(totalCents: number, shares: Share[]): AllocationResult {
  if (!Number.isInteger(totalCents) || totalCents < 0) throw new Error("A cost is whole cents, zero or more.");
  const seen = new Set<string>();
  let sum = 0;
  for (const s of shares) {
    if (!Number.isInteger(s.bp) || s.bp < 1 || s.bp > FULL_BP)
      throw new Error("Each share is 1 to 10000 basis points.");
    if (seen.has(s.classId)) throw new Error("Each class can have one share.");
    seen.add(s.classId);
    sum += s.bp;
  }
  if (sum > FULL_BP) throw new Error("The shares add up to more than 100%.");

  // Integer maths: part = total * bp / 10000, remainder kept as the numerator.
  const parts = [
    ...shares.map((s) => ({ key: s.classId, bp: s.bp, last: false })),
    { key: "", bp: FULL_BP - sum, last: true },
  ].map((p) => {
    const exact = totalCents * p.bp;
    return { ...p, cents: Math.floor(exact / FULL_BP), rem: exact % FULL_BP };
  });
  let left = totalCents - parts.reduce((n, p) => n + p.cents, 0);
  const order = [...parts]
    .filter((p) => p.bp > 0)
    .sort((a, b) => b.rem - a.rem || Number(a.last) - Number(b.last) || a.key.localeCompare(b.key));
  for (const p of order) {
    if (left <= 0) break;
    p.cents += 1;
    left -= 1;
  }
  return {
    lines: parts.filter((p) => !p.last).map((p) => ({ classId: p.key, cents: p.cents })),
    unallocatedCents: parts.find((p) => p.last)!.cents,
  };
}

/** Equal shares that add up to exactly 100%, the first ones a basis point larger. */
export function equalShares(classIds: string[]): Share[] {
  const ids = [...classIds].sort();
  const base = Math.floor(FULL_BP / ids.length);
  const extra = FULL_BP - base * ids.length;
  return ids.map((classId, i) => ({ classId, bp: base + (i < extra ? 1 : 0) }));
}

export const toCents = (rupees: number) => Math.round(rupees * 100);

export type MarginIncome = {
  classId: string;
  name: string;
  /** Known income in rupees; null when the count or the fee is missing. */
  income: number | null;
};
export type MarginCost = {
  /** Stable source id, e.g. "print:<uuid>", "post:<uuid>", "expense:<uuid>", "staff:2027-01". */
  source: string;
  label: string;
  amount: number;
  /** A class the cost belongs to by itself. */
  classId: string | null;
  /** Staff pay for a pay month with no payslips yet. */
  estimate?: boolean;
};

export type ClassMargin = {
  classId: string;
  name: string;
  incomeCents: number;
  incomeMissing: boolean;
  directCents: number;
  allocatedCents: number;
  marginCents: number;
  /** Part of its costs come from estimated staff pay. */
  estimate: boolean;
};
export type UnallocatedCost = { source: string; label: string; cents: number; estimate: boolean; split: boolean };
export type MarginReport = {
  classes: ClassMargin[];
  unallocated: UnallocatedCost[];
  unallocatedCents: number;
  incomeCents: number;
  costCents: number;
  /** Known income less every cost: what Income & profit shows for the month. */
  profitCents: number;
};

/**
 * Direct costs go to their class first. A saved split shares a cost; whatever no split
 * covers stays unallocated. Class margins minus the unallocated costs equal the profit.
 */
export function buildClassMargins(
  income: MarginIncome[],
  costs: MarginCost[],
  splits: Map<string, Share[]>,
  names: Map<string, string> = new Map(),
): MarginReport {
  const rows = new Map<string, ClassMargin>();
  const row = (classId: string) => {
    let r = rows.get(classId);
    if (!r) {
      r = {
        classId,
        name: names.get(classId) ?? "Class",
        incomeCents: 0,
        incomeMissing: false,
        directCents: 0,
        allocatedCents: 0,
        marginCents: 0,
        estimate: false,
      };
      rows.set(classId, r);
    }
    return r;
  };
  for (const i of income) {
    const r = row(i.classId);
    r.name = i.name;
    r.incomeCents += i.income === null ? 0 : toCents(i.income);
    r.incomeMissing ||= i.income === null;
  }

  const unallocated: UnallocatedCost[] = [];
  let costCents = 0;
  for (const c of costs) {
    const cents = toCents(c.amount);
    costCents += cents;
    if (c.classId) {
      const r = row(c.classId);
      r.directCents += cents;
      r.estimate ||= Boolean(c.estimate);
      continue;
    }
    const shares = splits.get(c.source) ?? [];
    const result = allocateCost(cents, shares);
    for (const line of result.lines) {
      const r = row(line.classId);
      r.allocatedCents += line.cents;
      r.estimate ||= Boolean(c.estimate);
    }
    if (result.unallocatedCents > 0 || shares.length === 0) {
      unallocated.push({
        source: c.source,
        label: c.label,
        cents: result.unallocatedCents,
        estimate: Boolean(c.estimate),
        split: shares.length > 0,
      });
    }
  }

  const classes = [...rows.values()]
    .map((r) => ({ ...r, marginCents: r.incomeCents - r.directCents - r.allocatedCents }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const incomeCents = classes.reduce((n, r) => n + r.incomeCents, 0);
  const unallocatedCents = unallocated.reduce((n, u) => n + u.cents, 0);
  return {
    classes,
    unallocated: unallocated.filter((u) => u.cents > 0).sort((a, b) => b.cents - a.cents),
    unallocatedCents,
    incomeCents,
    costCents,
    profitCents: incomeCents - costCents,
  };
}
