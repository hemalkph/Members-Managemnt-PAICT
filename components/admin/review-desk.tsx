import { Glass } from "@/components/fx/glass";
import { formatLKR } from "@/lib/core/format";
import { waitingText } from "@/lib/review/waiting";

/** The glass card on the overview's desk band: what is waiting for a reviewer and for how long. */
export function ReviewDesk({
  waiting,
  oldestHours,
  overLimit,
  limitHours,
  value,
  canEdit,
}: {
  waiting: number;
  oldestHours: number | null;
  overLimit: number;
  limitHours: number;
  value: number;
  canEdit: boolean;
}) {
  return (
    <Glass className="p-5">
      <p className="text-sm opacity-70">Waiting for review</p>
      {waiting === 0 ? (
        <p className="mt-2 text-2xl font-medium">All reviewed</p>
      ) : (
        <>
          <p className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-4xl font-medium tabular-nums">{waiting.toLocaleString()}</span>
            <span className="text-sm opacity-70">{waiting === 1 ? "submission" : "submissions"}</span>
          </p>
          <p className="mt-3 text-sm">
            {oldestHours !== null && <>Oldest waiting {waitingText(oldestHours)}</>}
            {overLimit > 0 && (
              <span className="text-amber-700 dark:text-amber-300">
                {oldestHours !== null && " · "}
                {overLimit} over {limitHours} h
              </span>
            )}
          </p>
          {value > 0 && <p className="mt-1 font-mono text-sm tabular-nums opacity-70">{formatLKR(value)} of work</p>}
        </>
      )}
      {!canEdit && <p className="mt-3 text-xs opacity-60">You can look but not review</p>}
    </Glass>
  );
}
