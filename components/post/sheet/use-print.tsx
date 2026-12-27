"use client";

// Printing: check that every label fits and still reads as shown, record the print job, then open the print window.
// The posting sheet and the labels page both print through here, so labels come out the same from both.

import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FitProbe, fitKey, groupsOf, PrintPortal, SheetPage, type Fit, type StudioLabel } from "@/components/post/label-sheet";
import { createPostLabelJobAction, loadPostRoundLabelsAction } from "@/lib/actions/post";
import type { ActionResult } from "@/lib/core/action-result";
import { sameLabels } from "@/lib/post/posting-sheet";
import { DEFAULT_PRINT, paginate, type PrintOptions, type SheetCell, type SheetLayout } from "@/lib/post/sheets";

/** A lost connection is an answer too: say so and let the person press again. */
export async function attempt<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch {
    return { ok: false, error: "No connection. Nothing was lost, try again in a moment." };
  }
}

export type PrintJob = {
  labels: StudioLabel[];
  /** The layout as it prints. */
  layout: SheetLayout;
  options?: PrintOptions;
  /** Why labels that came out before are printed again. */
  reason?: string | null;
};
type Ready = { pages: SheetCell[][]; fits: Map<string, Fit> };

export function usePrintLabels({
  roundId,
  approved,
  onPrinted,
  onStale,
}: {
  roundId: string;
  /** Keys of labels a coordinator allowed to print with less air. */
  approved: string[];
  onPrinted: (ids: string[]) => void;
  /** An address changed or a parcel left since the page loaded: read the labels again. */
  onStale: () => void;
}): { print: (job: PrintJob) => void; busy: boolean; misfits: number; node: ReactNode } {
  const [job, setJob] = useState<PrintJob | null>(null);
  const [ready, setReady] = useState<Ready | null>(null);
  const [misfits, setMisfits] = useState(0);
  // The same request ID for the same labels, so a retry after a lost answer makes one print job.
  const request = useRef<{ key: string; id: string } | null>(null);

  const checked = async ({ labels, layout, options = DEFAULT_PRINT, reason = null }: PrintJob, fits: Map<string, Fit>) => {
    const bad = await Promise.all(
      labels.map(async (l) => {
        const state = fits.get(l.id)?.state;
        return state === "overflow" || (state === "tight" && !approved.includes(await fitKey(l, layout)));
      }),
    );
    const count = bad.filter(Boolean).length;
    if (count) {
      setMisfits(count);
      return setJob(null);
    }
    // The job records the addresses as they are in the database now, so an older copy here must not print.
    const now = await attempt(() => loadPostRoundLabelsAction({ round_id: roundId }));
    if (!now.ok) {
      toast.error(now.error);
      return setJob(null);
    }
    if (!sameLabels(labels, now.data!.parcels)) {
      toast.error("Some of these labels just changed, so nothing was printed. Look at them again, then print.");
      onStale();
      return setJob(null);
    }
    const pages = paginate(groupsOf(labels), layout, options);
    const ids = labels.map((l) => l.id);
    const key = JSON.stringify([ids, labels.map((l) => l.label_rev), layout, options, reason]);
    if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    const requestId = request.current.id;
    const res = await attempt(() =>
      createPostLabelJobAction({
        round_id: roundId,
        scope: "selected",
        tray: null,
        ids,
        mode: options.mode,
        layout,
        first_slot: options.firstSlot,
        dividers: options.dividers,
        reverse: options.reverse,
        sheets: pages.length,
        reason,
        request_id: requestId,
      }),
    );
    if (!res.ok) {
      toast.error(res.error);
      return setJob(null);
    }
    request.current = null;
    setReady({ pages, fits: new Map(fits) });
  };

  const node = job && (
    <>
      {!ready && <FitProbe labels={job.labels} layout={job.layout} onDone={(fits) => void checked(job, fits)} />}
      {ready && (
        <PrintPortal
          orientation={job.layout.orientation}
          onDone={() => {
            setReady(null);
            setJob(null);
            onPrinted(job.labels.map((l) => l.id));
          }}
        >
          {ready.pages.map((cells, i) => (
            <SheetPage
              key={i}
              cells={cells}
              byId={new Map(job.labels.map((l) => [l.id, l]))}
              layout={job.layout}
              fits={ready.fits}
              tight={new Set(job.labels.filter((l) => ready.fits.get(l.id)?.state === "tight").map((l) => l.id))}
            />
          ))}
        </PrintPortal>
      )}
    </>
  );

  return {
    print: (next) => {
      setMisfits(0);
      setJob(next);
    },
    busy: job !== null,
    misfits,
    node,
  };
}
