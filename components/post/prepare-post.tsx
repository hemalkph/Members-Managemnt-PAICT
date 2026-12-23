"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowRightIcon, ClipboardListIcon, PackageIcon } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { SlidingTabs } from "@/components/fx/sliding-tabs";
import { CardSets } from "@/components/post/card-sets";
import { DraftLabels } from "@/components/post/draft-labels";
import { blockerCounts, ReleaseReview, shortagesOf } from "@/components/post/release-review";
import { ReviewRows } from "@/components/post/review-rows";
import type { PostTute } from "@/components/post/tute-picker";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { confirmCleanPostAction, openPostDraftAction, removeTopUpAction } from "@/lib/actions/post";
import { monthLabel } from "@/lib/core/month";
import type { PostPreview } from "@/lib/post/contents";
import { nextAction } from "@/lib/post/next-action";
import type { PostOverview, PostRowFilter, PostRowPage } from "@/lib/post/queries";

export type PrepareTab = "lists" | "review" | "specials" | "labels";

/** Prepare post: the work on the left, the live packing preview on the right (below on a phone). */
export function PreparePost({
  overview,
  preview,
  firstRows,
  tutes,
  batchId,
  month,
  canEdit,
  canLinkStock,
  tab: initialTab,
  filter: initialFilter,
}: {
  overview: PostOverview;
  preview: PostPreview | null;
  firstRows: PostRowPage | null;
  tutes: PostTute[];
  batchId: string;
  month: string;
  canEdit: boolean;
  canLinkStock: boolean;
  tab: PrepareTab;
  filter: PostRowFilter;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<PrepareTab>(initialTab);
  const [filter, setFilter] = useState<PostRowFilter>(initialFilter);
  const [pending, startTransition] = useTransition();
  const draft = overview.draft;

  // Tab and filter live in the URL so a refresh or a shared link opens the same view.
  const remember = (t: PrepareTab, f: PostRowFilter) => {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", t);
    if (t === "review" && f !== "all") url.searchParams.set("filter", f);
    else url.searchParams.delete("filter");
    window.history.replaceState(null, "", url);
  };
  const go = (t: PrepareTab, f: PostRowFilter = filter) => {
    setTab(t);
    setFilter(f);
    remember(t, f);
  };

  const start = (kind: "main" | "top_up") =>
    startTransition(async () => {
      const res = await openPostDraftAction({ batch_id: batchId, month, kind });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      router.refresh();
    });

  // The month's other rounds: an open draft or a newer top-up takes this page over, but they still need packing.
  const topUps = overview.rounds.filter((r) => r.kind === "top_up");
  const roundLinks = overview.rounds
    .filter((r) => r.id !== draft?.round_id)
    .map((r) => (
      <Button key={r.id} asChild variant="outline">
        <Link href={`/admin/post/${r.id}`}>
          <PackageIcon />
          {r.kind === "top_up"
            ? `Open top-up ${topUps.indexOf(r) + 1}`
            : r.status === "packing"
              ? "Open the packing round"
              : "Open the posted round"}
        </Link>
      </Button>
    ));

  if (!draft) {
    return (
      <EmptyState
        icon={ClipboardListIcon}
        title={`Nothing prepared for ${monthLabel(month)} yet`}
        description="Start a draft, then upload each class card's list. Nothing is final until you release."
        action={
          canEdit ? (
            <Button onClick={() => start(overview.has_main ? "top_up" : "main")} disabled={pending}>
              {overview.has_main ? "Prepare a top-up" : `Prepare ${monthLabel(month, "short")} post`}
            </Button>
          ) : undefined
        }
      />
    );
  }

  const next = nextAction({
    state: draft.state,
    roundId: draft.round_id,
    rows: overview.counts?.rows ?? 0,
    parcels: preview?.totals.parcels ?? 0,
    blockers: blockerCounts(preview),
    cleanAddresses: overview.counts?.clean ?? 0,
    overlaps: overview.counts?.overlaps ?? 0,
    shortages: shortagesOf(preview, overview),
  });

  const onNext = (target: string) => {
    if (target.startsWith("/")) return router.push(target);
    if (target === "action:confirm-clean") {
      return startTransition(async () => {
        const res = await confirmCleanPostAction({ draft_id: draft.id });
        if (!res.ok) return void toast.error(res.error);
        toast.success(res.message);
        router.refresh();
      });
    }
    if (target === "action:release") return document.getElementById("post-release")?.scrollIntoView({ behavior: "smooth" });
    const [, t, f] = target.split(":");
    go(t as PrepareTab, (f as PostRowFilter) ?? "all");
  };

  const released = draft.state === "released";
  const removeTopUp = () =>
    startTransition(async () => {
      const res = await removeTopUpAction({ draft_id: draft.id });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      router.refresh();
    });

  return (
    <div className="space-y-4 pb-24 lg:pb-0">
      {released && (
        <Card className="gap-2 py-4">
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 px-4">
            <div className="space-y-1">
              <CardTitle className="text-base">Released to packing</CardTitle>
              <CardDescription>
                This month&apos;s parcels are fixed. Students added later go in a top-up with their own review.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              {roundLinks}
              {canEdit && (
                <Button variant="outline" onClick={() => start("top_up")} disabled={pending}>
                  Prepare a top-up
                </Button>
              )}
            </div>
          </CardHeader>
        </Card>
      )}
      {!released && draft.kind === "top_up" && (
        <Card className="gap-2 py-4">
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 px-4">
            <div className="space-y-1">
              <CardTitle className="text-base">Preparing a top-up</CardTitle>
              <CardDescription>
                A second round for students who joined after the main one. The rounds already released stay as they are.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              {roundLinks}
              {canEdit && overview.counts?.rows === 0 && (
                <Button variant="outline" onClick={removeTopUp} disabled={pending}>
                  Remove top-up
                </Button>
              )}
            </div>
          </CardHeader>
        </Card>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-3">
          <div className="overflow-x-auto pb-1">
            <SlidingTabs
              value={tab}
              aria-label="Prepare post sections"
              tabs={[
                { key: "lists", label: "Lists & tutes", onSelect: () => go("lists") },
                {
                  key: "review",
                  label: "Review",
                  count: overview.counts?.issues || undefined,
                  onSelect: () => go("review"),
                },
                {
                  key: "specials",
                  label: "Specials",
                  count: overview.counts?.specials || undefined,
                  onSelect: () => go("specials"),
                },
                { key: "labels", label: "Labels", onSelect: () => go("labels") },
              ]}
            />
          </div>

          {tab === "lists" && <CardSets overview={overview} month={month} batchId={batchId} tutes={tutes} canEdit={canEdit} />}
          {tab === "review" && (
            <ReviewRows
              overview={overview}
              first={firstRows}
              firstFilter={initialFilter}
              filter={filter}
              month={month}
              tutes={tutes}
              canEdit={canEdit}
              // Remounts only when the next action picks a filter; the list's own buttons just update the URL.
              onFilterChange={(f) => remember("review", f)}
              key={`review-${filter}`}
            />
          )}
          {tab === "specials" && (
            <ReviewRows overview={overview} first={null} firstFilter={initialFilter} filter="specials" month={month} tutes={tutes} canEdit={canEdit} specials />
          )}
          {tab === "labels" && (
            <DraftLabels
              draftId={draft.id}
              batchId={batchId}
              revision={draft.revision}
              canEdit={canEdit && !released}
              parcels={preview?.totals.parcels ?? 0}
              canEditSender={canEdit}
            />
          )}
        </div>

        <div className="lg:sticky lg:top-4">
          <ReleaseReview overview={overview} preview={preview} next={next} onNext={onNext} canEdit={canEdit} canLinkStock={canLinkStock} />
        </div>
      </div>

      {canEdit && !released && next.target !== "action:release" && (
        <div className="glass-bar fixed inset-x-3 bottom-3 z-30 rounded-2xl border p-2.5 lg:hidden">
          <Button className="h-11 w-full" onClick={() => onNext(next.target)} disabled={pending}>
            {next.label} <ArrowRightIcon />
          </Button>
        </div>
      )}
      {released && draft.round_id && (
        <div className="glass-bar fixed inset-x-3 bottom-3 z-30 rounded-2xl border p-2.5 lg:hidden">
          <Button asChild className="h-11 w-full">
            <Link href={`/admin/post/${draft.round_id}`}>
              Open the packing round <ArrowRightIcon />
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}
