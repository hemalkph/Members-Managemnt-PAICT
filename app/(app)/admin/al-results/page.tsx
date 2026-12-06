import type { Metadata } from "next";
import { AlResultsWorkspace } from "@/components/al-results/al-results-workspace";
import {
  getAlCampaigns,
  getAlCampaignStudents,
  getAlCampaignSubmissions,
  getAlTeamMembers,
} from "@/lib/al-results/queries";
import { requirePage } from "@/lib/auth";
import { getSiteUrl } from "@/lib/core/env";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "A/L Results" };

function param(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function AlResultsAdminPage({ searchParams }: PageProps<"/admin/al-results">) {
  const { profile, canEdit } = await requirePage("al_results");
  const sp = await searchParams;
  const supabase = await createClient();

  const [campaigns, team] = await Promise.all([getAlCampaigns(supabase), getAlTeamMembers(supabase)]);

  const requestedId = param(sp.campaign);
  const selectedCampaign = campaigns.find((c) => c.id === requestedId) ?? campaigns[0] ?? null;

  const [students, submissions] = selectedCampaign
    ? await Promise.all([
        getAlCampaignStudents(supabase, selectedCampaign.id),
        getAlCampaignSubmissions(supabase, selectedCampaign.id),
      ])
    : [[], []];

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
      canEdit={canEdit}
    />
  );
}
