import { CallList } from "@/components/fees/renewals/call-list";
import { OwnerSelect } from "@/components/fees/renewals/owner-select";
import { RenewalChart } from "@/components/fees/renewals/renewal-chart";
import { StatusDot } from "@/components/fx/status-dot";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatLKR } from "@/lib/core/format";
import { monthLabel, shiftMonth } from "@/lib/core/month";
import { DUE_STATUS } from "@/lib/fees/status";
import type { RenewalsCard } from "@/lib/fees/renewals-queries";
import type { FeeFollowupStatus } from "@/lib/supabase/database.types";

/** One class: who renewed, who is unpaid and what they said, and who to call today. */
export function RenewalCardView({
  card,
  month,
  today,
  dueDay,
  targetPct,
  team,
  classes,
  canEdit,
  showMoney,
}: {
  card: RenewalsCard;
  month: string;
  today: string;
  dueDay: number;
  targetPct: number;
  team: { id: string; name: string; away?: string | null }[];
  classes: { id: string; name: string }[];
  canEdit: boolean;
  showMoney: boolean;
}) {
  const ownerName = team.find((p) => p.id === card.ownerId)?.name;
  const stats: { label: string; value: string }[] = [
    { label: `Paid in ${monthLabel(shiftMonth(month, -1), "short")}`, value: String(card.prevTotal) },
    {
      label: "Renewed",
      value: card.renewedPct === null ? String(card.renewed) : `${card.renewed} (${card.renewedPct}%)`,
    },
    { label: "New", value: String(card.fresh) },
    { label: "Unpaid", value: String(card.unpaid) },
  ];
  if (showMoney) {
    stats.push({ label: "At risk", value: card.moneyAtRisk === null ? "Set a fee" : formatLKR(card.moneyAtRisk) });
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <CardTitle>{card.className}</CardTitle>
          <CardDescription>{card.batchName}</CardDescription>
        </div>
        {canEdit ? (
          <OwnerSelect classId={card.classId} ownerId={card.ownerId} team={team} />
        ) : (
          <p className="text-muted-foreground text-sm">Calls: {ownerName ?? "anyone on Fee reminders"}</p>
        )}
      </CardHeader>
      <CardContent className="space-y-5">
        {!card.hasPrevList ? (
          <p className="text-muted-foreground text-sm">
            No paid list for {monthLabel(shiftMonth(month, -1))}, so renewals can&apos;t be counted yet
          </p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {stats.map((s) => (
                <div key={s.label} className="rounded-lg border p-2.5">
                  <dt className="text-muted-foreground text-xs">{s.label}</dt>
                  <dd className="font-mono text-lg tabular-nums">{s.value}</dd>
                </div>
              ))}
            </dl>

            {card.unpaid > 0 && (
              <ul className="flex flex-wrap gap-x-4 gap-y-1.5" aria-label="Unpaid students by status">
                {(Object.entries(card.outcomes) as [FeeFollowupStatus, number][]).map(([status, n]) => (
                  <li key={status}>
                    <StatusDot
                      tone={DUE_STATUS[status].tone}
                      label={`${DUE_STATUS[status].label} ${n}`}
                      className="tabular-nums"
                    />
                  </li>
                ))}
              </ul>
            )}

            <RenewalChart month={month} history={card.history} dueDay={dueDay} targetPct={targetPct} />

            <div className="space-y-2">
              <h3 className="text-sm font-medium">To call today</h3>
              <CallList
                classId={card.classId}
                month={month}
                today={today}
                calls={card.callList}
                moved={card.moved}
                classes={classes}
                canEdit={canEdit}
              />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
