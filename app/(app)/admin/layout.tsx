import { Suspense } from "react";
import { BirthdayBanner } from "@/components/admin/birthday-banner";
import { requireAnyPage } from "@/lib/auth";
import { getBirthdays } from "@/lib/members/birthday-queries";
import { todayISO } from "@/lib/core/month";
import { createClient } from "@/lib/supabase/server";

async function AdminBirthdayBanner() {
  const supabase = await createClient();
  const todays = (await getBirthdays(supabase, todayISO(), 0)).filter((p) => p.daysUntil === 0);
  return <BirthdayBanner people={todays} />;
}

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const profile = await requireAnyPage();

  return (
    <>
      {profile.is_admin && (
        <Suspense fallback={null}>
          <AdminBirthdayBanner />
        </Suspense>
      )}
      {children}
    </>
  );
}
