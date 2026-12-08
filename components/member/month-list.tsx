import Link from "next/link";
import { InboxIcon } from "lucide-react";
import { SUBMISSION_STATUS, StatusDot } from "@/components/fx/status-dot";
import type { MemberSubmission } from "@/components/member/submission-card";
import { formatLKR } from "@/lib/core/format";

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${iso.slice(0, 10)}T00:00:00Z`),
  );

/** Dashboard: this month's work as compact rows with a status dot. */
export function MonthList({
  submissions,
  month,
  showMoney,
}: {
  submissions: MemberSubmission[];
  month: string;
  showMoney: boolean;
}) {
  const shown = submissions.slice(0, 6);
  const allHref = `/work?month=${month}`;

  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-medium">This month</h2>
        <Link href={allHref} className="text-muted-foreground hover:text-foreground text-xs">
          View all
        </Link>
      </div>
      {shown.length === 0 ? (
        <div className="text-muted-foreground flex items-center gap-3 rounded-xl border border-dashed px-4 py-6 text-sm">
          <InboxIcon className="size-4 shrink-0" />
          <span className="flex-1">Nothing logged yet this month</span>
          <Link href="/work/new" className="text-foreground font-medium hover:underline">
            Submit work
          </Link>
        </div>
      ) : (
        <ul className="bg-card divide-y rounded-xl border">
          {shown.map((s) => {
            const status = SUBMISSION_STATUS[s.status as keyof typeof SUBMISSION_STATUS];
            const unit = s.rate_items?.unit;
            return (
              <li key={s.id}>
                <Link
                  href={allHref}
                  className="hover:bg-muted/50 grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-4 py-2.5 transition-colors first:rounded-t-xl last:rounded-b-xl sm:grid-cols-[minmax(0,1fr)_6rem_7rem_4rem]"
                >
                  <span className="truncate text-sm">{s.title}</span>
                  <span className="text-muted-foreground hidden text-right text-xs tabular-nums sm:block">
                    {showMoney && s.amount != null
                      ? formatLKR(Number(s.amount))
                      : `${s.quantity} ${unit ? (s.quantity === 1 ? unit : `${unit}s`) : ""}`.trim()}
                  </span>
                  {status ? (
                    <StatusDot tone={status.tone} label={status.label} className="text-xs" />
                  ) : (
                    <span className="text-muted-foreground text-xs">{s.status}</span>
                  )}
                  <span className="text-muted-foreground hidden text-right text-xs tabular-nums sm:block">
                    {shortDate(s.date_done)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
