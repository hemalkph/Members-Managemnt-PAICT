"use client";

import { useEffect, useState } from "react";
import { RecommendationCard } from "@/components/beautiful-ui/recommendation-card";
import { IndexBoxes } from "@/components/marks/index-boxes";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { findMatchesAction } from "@/lib/actions/student-details";
import type { ActionResult } from "@/lib/core/action-result";
import type { StudentMatch } from "@/lib/marks/details-queries";

/** Students with a close name, so one person is not kept twice. Nothing is joined without a click. */
export function ToCheckMatches({ studentId, onMerge }: { studentId: string; onMerge: (match: StudentMatch) => void }) {
  const [result, setResult] = useState<ActionResult<StudentMatch[]> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    findMatchesAction(studentId)
      .catch(() => ({ ok: false as const, error: "The list could not be searched. Check your connection." }))
      .then((res) => live && setResult(res));
    return () => {
      live = false;
    };
  }, [studentId, attempt]);

  return (
    <section aria-label="Close names" aria-busy={!result} className="space-y-3">
      <h3 className="text-sm font-medium">Close names</h3>
      {!result ? (
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <Spinner /> Comparing names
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
        <p className="text-muted-foreground text-sm">No other student has a name close to this one</p>
      ) : (
        result.data.map((m) => (
          <RecommendationCard
            key={m.id}
            title={m.name}
            body={
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <IndexBoxes no={m.no} />
                {[`${m.year} A/L`, m.district].filter(Boolean).join(", ")}
              </span>
            }
            score={m.score}
            scoreLabel={`${Math.round(m.score * 100)}% match`}
            action={
              <Button size="sm" variant="outline" onClick={() => onMerge(m)}>
                Same student
              </Button>
            }
          />
        ))
      )}
    </section>
  );
}
