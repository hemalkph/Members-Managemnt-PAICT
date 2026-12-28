import { connection } from "next/server";
import { ReportForm } from "@/components/help/report-form";
import { todayISO } from "@/lib/core/month";
import { helpIsOpen } from "@/lib/help/server";

export default async function HelpPage() {
  await connection();
  const now = Number(todayISO().slice(0, 4));
  return <ReportForm open={await helpIsOpen()} years={[now, now + 1, now + 2, now + 3]} />;
}
