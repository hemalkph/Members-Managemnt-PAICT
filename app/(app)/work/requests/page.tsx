import type { Metadata } from "next";
import { WorkTabs } from "@/components/member/work-tabs";
import { MyRequests } from "@/components/money/expense-requests";
import { PageHeader } from "@/components/page-header";
import { requireCompleteProfile } from "@/lib/auth";
import { getExpenseClassOptions, getMyExpenses } from "@/lib/money/expenses";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Requests" };

export default async function RequestsPage() {
  const profile = await requireCompleteProfile();
  const supabase = await createClient();
  const [requests, classes] = await Promise.all([
    getMyExpenses(supabase, profile.id),
    getExpenseClassOptions(supabase),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title="My work" description="Purchases and expenses for the classes, with their receipts." />
      <WorkTabs value="requests" />
      <MyRequests requests={requests} classes={classes} me={profile.id} />
    </div>
  );
}
