import type { Metadata } from "next";
import Link from "next/link";
import { BanknoteIcon, DownloadIcon, WalletIcon } from "lucide-react";
import { BudgetDialog } from "@/components/analytics/budget-dialog";
import { LazyMonthBars } from "@/components/charts/lazy";
import { RankedBars } from "@/components/charts/ranked-bars";
import { TargetBar } from "@/components/charts/target-bar";
import { EmptyState } from "@/components/empty-state";
import { FigureStrip } from "@/components/fx/figure-strip";
import { PeriodRuler } from "@/components/fx/period-ruler";
import { MonthSelect } from "@/components/month-select";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getAnalytics, percentChange } from "@/lib/payments/analytics";
import { budgetState } from "@/lib/payments/budget";
import { requireMainAdmin } from "@/lib/auth";
import { formatLKR, formatNumber, maskAccountNumber } from "@/lib/core/format";
import { monthLabel, parseMonthParam, shiftMonth } from "@/lib/core/month";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Analytics" };

export default async function AnalyticsPage({ searchParams }: PageProps<"/admin/analytics">) {
  await requireMainAdmin();
  const month = parseMonthParam((await searchParams).month);
  const supabase = await createClient();
  const data = await getAnalytics(supabase, month, 6);

  const label = monthLabel(month);
  const short = monthLabel(month, "short").split(" ")[0];
  const previousShort = monthLabel(shiftMonth(month, -1), "short").split(" ")[0];
  const rangeLabel = `${monthLabel(shiftMonth(month, -5), "short")} – ${monthLabel(month, "short")}`;
  const change = percentChange(data.spent, data.previousSpent);
  const paidMembers = data.payouts.filter((p) => p.total > 0).length;
  const budget = budgetState(data.spent, data.pending, data.budget);
  const anyPending = data.roles.some((r) => r.pending > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 flex-1 space-y-3">
          <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
          <PeriodRuler month={month} className="max-w-xl" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MonthSelect value={month} />
          <Button asChild variant="outline">
            <Link href={`/admin/payments?month=${month}`}>
              <BanknoteIcon /> Payments
            </Link>
          </Button>
          <Button asChild variant="outline">
            <a href={`/admin/analytics/payouts?month=${month}`} download>
              <DownloadIcon /> Payroll CSV
            </a>
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <FigureStrip
          items={[
            {
              label: `Spent in ${short}`,
              value: <span className="font-mono">{formatLKR(data.spent)}</span>,
              note:
                change === null
                  ? `Nothing spent in ${previousShort}`
                  : `${change > 0 ? "+" : change < 0 ? "−" : ""}${Math.abs(change).toFixed(1)}% vs ${previousShort}`,
            },
            {
              label: "Waiting for review",
              value: <span className="font-mono">{formatLKR(data.pending)}</span>,
              note: "At today's rates",
            },
            {
              label: "Last 6 months",
              value: <span className="font-mono">{formatLKR(data.periodSpent)}</span>,
              note: rangeLabel,
            },
            { label: "Members paid", value: <span className="font-mono">{paidMembers}</span>, note: label },
          ]}
        />
        {(data.salaryTotal > 0 || data.salariedRoles.length > 0 || data.unpricedApproved > 0) && (
          <p className="text-muted-foreground px-1 text-xs">
            {data.salaryTotal > 0 && <>Includes {formatLKR(data.salaryTotal)} in fixed monthly salaries. </>}
            {data.salaryTotal === 0 && data.salariedRoles.length > 0 && (
              <>
                {data.salariedRoles.join(" and ")} {data.salariedRoles.length === 1 ? "is" : "are"} on a fixed salary.
                Enter salaries in{" "}
                <Link href="/admin/rates" className="text-primary hover:underline">
                  Rates &amp; budget
                </Link>{" "}
                to include them.{" "}
              </>
            )}
            {data.unpricedApproved > 0 && (
              <>
                {data.unpricedApproved} approved submission{data.unpricedApproved === 1 ? " has" : "s have"} no work
                type, so {data.unpricedApproved === 1 ? "it counts" : "they count"} as Rs. 0. Set prices in{" "}
                <Link href="/admin/rates" className="text-primary hover:underline">
                  Rates &amp; budget
                </Link>
                .
              </>
            )}
          </p>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="gap-4">
          <CardHeader>
            <CardTitle className="text-base font-medium">Monthly spending</CardTitle>
            <CardDescription>Salaries and approved work, with waiting work stacked on top</CardDescription>
          </CardHeader>
          <CardContent>
            <LazyMonthBars
              data={data.months.map((m) => ({ key: m.key, label: m.month, value: m.spent, cap: m.pending }))}
              selected={month}
              money
              label="Spent"
              height={288}
              empty="Nothing spent in these six months yet"
            />
          </CardContent>
        </Card>

        <div className="min-w-0 space-y-6">
          <Card className="gap-4">
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div className="space-y-1.5">
                <CardTitle className="text-base font-medium">Budget</CardTitle>
                <CardDescription>{label}</CardDescription>
              </div>
              <BudgetDialog budget={data.budget} />
            </CardHeader>
            <CardContent>
              {budget.state === "none" ? (
                <p className="text-muted-foreground text-sm">No budget set for this month</p>
              ) : (
                <TargetBar
                  value={data.spent}
                  target={data.budget}
                  extra={data.pending}
                  tone="accent"
                  label={`${formatLKR(data.spent)} of ${formatLKR(data.budget)}`}
                  figure={`${Math.round((data.spent / data.budget) * 100)}%`}
                  note={
                    budget.state === "over" ? (
                      <span className="text-destructive">Over by {formatLKR(budget.over)}</span>
                    ) : budget.state === "near" ? (
                      <span className="text-amber-700 dark:text-warning">
                        {formatLKR(data.budget - data.spent - data.pending)} left after waiting work
                      </span>
                    ) : (
                      `${formatLKR(data.budget - data.spent)} left`
                    )
                  }
                />
              )}
            </CardContent>
          </Card>

          <Card className="gap-4">
            <CardHeader>
              <CardTitle className="text-base font-medium">By section</CardTitle>
              <CardDescription>Approved work in {label}</CardDescription>
            </CardHeader>
            <CardContent>
              <RankedBars
                rows={data.sections
                  .filter((s) => s.spent > 0)
                  .map((s) => ({ key: s.key, label: s.section, value: s.spent }))}
                format={formatLKR}
                limit={5}
                empty="No approved work this month"
              />
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-6 2xl:grid-cols-2">
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-base font-medium">Payouts</CardTitle>
            <CardDescription>What each member is owed for {label} (salary and approved work)</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            {data.payouts.length === 0 ? (
              <EmptyState icon={BanknoteIcon} title="No work this month" className="mx-6" />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">Member</TableHead>
                    <TableHead className="hidden sm:table-cell">Bank</TableHead>
                    <TableHead className="hidden text-right md:table-cell">Salary</TableHead>
                    <TableHead className="hidden text-right md:table-cell">Work</TableHead>
                    <TableHead className="pr-6 text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.payouts.map((p) => (
                    <TableRow key={p.userId}>
                      <TableCell className="pl-6">
                        <Link href={`/admin/members/${p.userId}`} className="font-medium hover:underline">
                          {p.name}
                        </Link>
                        {p.pending > 0 && (
                          <p className="text-muted-foreground text-xs tabular-nums">{formatLKR(p.pending)} waiting</p>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden text-xs sm:table-cell">
                        {p.bankName ? (
                          <>
                            {p.bankName}
                            <br />
                            <span className="font-mono">{maskAccountNumber(p.bankLast4)}</span>
                          </>
                        ) : (
                          "Not added"
                        )}
                      </TableCell>
                      <TableCell className="hidden text-right font-mono tabular-nums md:table-cell">
                        {p.salary > 0 ? formatLKR(p.salary) : "–"}
                      </TableCell>
                      <TableCell className="hidden text-right font-mono tabular-nums md:table-cell">
                        {p.spent > 0 ? formatLKR(p.spent) : "–"}
                        {p.approvedItems > 0 && (
                          <span className="text-muted-foreground block text-xs">{p.approvedItems} items</span>
                        )}
                      </TableCell>
                      <TableCell className="pr-6 text-right font-mono font-medium tabular-nums">
                        {formatLKR(p.total)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="text-base font-medium">Spending by role</CardTitle>
            <CardDescription>Approved units and cost for {label}</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            {data.roles.length === 0 ? (
              <EmptyState icon={WalletIcon} title="No work this month" className="mx-6" />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">Role</TableHead>
                    <TableHead className="text-right">Units</TableHead>
                    {anyPending && <TableHead className="hidden text-right sm:table-cell">Waiting</TableHead>}
                    <TableHead className="pr-6 text-right">Spent</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.roles.map((r) => (
                    <TableRow key={r.roleId}>
                      <TableCell className="pl-6">
                        <p className="font-medium">{r.role}</p>
                        <p className="text-muted-foreground text-xs">{r.section}</p>
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">{formatNumber(r.units)}</TableCell>
                      {anyPending && (
                        <TableCell className="text-muted-foreground hidden text-right font-mono tabular-nums sm:table-cell">
                          {r.pending > 0 ? formatLKR(r.pending) : "–"}
                        </TableCell>
                      )}
                      <TableCell className="pr-6 text-right font-mono font-medium tabular-nums">
                        {formatLKR(r.spent)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
