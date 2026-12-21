"use client";

import { Loader2Icon, PlayIcon } from "lucide-react";
import CountUp from "@/components/reactbits/count-up";
import { helperStatus } from "@/components/al-results/doenets-helper-dialog";
import type { DoenetsHelper } from "@/components/al-results/use-doenets-helper";
import { Glass } from "@/components/fx/glass";
import { ProgressRing } from "@/components/fx/ring";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const HELPER_DOT = { success: "bg-success", warning: "bg-warning", outline: "bg-slate-400" } as const;

/** The member's own queue on the desk: how far the batch is, what is left for them, and the one next step. */
export function MyQueueCard({
  left,
  collectedPct,
  progressLabel = "of the batch collected",
  helper,
  canEdit,
  busy,
  showingMine,
  onClaimNext,
  onOpenHelper,
  onShowMine,
  className,
}: {
  left: number;
  collectedPct: number;
  /** What the ring counts, after the percent. */
  progressLabel?: string;
  helper: DoenetsHelper;
  canEdit: boolean;
  busy: boolean;
  showingMine: boolean;
  onClaimNext: () => void;
  onOpenHelper: () => void;
  onShowMine: () => void;
  className?: string;
}) {
  const status = helperStatus(helper);

  return (
    <Glass className={cn("flex flex-col gap-5 p-5 sm:p-6", className)}>
      <div className="flex items-center gap-4">
        <ProgressRing
          value={collectedPct / 100}
          size={76}
          stroke={7}
          className="text-primary"
          trackClassName="stroke-current opacity-15"
        >
          <span className="text-base font-medium tabular-nums text-slate-900 dark:text-white">{collectedPct}%</span>
        </ProgressRing>
        <div className="min-w-0 space-y-1">
          <p className="text-sm text-slate-600 dark:text-white/70">My queue</p>
          <button
            type="button"
            onClick={onShowMine}
            aria-pressed={showingMine}
            className="focus-visible:ring-primary/40 rounded-md text-left text-xl font-medium outline-none hover:underline focus-visible:ring-2"
          >
            {left > 0 ? (
              <>
                <CountUp to={left} /> {left === 1 ? "student" : "students"} left for you
              </>
            ) : (
              "Your queue is clear"
            )}
          </button>
          <p className="text-xs text-slate-500 dark:text-white/60">{collectedPct}% {progressLabel}</p>
        </div>
      </div>

      {canEdit && (
        <div className="mt-auto space-y-3">
          <Button
            type="button"
            size="lg"
            className="h-11 w-full rounded-xl text-base"
            disabled={busy}
            onClick={onClaimNext}
          >
            {busy ? <Loader2Icon className="animate-spin" /> : <PlayIcon />}
            Claim next student
          </Button>
          <button
            type="button"
            onClick={onOpenHelper}
            className="focus-visible:ring-primary/40 flex w-full items-center justify-center gap-2 rounded-md text-sm text-slate-600 outline-none hover:text-slate-900 focus-visible:ring-2 dark:text-white/70 dark:hover:text-white"
          >
            <span aria-hidden className={cn("size-2 rounded-full", HELPER_DOT[status.variant])} />
            doenets helper · {status.label}
          </button>
        </div>
      )}
    </Glass>
  );
}
