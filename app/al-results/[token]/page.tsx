import type { Metadata } from "next";
import { PublicNotice as Notice } from "@/components/al-results/public-notice";
import { PublicSubmissionForm } from "@/components/al-results/public-submission-form";
import { getPublicAlCampaign } from "@/lib/al-results/queries";
import { PAYSLIP_ORGANISATION } from "@/lib/core/config";
import { createClient } from "@/lib/supabase/server";

// Never leaks student records or indexes public tokens in search engines.
export const metadata: Metadata = {
  title: "Share your A/L result",
  description: PAYSLIP_ORGANISATION,
  robots: { index: false, follow: false },
};

export default async function PublicAlResultSubmitPage({ params }: PageProps<"/al-results/[token]">) {
  const { token } = await params;
  const supabase = await createClient();
  const campaign = await getPublicAlCampaign(supabase, token);

  if (!campaign) {
    return (
      <Notice title="This link has changed">
        This form link is old or was replaced. Ask {PAYSLIP_ORGANISATION} for the new link
      </Notice>
    );
  }

  if (!campaign.publicFormOpen) {
    return (
      <Notice title={`${campaign.title} isn't taking results now`}>
        The form is paused for now. Send your result to {PAYSLIP_ORGANISATION} on WhatsApp instead
      </Notice>
    );
  }

  return (
    <PublicSubmissionForm
      token={token}
      examYear={campaign.examYear}
      organisation={PAYSLIP_ORGANISATION}
    />
  );
}
