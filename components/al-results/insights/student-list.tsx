"use client";

import { useState } from "react";
import { GradeTile } from "@/components/al-results/grade-tile";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { byZ } from "@/lib/al-results/export";
import type { AlStudent } from "@/lib/al-results/types";
import { count, students as studentsText } from "./parts";

const PAGE = 50;

/** The students behind a bar, best Z-score first. A row opens the student over this list, so closing them comes back here. */
export function StudentList({
  title,
  students,
  open,
  onClose,
  onSelect,
}: {
  title: string;
  students: AlStudent[];
  open: boolean;
  onClose: () => void;
  onSelect: (student: AlStudent) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b px-5 py-4 pr-12">
          <SheetTitle className="text-lg leading-snug font-medium">{title}</SheetTitle>
          <SheetDescription>{studentsText(students.length)}, highest Z-score first</SheetDescription>
        </SheetHeader>
        <Rows key={title} students={students} onSelect={onSelect} />
      </SheetContent>
    </Sheet>
  );
}

function Rows({ students, onSelect }: { students: AlStudent[]; onSelect: (student: AlStudent) => void }) {
  const [shown, setShown] = useState(PAGE);
  const sorted = [...students].sort(byZ);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <ul className="divide-y">
        {sorted.slice(0, shown).map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onSelect(s)}
              className="hover:bg-muted focus-visible:ring-ring/50 flex w-full items-center gap-3 px-5 py-3 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset"
            >
              <GradeTile grade={s.ictGrade} label={s.ictGrade ? `ICT ${s.ictGrade}` : "No ICT grade"} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{s.fullName}</span>
                <span className="text-muted-foreground block truncate text-xs">
                  {[s.stream, s.district, s.resultSummary].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="shrink-0 text-right font-mono text-xs tabular-nums">
                <span className="block">{s.zScore === null ? "–" : s.zScore.toFixed(4)}</span>
                {s.islandRank !== null && <span className="text-muted-foreground block">IR {count(s.islandRank)}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {sorted.length > shown && (
        <div className="p-4">
          <Button type="button" variant="outline" className="w-full" onClick={() => setShown(shown + PAGE)}>
            Show {Math.min(PAGE, sorted.length - shown)} more
          </Button>
        </div>
      )}
    </div>
  );
}
