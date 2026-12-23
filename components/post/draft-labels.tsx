"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PrinterIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { withCodes } from "@/components/post/label-sheet";
import { LabelStudio } from "@/components/post/label-studio";
import { ReceiverOrSender } from "@/components/post/sender-sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { loadPostLabelStudioAction } from "@/lib/actions/post";
import type { PostDraftLabel, PostLabelLayout } from "@/lib/post/queries";
import { DEFAULT_LAYOUT, DEFAULT_PRINT } from "@/lib/post/sheets";

type Loaded = { labels: PostDraftLabel[]; layouts: PostLabelLayout[]; fits: string[] };

type Props = { draftId: string; batchId: string; revision: number; canEdit: boolean };

/** The Labels tab: this draft's receiver labels, or the team's sender sheet. */
export function DraftLabels({ parcels, canEditSender, ...draft }: Props & { parcels: number; canEditSender: boolean }) {
  return (
    <ReceiverOrSender parcels={parcels} canEdit={canEditSender}>
      <ReceiverLabels {...draft} />
    </ReceiverOrSender>
  );
}

/** Before release: the draft's real labels to check and edit, and a test sheet to print. */
function ReceiverLabels({ draftId, batchId, revision, canEdit }: Props) {
  const router = useRouter();
  const [data, setData] = useState<{ revision: number; loaded: Loaded } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  // Reload whenever the draft changes (an edit here or in Review) or a layout or fit is saved.
  useEffect(() => {
    let live = true;
    void loadPostLabelStudioAction({ draft_id: draftId, batch_id: batchId }).then((res) => {
      if (!live) return;
      if (res.ok) {
        setData({ revision, loaded: res.data! });
        setError(null);
      } else setError(res.error);
    });
    return () => {
      live = false;
    };
  }, [draftId, batchId, revision, tick]);

  if (error) return <EmptyState icon={PrinterIcon} title="The labels could not load" description={error} />;
  if (!data) return <Skeleton className="h-96 w-full" />;
  if (data.loaded.labels.length === 0)
    return <EmptyState icon={PrinterIcon} title="No labels yet" description="Labels appear once a list is uploaded and its parcels resolve." />;

  return (
    <LabelStudio
      stage="draft"
      labels={withCodes(data.loaded.labels)}
      batchId={batchId}
      layouts={data.loaded.layouts}
      fits={data.loaded.fits}
      canEdit={canEdit}
      initialLayout={data.loaded.layouts[0]?.layout ?? DEFAULT_LAYOUT}
      initialOptions={DEFAULT_PRINT}
      onChanged={() => {
        setTick((t) => t + 1);
        router.refresh();
      }}
      actions={() => <p className="text-muted-foreground w-full text-xs">Real labels print from the packing round once a tray is packed.</p>}
    />
  );
}
