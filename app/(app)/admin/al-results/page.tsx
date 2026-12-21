import type { Metadata } from "next";
import { AlResultsWorkspace } from "@/components/al-results/al-results-workspace";
import { requireAlResults } from "@/lib/al-results/access";
import {
  getAlCampaigns,
  getAlCampaignStudents,
  getAlCampaignSubmissions,
  getAlHelperCampaigns,
  getAlTeamMembers,
} from "@/lib/al-results/queries";
import { getSiteUrl } from "@/lib/core/env";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "A/L Results" };

function param(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function AlResultsAdminPage({ searchParams }: PageProps<"/admin/al-results">) {
  const { profile, role } = await requireAlResults();
  const helper = role === "helper";
  const sp = await searchParams;
  const supabase = await createClient();

  // Helpers only know their batches' titles, and only read the students they claimed.
  const campaigns = helper ? await getAlHelperCampaigns(supabase) : await getAlCampaigns(supabase);

  const requestedId = param(sp.campaign);
  const selectedCampaign = campaigns.find((c) => c.id === requestedId) ?? campaigns[0] ?? null;

  const [students, submissions, team] = selectedCampaign
    ? await Promise.all([
        getAlCampaignStudents(supabase, selectedCampaign.id),
        helper ? Promise.resolve([]) : getAlCampaignSubmissions(supabase, selectedCampaign.id),
        helper ? Promise.resolve([]) : getAlTeamMembers(supabase, selectedCampaign.id),
      ])
    : [[], [], helper ? [] : await getAlTeamMembers(supabase, null)];

  return (
    <AlResultsWorkspace
      campaigns={campaigns}
      selectedCampaign={selectedCampaign}
      initialStudents={students}
      initialSubmissions={submissions}
      team={team}
      currentUserId={profile.id}
      currentUserName={profile.full_name || profile.email}
      siteUrl={getSiteUrl()}
      role={role}
    />
  );
}
