import type { Metadata } from "next";
import { LockIcon } from "lucide-react";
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

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="bg-card w-full max-w-xl rounded-2xl border p-5 text-center shadow-sm sm:p-6">
      <div className="bg-muted text-muted-foreground mx-auto flex size-12 items-center justify-center rounded-full">
        <LockIcon className="size-5" />
      </div>
      <h1 className="mt-4 text-lg font-medium">{title}</h1>
      <p className="text-muted-foreground mt-2 text-sm">{children}</p>
    </section>
  );
}
