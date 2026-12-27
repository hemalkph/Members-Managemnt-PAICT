"use client";

// Printing from the sheet: check that every label fits, record the print job, then open the print window.
// It uses the Label Studio's own fit check and pages, so labels come out the same from both places.

import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FitProbe, fitKey, groupsOf, PrintPortal, SheetPage, type Fit, type StudioLabel } from "@/components/post/label-sheet";
import { createPostLabelJobAction } from "@/lib/actions/post";
import type { ActionResult } from "@/lib/core/action-result";
import { DEFAULT_PRINT, paginate, type SheetCell, type SheetLayout } from "@/lib/post/sheets";

/** A lost connection is an answer too: say so and let the person press again. */
export async function attempt<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch {
    return { ok: false, error: "No connection. Nothing was lost, try again in a moment." };
  }
}

type Job = { labels: StudioLabel[]; reason: string | null };
type Ready = { pages: SheetCell[][]; fits: Map<string, Fit> };

export function usePrintLabels({
  roundId,
  layout,
  approved,
  onPrinted,
}: {
  roundId: string;
  /** The layout as it prints. */
  layout: SheetLayout;
  /** Keys of labels a coordinator allowed to print with less air. */
  approved: string[];
  onPrinted: (ids: string[]) => void;
}): { print: (labels: StudioLabel[], reason?: string) => void; busy: boolean; misfits: number; node: ReactNode } {
  const [job, setJob] = useState<Job | null>(null);
  const [ready, setReady] = useState<Ready | null>(null);
  const [misfits, setMisfits] = useState(0);
  // The same request ID for the same labels, so a retry after a lost answer makes one print job.
  const request = useRef<{ key: string; id: string } | null>(null);

  const checked = async ({ labels, reason }: Job, fits: Map<string, Fit>) => {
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
    const pages = paginate(groupsOf(labels), layout, DEFAULT_PRINT);
    const ids = labels.map((l) => l.id);
    const key = JSON.stringify([ids, labels.map((l) => l.label_rev), layout, reason]);
    if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    const requestId = request.current.id;
    const res = await attempt(() =>
      createPostLabelJobAction({
        round_id: roundId,
        scope: "selected",
        tray: null,
        ids,
        mode: DEFAULT_PRINT.mode,
        layout,
        first_slot: DEFAULT_PRINT.firstSlot,
        dividers: DEFAULT_PRINT.dividers,
        reverse: DEFAULT_PRINT.reverse,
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
      {!ready && <FitProbe labels={job.labels} layout={layout} onDone={(fits) => void checked(job, fits)} />}
      {ready && (
        <PrintPortal
          orientation={layout.orientation}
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
              layout={layout}
              fits={ready.fits}
              tight={new Set(job.labels.filter((l) => ready.fits.get(l.id)?.state === "tight").map((l) => l.id))}
            />
          ))}
        </PrintPortal>
      )}
    </>
  );

  return {
    print: (labels, reason) => {
      setMisfits(0);
      setJob({ labels, reason: reason ?? null });
    },
    busy: job !== null,
    misfits,
    node,
  };
}
