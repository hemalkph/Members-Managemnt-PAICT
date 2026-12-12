"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { nameIn, plural, type People } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import { Button } from "@/components/ui/button";
import { getChecksAction } from "@/lib/actions/marks";
import { checkStats, type Check } from "@/lib/marks/check";
import type { Centre } from "@/lib/marks/details-queries";

const CheckDialog = dynamic(() => import("@/components/marks/check-dialog").then((m) => m.CheckDialog));

/** Operators read a few papers of every marker again. Shown to Operators only, and it never touches pay. */
export function SecondCheck({ desk, people, centres }: { desk: Desk; people: People; centres: Centre[] }) {
  const { examId } = desk;
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    let live = true;
    getChecksAction(examId)
      .catch(() => ({ ok: false as const, error: "The checks could not be loaded. Check your connection." }))
      .then((res) => {
        if (!live) return;
        if (res.ok) setChecks(res.data ?? []);
        else setError(res.error);
      });
    return () => {
      live = false;
    };
  }, [examId, attempt]);

  const stats = checkStats(desk.rows, checks ?? []);
  return (
    <section aria-label="Second check" className="bg-card flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border p-4">
      <div className="grid min-w-0 flex-1 basis-56 gap-1 text-sm">
        <h2 className="font-medium">Second check</h2>
        {error ? (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        ) : (
          <p className="text-muted-foreground">
            {!checks
              ? "Loading"
              : stats.checked
                ? [
                    `${stats.checked} of ${plural(stats.papers, "paper")} checked`,
                    `${stats.corrected} corrected`,
                    stats.kept && `${stats.kept} different and not changed`,
                  ]
                    .filter(Boolean)
                    .join(", ")
                : "Read a few papers of every marker again, to find wrong marks"}
          </p>
        )}
      </div>
      {stats.byMarker.length > 0 && (
        <ul aria-label="Checks by marker" className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {stats.byMarker.map((m) => (
            <li key={m.userId} className="grid">
              {nameIn(people, m.userId)}
              <span className="text-muted-foreground text-xs">
                {m.checked} checked, {m.corrected} corrected
              </span>
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <Button
          type="button"
          variant="outline"
          className="h-11 md:h-9"
          onClick={() => {
            setError(null);
            setAttempt(attempt + 1);
          }}
        >
          Try again
        </Button>
      ) : (
        desk.open && (
          <Button type="button" variant="outline" className="h-11 md:h-9" disabled={!checks} onClick={() => setChecking(true)}>
            Check some papers
          </Button>
        )
      )}
      {checking && checks && (
        <CheckDialog
          desk={desk}
          centres={centres}
          checks={checks}
          onCheck={(check) => setChecks((old) => [...(old ?? []).filter((c) => c.sheetId !== check.sheetId || c.partId !== check.partId), check])}
          onClose={() => setChecking(false)}
        />
      )}
    </section>
  );
}
