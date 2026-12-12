"use client";

import { useEffect, useRef, useState } from "react";
import { ScrollFade } from "@animate-ui/react/primitives/effects/scroll-fade";
import { gradeTint, markText } from "@/components/marks/parts";
import { SeriesMatrix } from "@/components/rare-ui/series-matrix";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { getProgressAction } from "@/lib/actions/student-details";
import type { ActionResult } from "@/lib/core/action-result";
import { formatDate } from "@/lib/core/format";
import { trend, type ProgressPoint } from "@/lib/marks/progress";
import { cn } from "@/lib/utils";

const NOTHING = { partial: "One paper is waiting", waiting: "Waiting for marks", absent: "Absent", off: "Not on this exam" };
const round1 = (n: number) => String(Math.round(n * 10) / 10);

function detail(p: ProgressPoint) {
  const when = p.date ? `${p.label}, ${formatDate(p.date)}` : p.label;
  return `${when}. ${p.state === "complete" ? `${markText(p.total)}, grade ${p.grade}, rank ${p.rank} of ${p.of}` : NOTHING[p.state]}${
    p.average === null ? "" : `. Average ${round1(p.average)}`
  }`;
}

/** The final marks of one student across the exams, against the average of everyone who wrote each one. */
export function StudentProgress({ studentId }: { studentId: string }) {
  const [result, setResult] = useState<ActionResult<ProgressPoint[]> | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    getProgressAction(studentId)
      .catch(() => ({ ok: false as const, error: "The marks could not be loaded. Check your connection." }))
      .then((res) => live && setResult(res));
    return () => {
      live = false;
    };
  }, [studentId, attempt]);

  return (
    <section aria-label="Marks" aria-busy={!result} className="space-y-3">
      <h3 className="text-sm font-medium">Marks</h3>
      {!result ? (
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <Spinner /> Loading the marks
        </p>
      ) : !result.ok ? (
        <div className="flex items-center justify-between gap-3 text-sm">
          <p role="alert" className="text-destructive">
            {result.error}
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setResult(null);
              setAttempt(attempt + 1);
            }}
          >
            Try again
          </Button>
        </div>
      ) : !result.data?.length ? (
        <p className="text-muted-foreground text-sm">No exam of this student is on the Marks desk yet</p>
      ) : (
        <Series points={result.data} />
      )}
    </section>
  );
}

function Series({ points }: { points: ProgressPoint[] }) {
  const [chosen, setChosen] = useState((points.findLast((p) => p.percent !== null) ?? points.at(-1)!).examId);
  const scroller = useRef<HTMLDivElement>(null);
  // The newest exams are on the right.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, []);
  const { change, best } = trend(points);
  const line = change !== null;
  const at = points.find((p) => p.examId === chosen)!;

  return (
    <div className="space-y-3">
      {best !== null && (
        <p className="text-sm">
          Best {round1(best)}
          {change !== null && (
            <span className="text-muted-foreground">
              , last exam {change === 0 ? "the same as" : `${round1(Math.abs(change))} ${change > 0 ? "above" : "below"}`} the one before
            </span>
          )}
        </p>
      )}
      <ScrollFade ref={scroller} orientation="horizontal" className="overflow-x-auto">
        <SeriesMatrix
          label="Exams"
          chosen={chosen}
          onChoose={setChosen}
          tiles={points.map((p) => ({
            key: p.examId,
            name: p.label,
            detail: detail(p),
            main: p.grade ?? undefined,
            sub: p.grade ? markText(p.total) : undefined,
            className: gradeTint(p.grade),
          }))}
        >
          {line && <Lines points={points} chosen={chosen} />}
        </SeriesMatrix>
      </ScrollFade>
      <p aria-live="polite" className="min-h-10 text-sm">
        {detail(at)}
      </p>
      {line && (
        <ul aria-hidden className="text-muted-foreground flex gap-4 text-xs">
          <li className="flex items-center gap-1.5">
            <span className="bg-primary h-0.5 w-4 rounded-full" /> This student
          </li>
          <li className="flex items-center gap-1.5">
            <span className="border-muted-foreground w-4 border-t-2 border-dotted" /> Average of everyone
          </li>
        </ul>
      )}
    </div>
  );
}

/** Stretches of exams with a value. An exam without one breaks the line, it is never drawn as 0. */
function stretches(values: (number | null)[]) {
  const out: string[][] = [[]];
  values.forEach((v, i) => (v === null ? out.push([]) : out.at(-1)!.push(`${i + 0.5},${100 - v}`)));
  return out.filter((s) => s.length > 1).map((s) => s.join(" "));
}

function Lines({ points, chosen }: { points: ProgressPoint[]; chosen: string }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-2 h-28">
      {[0, 50, 100].map((n) => (
        <span key={n} className="border-border/60 absolute inset-x-0 border-t" style={{ bottom: `${n}%` }} />
      ))}
      <svg viewBox={`0 0 ${points.length} 100`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible fill-none">
        {stretches(points.map((p) => p.average)).map((s) => (
          <polyline key={s} points={s} className="stroke-muted-foreground" strokeWidth={2} strokeDasharray="2 4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        ))}
        {stretches(points.map((p) => p.percent)).map((s) => (
          <polyline key={s} points={s} className="stroke-primary" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      {points.map(
        (p, i) =>
          p.percent !== null && (
            <span
              key={p.examId}
              className={cn("bg-primary ring-background absolute -translate-x-1/2 translate-y-1/2 rounded-full ring-2", p.examId === chosen ? "size-3" : "size-2")}
              style={{ left: `${((i + 0.5) / points.length) * 100}%`, bottom: `${p.percent}%` }}
            />
          ),
      )}
    </div>
  );
}
