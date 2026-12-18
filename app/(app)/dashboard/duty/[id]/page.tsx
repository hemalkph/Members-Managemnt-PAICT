import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DutyView, type Duty } from "@/components/member/duty-view";
import { requireUser } from "@/lib/auth";
import { pageAccess } from "@/lib/auth/page-access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Duty" };

/** One duty, for the person on it. Access is rechecked by my_duty, so an old link shows nothing. */
export default async function DutyPage({ params }: PageProps<"/dashboard/duty/[id]">) {
  const profile = await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_duty", { p_shift: id });
  if (!data) notFound();
  return <DutyView duty={data as unknown as Duty} canStock={pageAccess(profile, "tutes") === "edit"} />;
}
