import type { Metadata } from "next";
import { PublicNotice } from "@/components/al-results/public-notice";
import { ProgressView } from "@/components/al-results/progress-view";
import { getAlProgressCalling, getAlProgressSnapshot } from "@/lib/al-results/queries";
import { PAYSLIP_ORGANISATION } from "@/lib/core/config";
import { createClient } from "@/lib/supabase/server";

// Student names are on this page: keep it out of search engines.
export const metadata: Metadata = {
  title: "A/L results progress",
  description: PAYSLIP_ORGANISATION,
  robots: { index: false, follow: false },
};

export default async function AlResultsProgressPage({ params }: PageProps<"/al-results/progress/[token]">) {
  const { token } = await params;
  const supabase = await createClient();
  const [snapshot, calling] = await Promise.all([getAlProgressSnapshot(supabase, token), getAlProgressCalling(supabase, token)]);

  if (!snapshot) {
    return (
      <PublicNotice title="This link has changed">
        This progress link is old or was turned off. Ask {PAYSLIP_ORGANISATION} for the new link
      </PublicNotice>
    );
  }

  return (
    <ProgressView
      token={token}
      title={snapshot.campaign.title}
      students={snapshot.students}
      team={snapshot.team}
      updatedAt={new Date().toISOString()}
      calling={calling}
    />
  );
}
