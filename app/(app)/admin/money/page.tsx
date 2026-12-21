import type { Metadata } from "next";
import { Suspense } from "react";
import { AlertTriangleIcon, BanknoteIcon, ReceiptIcon, TrendingUpIcon } from "lucide-react";
import { LazyMirrorBars } from "@/components/charts/lazy";
import { mirrorRows } from "@/components/charts/data";
import { CardBoundary } from "@/components/card-error";
import { EmptyState } from "@/components/empty-state";
import { ClassMargins } from "@/components/money/class-margin";
import { ExpenseQueue } from "@/components/money/expense-requests";
import { ClassFeesCard } from "@/components/money/class-fees-card";
import { MoneyTable } from "@/components/money/money-table";
import { MonthSelect } from "@/components/month-select";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireMainAdmin } from "@/lib/auth";
import { dateToMonthKey, isMonthKey, monthLabel, todayISO } from "@/lib/core/month";
import { getExpenseQueue } from "@/lib/money/expenses";
import { getClassMargins, getMoneyPage, type ClassFeeRow, type MoneyMonth } from "@/lib/money/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Income & profit" };

export default async function MoneyPage({ searchParams }: PageProps<"/admin/money">) {
  const profile = await requireMainAdmin();
  // Class fees follow calendar months (pay months run 11th–10th), so default to this calendar month.
  const thisMonth = dateToMonthKey(todayISO());
  const param = (await searchParams).month;
  const month = typeof param === "string" && isMonthKey(param) ? param : thisMonth;
  const supabase = await createClient();
  const { months, fees, error } = await getMoneyPage(supabase, month);
  const current = months.at(-1);

  const header = (
    <PageHeader
      title="Income & profit"
      description="Income from class fees against staff pay, printing, postage and accepted expenses. For main admins only."
      actions={<MonthSelect value={month} calendar />}
    />
  );

  if (error || !current) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState
          icon={AlertTriangleIcon}
          title="Couldn't load income and costs"
          description={error ?? "Please try again."}
        />
      </div>
    );
  }

  const costs = current.staff + current.printing + current.postage + current.expenses;
  const short = monthLabel(month, "short");

  return (
    <div className="space-y-6">
      {header}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={`Income in ${short}`}
          value={current.income}
          prefix="Rs."
          icon={BanknoteIcon}
          tone="success"
          hint="Estimate: paid students × class fee"
        />
        <StatCard
          label={`Costs in ${short}`}
          value={costs}
          prefix="Rs."
          icon={ReceiptIcon}
          hint={current.staffClosed ? "Staff pay, printing, postage, expenses" : "Staff pay is an estimate"}
          delay={0.1}
        />
        <StatCard
          label={`Profit in ${short}`}
          value={current.profit}
          prefix="Rs."
          icon={TrendingUpIcon}
          tone={current.profit < 0 ? "warning" : "primary"}
          delay={0.2}
        />
        {current.missingFees > 0 && (
          <StatCard
            label="Classes without a fee"
            value={current.missingFees}
            icon={AlertTriangleIcon}
            tone="warning"
            hint="Their income is left out"
            delay={0.3}
          />
        )}
      </div>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>Income against costs</CardTitle>
          <CardDescription className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-[2px] bg-[var(--chart-2)]" /> Income
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-[2px] bg-[var(--chart-3)]" /> Costs, lighter while staff pay is an
              estimate
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="bg-primary h-0.5 w-3 rounded-full" /> Profit
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <LazyMirrorBars data={mirrorRows(months)} height={288} />
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>Class margins in {short}</CardTitle>
          <CardDescription>
            Direct costs go to their class. Shared costs stay unallocated until you split them, so no class looks better
            or worse than it is.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CardBoundary label="class margins">
            <Suspense fallback={<Skeleton className="h-64 w-full rounded-lg" />}>
              <MarginsSection month={current} fees={fees} />
            </Suspense>
          </CardBoundary>
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>Expense requests</CardTitle>
          <CardDescription>
            Purchases and receipts members sent. Your own requests wait for another main admin. Recording a
            reimbursement does not send money or change payroll.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CardBoundary label="expense requests">
            <Suspense fallback={<Skeleton className="h-32 w-full rounded-lg" />}>
              <ExpensesSection me={profile.id} />
            </Suspense>
          </CardBoundary>
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Last 6 months</CardTitle>
            <CardDescription>
              Income is worked out from each class&apos;s paid count and fee, or from the amounts on the paid list when
              it has them. Staff pay follows pay months (11th to the 10th).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MoneyTable months={months} />
          </CardContent>
        </Card>
        <ClassFeesCard fees={fees} thisMonth={thisMonth} />
      </div>
    </div>
  );
}

async function MarginsSection({ month, fees }: { month: MoneyMonth; fees: ClassFeeRow[] }) {
  const supabase = await createClient();
  const data = await getClassMargins(supabase, month, fees);
  return <ClassMargins data={data} monthKey={month.key} />;
}

async function ExpensesSection({ me }: { me: string }) {
  const supabase = await createClient();
  return <ExpenseQueue requests={await getExpenseQueue(supabase)} me={me} />;
}
