import Link from "next/link";
import { formatLKR } from "@/lib/core/format";
import { accruedCents, estimateEarnings, toCents } from "@/lib/work/earnings";
import { cn } from "@/lib/utils";

/**
 * How the pay estimate is made: fixed salary, approved work, and what waiting work
 * would add. The owner's own figures only. Payroll is not touched.
 */
export function EarningsBreakdown({
  monthName,
  salary,
  approved,
  pending,
  day,
  days,
  payslip,
  className,
}: {
  monthName: string;
  /** Rupees, as stored. */
  salary: number;
  approved: number;
  pending: number;
  /** Day of the pay period (1 is the 11th) and its length. */
  day: number;
  days: number;
  /** The latest closed payslip, when members may see payslips. */
  payslip: { id: string; monthName: string } | null;
  className?: string;
}) {
  const fixed = toCents(salary);
  const { baseCents, possibleCents } = estimateEarnings(fixed, toCents(approved), toCents(pending));
  const rs = (cents: number) => formatLKR(cents / 100);
  const rows = [
    fixed > 0 && {
      label: "Fixed salary",
      note: day < days ? `${rs(accruedCents(fixed, day, days))} built up by day ${day} of ${days}` : "Full month",
      value: fixed,
    },
    { label: "Approved work", note: null, value: toCents(approved) },
  ].filter(Boolean) as { label: string; note: string | null; value: number }[];

  return (
    <section aria-labelledby="earnings" className={cn("bg-card space-y-3 rounded-xl border p-4", className)}>
      <div className="space-y-0.5">
        <h2 id="earnings" className="text-sm font-medium">
          Pay estimate · {monthName}
        </h2>
        <p className="text-muted-foreground text-xs">Paid once the month is closed. Waiting work counts when it is approved.</p>
      </div>
      <dl className="divide-y text-sm">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-3 py-2">
            <dt className="min-w-0">
              {r.label}
              {r.note && <span className="text-muted-foreground block text-xs">{r.note}</span>}
            </dt>
            <dd className="shrink-0 tabular-nums">{rs(r.value)}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-3 py-2">
          <dt className="font-medium">Estimate</dt>
          <dd className="shrink-0 font-mono text-base font-medium tabular-nums">{rs(baseCents)}</dd>
        </div>
        {possibleCents > baseCents && (
          <div className="text-muted-foreground flex items-baseline justify-between gap-3 py-2">
            <dt className="min-w-0">
              If waiting work is approved
              <span className="block text-xs">{rs(possibleCents - baseCents)} waiting for review</span>
            </dt>
            <dd className="shrink-0 tabular-nums">{rs(possibleCents)}</dd>
          </div>
        )}
      </dl>
      {payslip && (
        <Link href={`/payslips/${payslip.id}`} className="text-muted-foreground hover:text-foreground block text-xs underline underline-offset-2">
          Last payslip, {payslip.monthName}
        </Link>
      )}
    </section>
  );
}
