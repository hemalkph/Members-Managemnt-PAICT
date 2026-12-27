import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRightIcon, PackageIcon, TruckIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { MonthSelect } from "@/components/month-select";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { PreparePost, type PrepareTab } from "@/components/post/prepare-post";
import { PostWorkspace } from "@/components/post/post-workspace";
import { BatchSelect } from "@/components/tutes/batch-select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePostAccess } from "@/lib/auth";
import { isMonthKey, monthLabel, todayISO } from "@/lib/core/month";
import { previewPost } from "@/lib/post/contents";
import { getMyPostRounds, getPostMonth, getPostOverview, getPostRows, getPostTutes, type PostRowFilter } from "@/lib/post/queries";
import { getTuteBatches } from "@/lib/tutes/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Speed Post" };

function param(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function PostPage({ searchParams }: PageProps<"/admin/post">) {
  const { profile, post, canPack, canLabel } = await requirePostAccess();
  const sp = await searchParams;
  const supabase = await createClient();

  // Packing or label-only staff land straight on the rounds assigned to them — never on Prepare post.
  if (post === "none") {
    const assigned = await getMyPostRounds(supabase);
    const dutyLabel = (d: "pack" | "label") => (d === "pack" ? "Packing" : "Labels and numbers");
    return (
      <div className="space-y-4">
        <PageHeader
          title="Speed Post"
          description={
            canPack && canLabel
              ? "Your assigned rounds for bulk packing, printing labels and scanning tracking numbers."
              : canPack
                ? "Your assigned rounds for bulk packing. Open a round to see trays, books and rack locations."
                : "Your assigned rounds for printing labels and recording Speed Post tracking numbers."
          }
        />
        {assigned.length === 0 ? (
          <EmptyState
            icon={PackageIcon}
            title="No rounds assigned to you right now"
            description="When a Speed Post coordinator assigns you to a released round, it will show up here."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {assigned.map((r) => (
              <Link key={r.id} href={`/admin/post/${r.id}`} className="group">
                <Card className="group-hover:border-primary/40 gap-2 transition-colors">
                  <CardHeader className="flex flex-row items-center justify-between gap-3">
                    <CardTitle className="text-base">
                      {r.batch} · {monthLabel(r.month)} {r.kind === "main" ? "main round" : "top-up"}
                    </CardTitle>
                    <Badge variant="warning">{r.status === "handed_over" ? "Add numbers" : "Packing"}</Badge>
                  </CardHeader>
                  <CardContent className="text-muted-foreground flex items-center justify-between gap-3 text-sm">
                    <div className="flex flex-wrap gap-1.5">
                      {r.duties.map((d) => (
                        <Badge key={d} variant="secondary">
                          {dutyLabel(d)}
                        </Badge>
                      ))}
                    </div>
                    <ArrowRightIcon className="size-4 shrink-0" />
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  }

  const canEdit = post === "edit";

  const batches = await getTuteBatches(supabase);
  const requestedBatch = param(sp.batch);
  const batchId = batches.some((b) => b.id === requestedBatch)
    ? requestedBatch
    : (batches.find((b) => b.isActive)?.id ?? batches[0]?.id ?? "");
  const month = isMonthKey(param(sp.month)) ? param(sp.month) : todayISO().slice(0, 7);

  const header = (
    <PageHeader
      title="Speed Post"
      description="Post each month's tutes: upload the Speed Post list, build a round, pack, scan tracking numbers, hand over."
      actions={
        batches.length > 0 && (
          <>
            <BatchSelect batches={batches} value={batchId} />
            <MonthSelect value={month} calendar />
          </>
        )
      }
    />
  );

  if (!batchId) {
    return (
      <div className="space-y-4">
        {header}
        <EmptyState icon={TruckIcon} title="No batches yet" description="Add a batch in Batches & exams first." />
      </div>
    );
  }

  // Batches in the Speed Post pilot prepare by class card and release a reviewed draft.
  if (batches.find((b) => b.id === batchId)?.postPilot) {
    const tab = (["lists", "review", "specials", "labels"] as const).find((t) => t === param(sp.tab)) ?? "lists";
    const filter = (["all", "issues", "matches", "homes", "new", "specials", "holds", "removed"] as const).find((f) => f === param(sp.filter)) ?? "all";
    return (
      <div className="space-y-4">
        {header}
        <Suspense key={`${batchId}-${month}`} fallback={<PageSkeleton cards={4} layout="list" />}>
          <PrepareSection batchId={batchId} month={month} canEdit={canEdit} canLinkStock={profile.is_main_admin} tab={tab} filter={filter} />
        </Suspense>
      </div>
    );
  }

  const data = await getPostMonth(supabase, batchId, month);

  return (
    <div className="space-y-4">
      {header}
      <PostWorkspace {...data} batchId={batchId} month={month} canEdit={canEdit} tab={param(sp.tab) === "addresses" ? "addresses" : "rounds"} />
    </div>
  );
}

async function PrepareSection({
  batchId,
  month,
  canEdit,
  canLinkStock,
  tab,
  filter,
}: {
  batchId: string;
  month: string;
  canEdit: boolean;
  canLinkStock: boolean;
  tab: PrepareTab;
  filter: PostRowFilter;
}) {
  const supabase = await createClient();
  const [overview, tutes] = await Promise.all([getPostOverview(supabase, batchId, month), getPostTutes(supabase)]);
  const draftId = overview.draft?.id;
  const [preview, firstRows] = draftId
    ? await Promise.all([previewPost(supabase, draftId), tab === "review" ? getPostRows(supabase, draftId, { filter }) : null])
    : [null, null];
  return (
    <PreparePost
      overview={overview}
      preview={preview}
      firstRows={firstRows}
      tutes={tutes}
      batchId={batchId}
      month={month}
      canEdit={canEdit}
      canLinkStock={canLinkStock}
      tab={tab}
      filter={filter}
    />
  );
}
