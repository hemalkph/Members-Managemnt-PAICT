import type { Metadata } from "next";
import { LockIcon } from "lucide-react";
import { PublicSubmissionForm } from "@/components/al-results/public-submission-form";
import { Card, CardContent } from "@/components/ui/card";
import { getPublicAlCampaign } from "@/lib/al-results/queries";
import { PAYSLIP_ORGANISATION } from "@/lib/core/config";
import { createClient } from "@/lib/supabase/server";

// Never leaks student records or indexes public tokens in search engines.
export const metadata: Metadata = {
  title: "Submit A/L Result",
  description: PAYSLIP_ORGANISATION,
  robots: { index: false, follow: false },
};

export default async function PublicAlResultSubmitPage({ params }: PageProps<"/al-results/[token]">) {
  const { token } = await params;
  const supabase = await createClient();
  const campaign = await getPublicAlCampaign(supabase, token);

  if (!campaign) {
    return (
      <Card className="w-full max-w-md shadow-md">
        <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
          <div className="bg-muted text-muted-foreground flex size-12 items-center justify-center rounded-full">
            <LockIcon className="size-6" />
          </div>
          <h1 className="text-lg font-semibold">Submission link not found</h1>
          <p className="text-muted-foreground text-sm">
            This A/L results link is invalid or has been replaced. Please request the latest link from the{" "}
            <strong>{PAYSLIP_ORGANISATION}</strong> team.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!campaign.publicFormOpen) {
    return (
      <Card className="w-full max-w-md shadow-md">
        <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
          <div className="bg-muted text-muted-foreground flex size-12 items-center justify-center rounded-full">
            <LockIcon className="size-6" />
          </div>
          <h1 className="text-lg font-semibold">{campaign.title} — Submissions Closed</h1>
          <p className="text-muted-foreground text-sm">
            Online result submissions for this batch are currently paused. Please send your result directly via
            WhatsApp to the {PAYSLIP_ORGANISATION} team.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <PublicSubmissionForm
      token={token}
      examYear={campaign.examYear}
      title={campaign.title}
      organisation={PAYSLIP_ORGANISATION}
    />
  );
}
