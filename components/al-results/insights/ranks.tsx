"use client";

import { useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { bestRanked, INSIGHT_STREAMS, rankBands, streamOf, type RankField } from "@/lib/al-results/insights";
import type { AlStudent } from "@/lib/al-results/types";
import { ChartCard, count, Empty, Legend, StackedRows, STREAM_SWATCHES, streamColor, students as studentsText, type ShowStudents } from "./parts";

const NAMES = { islandRank: "Island rank", districtRank: "District rank" } as const;

export function Ranks({
  students,
  onShow,
  onSelect,
}: {
  students: AlStudent[];
  onShow: ShowStudents;
  onSelect: (student: AlStudent) => void;
}) {
  const [field, setField] = useState<RankField>("islandRank");
  const best = bestRanked(students, field, 10);
  return (
    <>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Bands students={students} field="islandRank" onShow={onShow} />
        <Bands students={students} field="districtRank" onShow={onShow} />
      </div>
      <ChartCard title="Best ranks" description="The ten best, each ranked inside their own stream. Pick a stream above to compare like with like">
        <ToggleGroup type="single" variant="outline" size="sm" value={field} onValueChange={(v) => v && setField(v as RankField)} aria-label="Which rank">
          {(Object.keys(NAMES) as RankField[]).map((f) => (
            <ToggleGroupItem key={f} value={f} className="px-3">
              {NAMES[f]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {best.length === 0 ? (
          <Empty>No ranks for these students yet</Empty>
        ) : (
          <ol className="grid grid-cols-1 gap-x-6 lg:grid-cols-2">
            {best.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => onSelect(s)}
                  className="hover:bg-muted focus-visible:ring-ring/50 flex w-full items-center gap-3 rounded-md px-2 py-2.5 text-left transition-colors outline-none focus-visible:ring-2"
                >
                  <span className="w-14 shrink-0 text-right font-mono text-lg tabular-nums">{count(s[field]!)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{s.fullName}</span>
                    <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
                      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: streamColor(streamOf(s)) }} />
                      <span className="truncate">{[s.stream || "Stream not given", s.district].filter(Boolean).join(" · ")}</span>
                    </span>
                  </span>
                  <span className="shrink-0 text-right font-mono text-xs tabular-nums">
                    <span className="block">{s.resultSummary}</span>
                    <span className="text-muted-foreground block">{s.zScore?.toFixed(4) ?? "–"}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </ChartCard>
    </>
  );
}

function Bands({ students, field, onShow }: { students: AlStudent[]; field: RankField; onShow: ShowStudents }) {
  const rows = rankBands(students, field);
  const ranked = rows.reduce((n, r) => n + r.students.length, 0);
  const missing = students.length - ranked;
  const used = STREAM_SWATCHES.filter((s) => rows.some((r) => r.students.some((x) => streamOf(x) === s.key)));
  return (
    <ChartCard
      title={NAMES[field]}
      description="Students in each rank band. Ranks are given inside each stream, so compare inside one colour"
      note={missing > 0 && `${studentsText(missing)} left out: no rank on their result`}
    >
      {ranked === 0 ? (
        <Empty>No ranks for these students yet</Empty>
      ) : (
        <>
          <Legend items={used} />
          <StackedRows
            scale="count"
            swatches={used}
            onShow={(title, list) => onShow(`${NAMES[field]} ${title}`, list)}
            rows={rows.map((r) => ({
              key: r.key,
              label: r.label,
              parts: Object.fromEntries(INSIGHT_STREAMS.map((stream) => [stream, r.students.filter((s) => streamOf(s) === stream)])),
              figure: count(r.students.length),
            }))}
          />
        </>
      )}
    </ChartCard>
  );
}
