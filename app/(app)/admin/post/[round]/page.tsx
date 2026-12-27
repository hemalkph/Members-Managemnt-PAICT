import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RoundWorkspace } from "@/components/post/round-workspace";
import { PostingSheet } from "@/components/post/sheet/posting-sheet";
import { requirePostAccess } from "@/lib/auth";
import { uuid } from "@/lib/core/validation";
import {
  getPackingSummary,
  getPostLabelFits,
  getPostLabelLayouts,
  getPostRound,
  getPostRoundAccess,
  getPostRoundLabels,
  getPostRoundStaff,
  getSheetTabs,
} from "@/lib/post/queries";
import { DEFAULT_LAYOUT } from "@/lib/post/sheets";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Speed Post round" };

export default async function PostRoundPage({ params }: PageProps<"/admin/post/[round]">) {
  await requirePostAccess();
  const { round: id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const supabase = await createClient();

  const access = await getPostRoundAccess(supabase, id);
  if (!access || (!access.view && !access.pack && !access.label)) notFound();

  // Rounds released from Prepare post open as a posting sheet. Never fetch recipient data for pack-only staff.
  if (access.pilot) {
    const summary = await getPackingSummary(supabase, id);
    if (!summary) notFound();

    const [labels, staff, round, tabs, risksRes, learningRes] = await Promise.all([
      access.label ? getPostRoundLabels(supabase, id) : Promise.resolve(null),
      access.edit ? getPostRoundStaff(supabase, id) : Promise.resolve(null),
      access.edit ? getPostRound(supabase, id) : Promise.resolve(null),
      getSheetTabs(supabase, summary.round),
      access.edit ? supabase.rpc("post_round_risks", { p_round: id }) : Promise.resolve({ data: null }),
      access.edit ? supabase.rpc("post_risk_learning") : Promise.resolve({ data: null }),
    ]);

    // Label designs and approved tight fits are only open to label staff while the round is packing.
    const [layouts, fits] =
      labels && access.status === "packing"
        ? await Promise.all([getPostLabelLayouts(supabase), getPostLabelFits(supabase, labels.round.batch_id)])
        : [[], []];

    return (
      <PostingSheet
        key={id}
        access={access}
        initialSummary={summary}
        initialLabels={labels}
        staff={staff}
        round={round}
        risks={Object.fromEntries((risksRes.data ?? []).map((r) => [r.parcel_id, r.reason]))}
        learning={learningRes.data?.[0] ?? { resolved: 0, returned: 0, needed: 30 }}
        layout={layouts[0]?.layout ?? DEFAULT_LAYOUT}
        fits={fits}
        tabs={tabs}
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
