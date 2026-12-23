"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useTransition } from "react";
import { ArrowRightIcon, PackageIcon } from "lucide-react";
import { toast } from "sonner";
import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";
import { SlideToConfirm } from "@/components/liquid-glass/slide-to-confirm";
import { Checklist } from "@/components/rare-ui/checklist";
import { RubberSegment } from "@/components/reactbits/rubber-segment";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Switch } from "@/components/ui/switch";
import { releasePostAction, setPostGroupingAction, setPostStockLinkAction } from "@/lib/actions/post";
import { estimateSharedSpecialsSheets, trayLetter, type PostBlocker, type PostPreview } from "@/lib/post/contents";
import type { NextAction } from "@/lib/post/next-action";
import type { PostOverview } from "@/lib/post/queries";

/** Labels per A4 sheet in the default 4 × 4 layout. */
export const LABELS_PER_SHEET = 16;

const BLOCKER_LABEL: Record<PostBlocker, string> = {
  address: "Address not confirmed",
  month: "Month unclear",
  "extras-pending": "New-student extras not chosen",
  "empty-set": "No tutes to send",
  "qty-range": "Quantity outside 1 to 10",
  "qty-differs": "Different quantities on two cards",
  "prior-qty": "Fewer copies sent before",
  "choice-stale": "Choice no longer matches the class set",
};

export function blockerCounts(preview: PostPreview | null) {
  const counts: Partial<Record<PostBlocker, number>> = {};
  for (const b of preview?.blockers ?? []) counts[b.issue] = (counts[b.issue] ?? 0) + 1;
  return counts;
}

export function shortagesOf(preview: PostPreview | null, overview: PostOverview) {
  if (!overview.uses_stock) return [];
  const free = new Map(overview.stock.map((t) => [t.tute_id, t.free]));
  return (preview?.pick ?? [])
    .map((t) => ({ name: t.name, short: t.qty - (free.get(t.tute_id) ?? 0) }))
    .filter((t) => t.short > 0);
}

/** The live packing preview beside the work: trays, totals, stock and the release slider. */
export function ReleaseReview({
  overview,
  preview,
  next,
  onNext,
  canEdit,
  canLinkStock,
}: {
  overview: PostOverview;
  preview: PostPreview | null;
  next: NextAction;
  onNext: (target: string) => void;
  canEdit: boolean;
  /** Main admins only: the switch is shared by every batch. */
  canLinkStock: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const draft = overview.draft;
  // One request id per checked version, so a retried release opens the same round.
  const request = useRef<{ fingerprint: string; id: string } | null>(null);
  const free = new Map(overview.stock.map((t) => [t.tute_id, t.free]));
  const blockers = Object.entries(blockerCounts(preview)) as [PostBlocker, number][];
  const totals = preview?.totals;
  const sheets = preview ? estimateSharedSpecialsSheets(preview.groups, LABELS_PER_SHEET) : 0;
  const ready = next.target === "action:release";
  const shortages = shortagesOf(preview, overview);
  const blockerMap = blockerCounts(preview);

  const setGrouping = (grouping: string) => {
    if (!draft || !grouping || grouping === preview?.grouping) return;
    startTransition(async () => {
      const res = await setPostGroupingAction({ draft_id: draft.id, grouping: grouping as "contents" | "card" });
      if (!res.ok) return void toast.error(res.error);
      router.refresh();
    });
  };

  const linked = overview.uses_stock;
  const setLink = (on: boolean) =>
    startTransition(async () => {
      const res = await setPostStockLinkAction(on);
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      router.refresh();
    });

  const release = async () => {
    if (!draft || !preview) return false;
    if (request.current?.fingerprint !== preview.fingerprint) {
      request.current = { fingerprint: preview.fingerprint, id: crypto.randomUUID() };
    }
    const res = await releasePostAction({
      draft_id: draft.id,
      revision: preview.revision,
      fingerprint: preview.fingerprint,
      request_id: request.current.id,
    });
    if (!res.ok) {
      toast.error(res.error);
      router.refresh();
      return false;
    }
    toast.success(res.message);
    router.push(`/admin/post/${res.data!.roundId}`);
    return true;
  };

  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        <CardTitle className="text-base">Packing preview</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 px-4">
        {totals && totals.parcels > 0 ? (
          <>
            <ol className="divide-y rounded-lg border" aria-label="Trays">
              {preview!.groups.map((g) => (
                <li key={g.key} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="bg-muted flex size-7 shrink-0 items-center justify-center rounded-md font-medium tabular-nums">
                      {trayLetter(g.tray - 1)}
                    </span>
                    <span className="text-muted-foreground truncate">
                      {g.kind === "special" ? "Special" : `${g.titles} title${g.titles === 1 ? "" : "s"}`}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {g.parcels} parcel{g.parcels === 1 ? "" : "s"} · {g.books} books
                  </span>
                </li>
              ))}
            </ol>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm tabular-nums">
              <dt className="text-muted-foreground">Source rows</dt>
              <dd className="text-right">{totals.rows}</dd>
              <dt className="text-muted-foreground">Learners</dt>
              <dd className="text-right">{totals.learners}</dd>
              <dt className="text-muted-foreground">Parcels and labels</dt>
              <dd className="text-right">
                <SlidingNumber number={totals.parcels} />
              </dd>
              <dt className="text-muted-foreground">Base sets</dt>
              <dd className="text-right">{totals.base_sets}</dd>
              <dt className="text-muted-foreground">Extra books</dt>
              <dd className="text-right">{totals.extras}</dd>
              <dt className="text-muted-foreground">Books to collect</dt>
              <dd className="text-right font-medium">
                <SlidingNumber number={totals.books} />
              </dd>
              <dt className="text-muted-foreground">Label sheets (4 × 4)</dt>
              <dd className="text-right">
                <SlidingNumber number={sheets} />
              </dd>
              {totals.held > 0 && (
                <>
                  <dt className="text-muted-foreground">On hold</dt>
                  <dd className="text-right">{totals.held}</dd>
                </>
              )}
              {totals.done > 0 && (
                <>
                  <dt className="text-muted-foreground">Already sent</dt>
                  <dd className="text-right">{totals.done}</dd>
                </>
              )}
            </dl>
          </>
        ) : (
          <p className="text-muted-foreground text-sm">
            {draft ? "Trays show here once a list has rows with tutes to send." : "Start preparing to see the trays."}
          </p>
        )}

        {canEdit && draft?.state === "open" && (
          <div className="space-y-1.5">
            <p className="text-muted-foreground text-xs">Group parcels</p>
            <RubberSegment<"contents" | "card">
              label="Group parcels"
              value={preview?.grouping ?? "contents"}
              onChange={(v) => !pending && setGrouping(v)}
              options={[
                { value: "contents", label: "Same contents" },
                { value: "card", label: "Keep cards separate" },
              ]}
              className="w-full"
            />
          </div>
        )}

        {draft?.state === "open" && (canLinkStock || !linked) && (
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <p id="post-stock-link" className="text-sm">
                {canLinkStock ? "Use Tute stock" : "Tute stock is not linked"}
              </p>
              <p id="post-stock-link-hint" className="text-muted-foreground text-xs">
                {linked
                  ? "Checks for shortages and takes posted copies off the shelf count."
                  : "Speed Post won't check or change the shelf count. Count your copies by hand."}
              </p>
            </div>
            {canLinkStock && (
              <Switch
                checked={linked}
                onCheckedChange={setLink}
                disabled={pending}
                aria-labelledby="post-stock-link"
                aria-describedby="post-stock-link-hint"
                className="mt-0.5"
              />
            )}
          </div>
        )}

        {draft?.state === "open" && totals && totals.rows > 0 && (
          <Checklist
            items={[
              { label: "Addresses confirmed", done: !blockerMap.address && (overview.counts?.overlaps ?? 0) === 0 },
              { label: "New-student extras decided", done: !blockerMap["extras-pending"] },
              { label: "Sets & specials valid", done: !blockerMap["empty-set"] && !blockerMap["choice-stale"] && !blockerMap.month },
              ...(linked ? [{ label: "Stock available to reserve", done: shortages.length === 0 }] : []),
            ]}
          />
        )}

        {blockers.length > 0 && (
          <ul className="space-y-1 text-sm" aria-label="Before release">
            {blockers.map(([issue, n]) => (
              <li key={issue} className="flex justify-between gap-3">
                <span>{BLOCKER_LABEL[issue]}</span>
                <Badge variant="warning" className="tabular-nums">
                  {n}
                </Badge>
              </li>
            ))}
          </ul>
        )}

        {preview && preview.pick.length > 0 && (
          <Collapsible>
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm" className="-mx-2 w-[calc(100%+1rem)] justify-between">
                Pick list · {preview.pick.length} titles <ArrowRightIcon />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <table className="mt-1 w-full text-sm tabular-nums">
                <thead className="text-muted-foreground text-xs">
                  <tr>
                    <th className="py-1 text-left font-normal">Title</th>
                    <th className="py-1 text-right font-normal">Collect</th>
                    {linked && <th className="py-1 text-right font-normal">Free</th>}
                  </tr>
                </thead>
                <tbody>
                  {preview.pick.map((t) => {
                    const have = free.get(t.tute_id) ?? 0;
                    return (
                      <tr key={t.tute_id} className="border-t">
                        <td className="py-1 pr-2">{t.name}</td>
                        <td className="py-1 text-right">{t.qty}</td>
                        {linked && (
                          <td className={have < t.qty ? "text-destructive py-1 text-right" : "py-1 text-right"}>{have}</td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CollapsibleContent>
          </Collapsible>
        )}

        {draft?.state === "released" && draft.round_id ? (
          <Button asChild className="w-full">
            <Link href={`/admin/post/${draft.round_id}`}>
              <PackageIcon /> Open the packing round
            </Link>
          </Button>
        ) : (
          canEdit &&
          draft && (
            <div id="post-release" className="space-y-2">
              {!ready && (
                <Button className="w-full" onClick={() => onNext(next.target)}>
                  {next.label} <ArrowRightIcon />
                </Button>
              )}
              <SlideToConfirm label="Release to packing" onConfirm={release} disabled={!ready || pending} />
            </div>
          )
        )}
      </CardContent>
    </Card>
  );
}
