"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { byStream, gradesOf, INSIGHT_GRADES, shareBelow, SMALL_GROUP, type InsightGrade, type InsightStream } from "@/lib/al-results/insights";
import type { AlStudent } from "@/lib/al-results/types";
import { ZSpread } from "./overview";
import { ChartCard, count, GRADE_SWATCHES, RANGE_HINT, RangeRows, streamColor, students as studentsText, type ShowStudents } from "./parts";

export function ZView({ students, onShow }: { students: AlStudent[]; onShow: ShowStudents }) {
  const ict = gradesOf(students, "ictGrade").byGrade;
  return (
    <>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <ZSpread students={students} onShow={onShow} />
        </div>
        <ZFinder students={students} onShow={onShow} />
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ChartCard title="Z-score in each stream" description={RANGE_HINT}>
          <RangeRows groups={byStream(students)} color={(key) => streamColor(key as InsightStream)} onShow={onShow} />
        </ChartCard>
        <ChartCard title="Z-score for each ICT grade" description="How the whole result moves with the ICT grade">
          <RangeRows
            groups={INSIGHT_GRADES.filter((g) => g !== "AB" && ict[g].length > 0).map((g) => ({ key: g, label: `ICT ${g}`, students: ict[g] }))}
            color={(key) => GRADE_SWATCHES.find((g) => g.key === (key as InsightGrade))!.color}
            onShow={onShow}
          />
        </ChartCard>
      </div>
    </>
  );
}

function ZFinder({ students, onShow }: { students: AlStudent[]; onShow: ShowStudents }) {
  const [text, setText] = useState("1.00");
  const z = text.trim() === "" ? NaN : Number(text);
  const found = Number.isFinite(z) ? shareBelow(students, z) : null;
  const above = found ? found.n - found.below : 0;
  return (
    <ChartCard title="Find a Z-score" description="See where a score stands among these students">
      <div className="space-y-2">
        <Label htmlFor="insight-z">Z-score</Label>
        <Input id="insight-z" inputMode="text" value={text} onChange={(e) => setText(e.target.value)} className="max-w-32 font-mono" />
      </div>
      <div aria-live="polite" className="space-y-3">
        {!Number.isFinite(z) ? (
          <p className="text-muted-foreground text-sm">Type a number such as 1.25 or -0.4</p>
        ) : !found ? (
          <p className="text-muted-foreground text-sm">No Z-scores for these students yet</p>
        ) : (
          <>
            <p className="text-sm">
              <span className="text-primary block text-4xl font-medium tabular-nums">{found.n >= SMALL_GROUP ? `${found.pct}%` : `${count(found.below)} of ${count(found.n)}`}</span>
              of these students scored lower
            </p>
            <div aria-hidden className="bg-muted h-2 overflow-hidden rounded-full">
              <div className="bg-primary h-full rounded-full transition-[width]" style={{ width: `${found.pct}%` }} />
            </div>
            <button
              type="button"
              disabled={above === 0}
              onClick={() => onShow(`Z-score ${z} or higher`, students.filter((s) => s.zScore !== null && s.zScore >= z))}
              className="text-muted-foreground enabled:hover:text-foreground focus-visible:ring-ring/50 rounded-sm text-left text-sm outline-none enabled:underline enabled:underline-offset-4 focus-visible:ring-2"
            >
              {studentsText(above)} of {count(found.n)} at {text.trim()} or higher
            </button>
          </>
        )}
      </div>
    </ChartCard>
  );
}
