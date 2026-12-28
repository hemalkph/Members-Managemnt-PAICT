import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { SheetNav } from "@/components/post/desk/nav";
import type { SheetTab } from "@/components/post/sheet/paper";
import { PostingSheet } from "@/components/post/sheet/posting-sheet";
import {
  getPackingSummary,
  getPostLabelFits,
  getPostLabelLayouts,
  getPostRound,
  getPostRoundAccess,
  getPostRoundLabels,
  getPostRoundStaff,
  getPostSheets,
  sheetTabs,
  type PostSheet,
} from "@/lib/post/queries";
import { DEFAULT_LAYOUT } from "@/lib/post/sheets";
import type { createClient } from "@/lib/supabase/server";
import { getTuteBatches } from "@/lib/tutes/queries";

/** The tabs on this month's paper. Coordinators also get one to start a top-up, behind the main sheet. */
export function monthTabs(sheets: PostSheet[], batchId: string, month: string, canEdit: boolean): SheetTab[] {
  const tabs: SheetTab[] = sheetTabs(sheets, month);
  if (canEdit && sheets.some((s) => s.month === month && s.kind === "main"))
    tabs.push({ id: "draft", label: "+ Top-up", href: `/admin/post?batch=${batchId}&month=${month}&sheet=draft` });
  return tabs;
}

/** One round as its posting sheet. Speed Post opens on it, and every sheet also has its own link. */
export async function RoundSheet({ supabase, id, parcel = null, nav }: { supabase: Awaited<ReturnType<typeof createClient>>; id: string; parcel?: string | null; nav?: ReactNode }) {
  const access = await getPostRoundAccess(supabase, id);
  if (!access || (!access.view && !access.pack && !access.label)) notFound();
  const summary = await getPackingSummary(supabase, id);
  if (!summary) notFound();
  const { month } = summary.round;

  // Never fetch names and addresses for people who only pack.
  const [labels, staff, round, own, risksRes, learningRes] = await Promise.all([
    access.label ? getPostRoundLabels(supabase, id) : null,
    access.edit ? getPostRoundStaff(supabase, id) : null,
    access.edit ? getPostRound(supabase, id) : null,
    access.view ? supabase.from("post_rounds").select("batch_id").eq("id", id).single() : null,
    access.edit ? supabase.rpc("post_round_risks", { p_round: id }) : { data: null },
    access.edit ? supabase.rpc("post_risk_learning") : { data: null },
  ]);
  // Packing staff see only their own rounds, so no other months or sheets.
  const batchId = own?.data?.batch_id;

  // Label designs and approved tight fits are only open to label staff while the round is packing.
  const printing = labels && access.status === "packing";
  const [sheets, batches, layouts, fits] = await Promise.all([
    batchId ? getPostSheets(supabase, batchId) : [],
    batchId && !nav ? getTuteBatches(supabase) : [],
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
      tabs={batchId ? monthTabs(sheets, batchId, month, access.edit) : []}
      nav={nav ?? (batchId ? <SheetNav batches={batches} batchId={batchId} month={month} sheets={sheets} /> : undefined)}
      initialParcel={parcel}
    />
  );
}
