import type { Metadata } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { PageHeader } from "@/components/page-header";
import { TuteStockSkeleton } from "@/components/tutes/tute-stock-skeleton";
import { TuteWorkspace, type TuteTab } from "@/components/tutes/tute-workspace";
import { MonthSelect } from "@/components/month-select";
import { requirePage } from "@/lib/auth";
import { pageAccess } from "@/lib/auth/page-access";
import { isMonthKey, todayISO } from "@/lib/core/month";
import { uuid } from "@/lib/core/validation";
import { getTuteWorkspace } from "@/lib/tutes/queries";
import {
  RACK_DENSITY_COOKIE,
  RACK_GROUP_COOKIE,
  STOCK_VIEW_COOKIE,
  readRackDensity,
  readRackGroup,
  readStockView,
  type RackDensity,
  type RackGroupBy,
  type StockView,
} from "@/lib/tutes/rack";
import { sendDueRemindersLater } from "@/lib/work/deadlines";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Tute stock" };

const TABS: TuteTab[] = ["stock", "plan", "jobs", "history"];

function param(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function TutesPage({ searchParams }: PageProps<"/admin/tutes">) {
  const { profile, canEdit } = await requirePage("tutes");
  const canSchedule = pageAccess(profile, "class_ops") === "edit" || pageAccess(profile, "fee_reminders") === "edit";
  const sp = await searchParams;
  const month = isMonthKey(param(sp.month)) ? param(sp.month) : todayISO().slice(0, 7);
  const tab = TABS.find((t) => t === param(sp.tab)) ?? "stock";
  const orderParam = param(sp.order);
  const orderTuteId = uuid.safeParse(orderParam).success ? orderParam : null;
  // The Stock tab's view and rack grouping, remembered so the first paint is already the right one.
  const jar = await cookies();
  const stockView = readStockView(jar.get(STOCK_VIEW_COOKIE)?.value);
  const rackGroup = readRackGroup(jar.get(RACK_GROUP_COOKIE)?.value);
  const rackDensity = readRackDensity(jar.get(RACK_DENSITY_COOKIE)?.value);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Tute stock"
        description="One shelf for every batch: keep the copies and see what to print."
        actions={<MonthSelect value={month} calendar />}
      />
      <Suspense fallback={<TuteStockSkeleton view={tab === "stock" ? stockView : "list"} />}>
        <TutesData
          month={month}
          tab={tab}
          canEdit={canEdit}
          canSchedule={canSchedule}
          orderTuteId={orderTuteId}
          stockView={stockView}
          rackGroup={rackGroup}
          rackDensity={rackDensity}
        />
      </Suspense>
    </div>
  );
}

/** The data part of the page, streamed in after the header. */
async function TutesData({
  month,
  ...rest
}: {
  month: string;
  tab: TuteTab;
  canEdit: boolean;
  canSchedule: boolean;
  orderTuteId: string | null;
  stockView: StockView;
  rackGroup: RackGroupBy;
  rackDensity: RackDensity;
}) {
  const supabase = await createClient();
  const [data] = await Promise.all([
    getTuteWorkspace(supabase, month),
    // Backup for the 9:00 job: catch up on stock alerts after the page is sent.
    sendDueRemindersLater(supabase, "send_tute_stock_alerts"),
  ]);
  return <TuteWorkspace {...data} month={month} {...rest} />;
}
