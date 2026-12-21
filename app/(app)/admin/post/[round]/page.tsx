import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PackingStation } from "@/components/post/packing-station";
import { RoundWorkspace } from "@/components/post/round-workspace";
import { requirePostAccess } from "@/lib/auth";
import { uuid } from "@/lib/core/validation";
import {
  getPackingSummary,
  getPostRound,
  getPostRoundAccess,
  getPostRoundLabels,
  getPostRoundStaff,
} from "@/lib/post/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Speed Post round" };

export default async function PostRoundPage({ params, searchParams }: PageProps<"/admin/post/[round]">) {
  await requirePostAccess();
  const { round: id } = await params;
  const { step } = await searchParams;
  if (!uuid.safeParse(id).success) notFound();
  const supabase = await createClient();

  const access = await getPostRoundAccess(supabase, id);
  if (!access || (!access.view && !access.pack && !access.label)) notFound();

  // Pilot rounds open on the restricted Packing Station. Never fetch recipient data for pack-only staff.
  if (access.pilot) {
    const summary = await getPackingSummary(supabase, id);
    if (!summary) notFound();

    const [labels, staff, round, risksRes, learningRes] = await Promise.all([
      access.label ? getPostRoundLabels(supabase, id) : Promise.resolve(null),
      access.edit ? getPostRoundStaff(supabase, id) : Promise.resolve(null),
      access.edit ? getPostRound(supabase, id) : Promise.resolve(null),
      access.edit ? supabase.rpc("post_round_risks", { p_round: id }) : Promise.resolve({ data: null }),
      access.edit ? supabase.rpc("post_risk_learning") : Promise.resolve({ data: null }),
    ]);

    return (
      <PackingStation
        access={access}
        initialSummary={summary}
        initialLabels={labels}
        initialStaff={staff}
        initialRound={round}
        risks={Object.fromEntries((risksRes.data ?? []).map((r) => [r.parcel_id, r.reason]))}
        learning={learningRes.data?.[0] ?? { resolved: 0, returned: 0, needed: 30 }}
        initialStep={typeof step === "string" ? step : undefined}
      />
    );
  }

  // Legacy rounds (pre-pilot): require postal view access and keep the original workspace untouched.
  if (!access.view) notFound();
  const [round, { data: risks }, { data: learning }] = await Promise.all([
    getPostRound(supabase, id),
    supabase.rpc("post_round_risks", { p_round: id }),
    supabase.rpc("post_risk_learning"),
  ]);
  if (!round) notFound();
  return (
    <RoundWorkspace
      round={round}
      canEdit={access.edit}
      risks={Object.fromEntries((risks ?? []).map((r) => [r.parcel_id, r.reason]))}
      learning={learning?.[0] ?? { resolved: 0, returned: 0, needed: 30 }}
    />
  );
}
