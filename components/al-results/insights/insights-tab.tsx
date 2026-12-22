"use client";

import { useMemo, useState } from "react";
import { SlidingTabs } from "@/components/fx/sliding-tabs";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { byDistrict, byShy, byStream, insightStudents, type InsightFilters } from "@/lib/al-results/insights";
import type { AlStudent } from "@/lib/al-results/types";
import { Districts } from "./districts";
import { Grades } from "./grades";
import { Groups } from "./groups";
import { Overview } from "./overview";
import { count, Empty, students as studentsText, STREAM_SWATCHES } from "./parts";
import { Ranks } from "./ranks";
import { StudentList } from "./student-list";
import { ZView } from "./z-view";

const VIEWS = [
  { key: "overview", label: "Overview" },
  { key: "z", label: "Z-score" },
  { key: "ranks", label: "Ranks" },
  { key: "grades", label: "Grades" },
  { key: "districts", label: "Districts" },
  { key: "groups", label: "Groups" },
] as const;
type View = (typeof VIEWS)[number]["key"];

const EVERYONE: InsightFilters = { stream: "", shy: "", district: "" };
const ALL = "__all__";

/** The Insights tab: how students did by Z-score, rank, grade, district and group. Reads the deferred students, like Analytics. */
export function InsightsTab({ students, onSelectStudent }: { students: AlStudent[]; onSelectStudent: (student: AlStudent) => void }) {
  const [view, setView] = useState<View>("overview");
  const [filters, setFilters] = useState(EVERYONE);
  // Ids, not students, so the open list follows live saves.
  const [list, setList] = useState<{ title: string; ids: Set<string>; open: boolean }>({ title: "", ids: new Set(), open: false });

  const everyone = useMemo(() => insightStudents(students, EVERYONE), [students]);
  const shown = useMemo(() => insightStudents(everyone, filters), [everyone, filters]);
  const listed = useMemo(() => everyone.filter((s) => list.ids.has(s.id)), [everyone, list.ids]);
  const choices = useMemo(
    () => ({
      stream: byStream(everyone).map((g) => ({ ...g, label: STREAM_SWATCHES.find((s) => s.key === g.key)!.label })),
      shy: byShy(everyone),
      district: byDistrict(everyone)
        .filter((g) => g.key)
        .sort((a, b) => a.label.localeCompare(b.label)),
    }),
    [everyone],
  );

  if (everyone.length === 0) return <Empty>Insights appear here once results are saved</Empty>;

  const onShow = (title: string, group: AlStudent[]) => setList({ title, ids: new Set(group.map((s) => s.id)), open: true });
  const filtered = Object.values(filters).some(Boolean);
  const pick = (key: keyof InsightFilters, label: string, all: string) => (
    <Select value={filters[key] || ALL} onValueChange={(v) => setFilters({ ...filters, [key]: v === ALL ? "" : v })}>
      <SelectTrigger aria-label={label} className="w-full sm:w-48">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{all}</SelectItem>
        {choices[key].map((g) => (
          <SelectItem key={g.key} value={g.key}>
            {g.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
        {pick("stream", "Stream", "All streams")}
        {pick("shy", "Shy", "Every shy")}
        {pick("district", "District", "All districts")}
        <p className="text-muted-foreground text-sm tabular-nums" aria-live="polite">
          {filtered ? `${count(shown.length)} of ${count(everyone.length)} students with a result` : `All ${studentsText(everyone.length)} with a result`}
        </p>
        {filtered && (
          <Button type="button" variant="ghost" size="sm" className="w-fit" onClick={() => setFilters(EVERYONE)}>
            Clear filters
          </Button>
        )}
      </div>
      <div className="max-w-full overflow-x-auto">
        <SlidingTabs aria-label="Insights views" value={view} tabs={VIEWS.map((v) => ({ ...v, onSelect: () => setView(v.key) }))} />
      </div>

      {shown.length === 0 ? (
        <Empty>No results match these filters</Empty>
      ) : (
        <>
          {view === "overview" && <Overview students={shown} onShow={onShow} />}
          {view === "z" && <ZView students={shown} onShow={onShow} />}
          {view === "ranks" && <Ranks students={shown} onShow={onShow} onSelect={onSelectStudent} />}
          {view === "grades" && <Grades students={shown} onShow={onShow} />}
          {view === "districts" && <Districts students={shown} onShow={onShow} />}
          {view === "groups" && <Groups students={shown} onShow={onShow} />}
        </>
      )}

      <StudentList
        title={list.title}
        students={listed}
        open={list.open}
        onClose={() => setList({ ...list, open: false })}
        onSelect={onSelectStudent}
      />
    </div>
  );
}
