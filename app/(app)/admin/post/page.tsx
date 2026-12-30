import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon, TruckIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { SheetNav } from "@/components/post/desk/nav";
import { MySheets } from "@/components/post/desk/my-sheets";
import { PrepareDesk } from "@/components/post/desk/desk";
import { DraftLabels } from "@/components/post/draft-labels";
import { RoundSheet } from "@/components/post/round-sheet";
import { Button } from "@/components/ui/button";
import { requirePostAccess } from "@/lib/auth";
import { isMonthKey, monthLabel, todayISO } from "@/lib/core/month";
import { previewPost } from "@/lib/post/contents";
import { roundTabs } from "@/lib/post/posting-sheet";
import { getMyPostRounds, getPostEarlier, getPostMonthRounds, getPostOverview, getPostRows, getPostSheets, getPostTutes } from "@/lib/post/queries";
import { createClient } from "@/lib/supabase/server";
import { getTuteBatches } from "@/lib/tutes/queries";

export const metadata: Metadata = { title: "Speed Post" };

const param = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** Speed Post opens on the sheet that has work on it, so nobody has to look for it. */
export default async function PostPage({ searchParams }: PageProps<"/admin/post">) {
  const { profile, post } = await requirePostAccess();
  const sp = await searchParams;
  const supabase = await createClient();

  // Packing and label staff see only the sheets they were given.
  if (post === "none") {
    const mine = await getMyPostRounds(supabase);
    if (mine.length === 1)
      return (
        <RoundSheet
          supabase={supabase}
          id={mine[0].id}
          nav={
            <p className="text-muted-foreground text-sm">
              {mine[0].batch}, {monthLabel(mine[0].month)}
            </p>
          }
        />
      );
    return <MySheets sheets={mine} />;
  }

  const canEdit = post === "edit";
  const batches = await getTuteBatches(supabase);
  const batchId = (batches.find((b) => b.id === param(sp.batch)) ?? batches.find((b) => b.isActive) ?? batches[0])?.id;
  if (!batchId)
    return (
      <div className="space-y-4">
        <PageHeader title="Speed Post" />
        <EmptyState icon={TruckIcon} title="No batches yet" description="Add a batch in Batches & exams first." />
      </div>
    );

  const today = todayISO().slice(0, 7);
  const asked = isMonthKey(param(sp.month)) ? param(sp.month) : null;
  const sheets = await getPostSheets(supabase, batchId);
  let month = asked ?? today;
  let overview = await getPostOverview(supabase, batchId, month);
  // Early in a month, last month's round may still be on the packing table.
  if (!asked && !overview.draft && !sheets.some((s) => s.month === today)) {
    const packing = sheets.find((s) => s.status === "packing");
    if (packing) {
      month = packing.month;
      overview = await getPostOverview(supabase, batchId, month);
    }
  }

  const draft = overview.draft?.state === "open" ? overview.draft : null;
  const rows = draft ? (await getPostRows(supabase, draft.id, { limit: 5000 })).rows : [];
  const own = sheets.filter((s) => s.month === month);
  const want = param(sp.sheet);
  const round = own.find((s) => s.status === "packing") ?? (rows.length ? undefined : own.at(-1));
  const nav = <SheetNav batches={batches} batchId={batchId} month={month} sheets={sheets} studio={canEdit} />;
  const here = `/admin/post?batch=${batchId}&month=${month}&sheet=draft`;

  if (round && want !== "draft" && want !== "labels") return <RoundSheet supabase={supabase} id={round.id} nav={nav} />;

  const [preview, earlier, rounds, removed, tutes] = await Promise.all([
    draft && rows.length ? previewPost(supabase, draft.id) : null,
    draft && rows.length ? getPostEarlier(supabase, draft.id) : { sent: [], ask: [] },
    getPostMonthRounds(supabase, batchId, month),
    // shortcut: every student of the sheet is read at once, page through them above 5000 a month.
    draft ? getPostRows(supabase, draft.id, { filter: "removed", limit: 5000 }) : null,
    getPostTutes(supabase),
  ]);

  if (draft && want === "labels")
    return (
      <div className="space-y-5">
        <PageHeader
          leading={
            <Button asChild size="icon" variant="ghost" aria-label="Back to the sheet">
              <Link href={here}>
                <ArrowLeftIcon />
              </Link>
            </Button>
          }
          title={<h1 className="text-xl font-medium tracking-tight">Labels</h1>}
          description={`${monthLabel(month)}, round ${rounds.next}, before packing starts`}
        />
        <DraftLabels
          draftId={draft.id}
          round={rounds.next}
          batchId={batchId}
          revision={draft.revision}
          canEdit={canEdit}
          parcels={preview?.totals.parcels ?? 0}
          canEditSender={canEdit}
        />
      </div>
    );

  return (
    <PrepareDesk
      key={`${batchId} ${month} ${rounds.next}`}
      batches={batches}
      batchId={batchId}
      month={month}
      sheets={sheets}
      tabs={roundTabs({ ...rounds, preparing: false }, batchId, month, false)}
      round={rounds.next}
      overview={overview}
      preview={preview}
      earlier={earlier}
      rows={removed ? [...rows, ...removed.rows] : rows}
      tutes={tutes}
      canEdit={canEdit}
      canLinkStock={profile.is_main_admin}
    />
  );
}
