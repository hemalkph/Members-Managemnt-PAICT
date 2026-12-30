import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { SheetNav } from "@/components/post/desk/nav";
import { PostingSheet } from "@/components/post/sheet/posting-sheet";
import { roundTabs } from "@/lib/post/posting-sheet";
import {
  getPackingSummary,
  getPostLabelFits,
  getPostLabelLayouts,
  getPostMonthRounds,
  getPostRound,
  getPostRoundAccess,
  getPostRoundLabels,
  getPostRoundStaff,
  getPostSheets,
} from "@/lib/post/queries";
import { DEFAULT_LAYOUT } from "@/lib/post/sheets";
import type { createClient } from "@/lib/supabase/server";
import { getTuteBatches } from "@/lib/tutes/queries";

/** One round as its posting sheet. Speed Post opens on it, and every sheet also has its own link. */
export async function RoundSheet({ supabase, id, parcel = null, nav }: { supabase: Awaited<ReturnType<typeof createClient>>; id: string; parcel?: string | null; nav?: ReactNode }) {
  const access = await getPostRoundAccess(supabase, id);
  if (!access || (!access.view && !access.pack && !access.label)) notFound();
  const summary = await getPackingSummary(supabase, id);
  if (!summary) notFound();
  const { month } = summary.round;
  const batchId = access.batch_id;

  // Never fetch names and addresses for people who only pack.
  const [labels, staff, round, rounds, risksRes, learningRes] = await Promise.all([
    access.label ? getPostRoundLabels(supabase, id) : null,
    access.edit ? getPostRoundStaff(supabase, id) : null,
    access.edit ? getPostRound(supabase, id) : null,
    getPostMonthRounds(supabase, batchId, month),
    access.edit ? supabase.rpc("post_round_risks", { p_round: id }) : { data: null },
    access.edit ? supabase.rpc("post_risk_learning") : { data: null },
  ]);

  // Label designs and approved tight fits are only open to label staff while the round is packing.
  const printing = labels && access.status === "packing";
  const [sheets, batches, layouts, fits] = await Promise.all([
    // Packing staff see only their own rounds, so no other months.
    access.view ? getPostSheets(supabase, batchId) : [],
    access.view && !nav ? getTuteBatches(supabase) : [],
    printing ? getPostLabelLayouts(supabase) : [],
    printing ? getPostLabelFits(supabase, labels.round.batch_id) : [],
  ]);

  return (
    <PostingSheet
      key={`${id} ${parcel}`}
      access={access}
      initialSummary={summary}
      initialLabels={labels}
      staff={staff}
      round={round}
      risks={Object.fromEntries((risksRes.data ?? []).map((r) => [r.parcel_id, r.reason]))}
      learning={learningRes.data?.[0] ?? { resolved: 0, returned: 0, needed: 30 }}
      layout={layouts[0]?.layout ?? DEFAULT_LAYOUT}
      fits={fits}
      tabs={roundTabs(rounds, batchId, month, access.edit)}
      nav={nav ?? (access.view ? <SheetNav batches={batches} batchId={batchId} month={month} sheets={sheets} studio={access.edit} /> : undefined)}
      initialParcel={parcel}
    />
  );
}
