import type { Metadata } from "next";
import { Suspense } from "react";
import { TuteDesk } from "@/components/tutes/desk/desk";
import { requirePage } from "@/lib/auth";
import { pageAccess } from "@/lib/auth/page-access";
import { isMonthKey, todayISO } from "@/lib/core/month";
import { uuid } from "@/lib/core/validation";
import { createClient } from "@/lib/supabase/server";
import { paperOfTab } from "@/lib/tutes/folders";
import { getTuteWorkspace } from "@/lib/tutes/queries";
import { sendDueRemindersLater } from "@/lib/work/deadlines";
import TutesLoading from "./loading";

export const metadata: Metadata = { title: "Tute stock" };

const param = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function TutesPage({ searchParams }: PageProps<"/admin/tutes">) {
  const { profile, canEdit } = await requirePage("tutes");
  const canPlan = pageAccess(profile, "class_ops") === "edit" || pageAccess(profile, "fee_reminders") === "edit";
  const sp = await searchParams;
  const month = isMonthKey(param(sp.month)) ? param(sp.month) : todayISO().slice(0, 7);
  const order = uuid.safeParse(param(sp.order)).data ?? null;
  const paper = order ? null : paperOfTab(param(sp.tab));
  return (
    // Another month is another desk: nothing stays open or half ticked from the one before.
    <Suspense key={month} fallback={<TutesLoading />}>
      <TutesData month={month} canEdit={canEdit} canPlan={canPlan} start={{ place: paper && { paper }, order: canEdit ? order : null }} />
    </Suspense>
  );
}

async function TutesData({ month, ...rest }: Pick<Parameters<typeof TuteDesk>[0], "month" | "canEdit" | "canPlan" | "start">) {
  const supabase = await createClient();
  const [data] = await Promise.all([
    getTuteWorkspace(supabase, month),
    // Backup for the 9:00 job: catch up on stock alerts after the page is sent.
    sendDueRemindersLater(supabase, "send_tute_stock_alerts"),
  ]);
  return <TuteDesk {...data} month={month} today={todayISO()} {...rest} />;
}
