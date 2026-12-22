"use client";

import { useState } from "react";
import { RankedBars } from "@/components/charts/ranked-bars";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { byDistrict, passedAll, passLevel, SMALL_GROUP, zSummary, type InsightGroup } from "@/lib/al-results/insights";
import type { AlStudent } from "@/lib/al-results/types";
import { ChartCard, count, Empty, RANGE_HINT, RangeRows, students as studentsText, type ShowStudents } from "./parts";
import { DISTRICT_SHAPES, MAP_HEIGHT, MAP_WIDTH } from "./sri-lanka-districts";

type Measure = "results" | "pass" | "z" | "top100";
const MEASURES: { key: Measure; label: string; hint: string }[] = [
  { key: "pass", label: "Passed all three", hint: "Share of the students who sat the exam and passed all three" },
  { key: "z", label: "Middle Z-score", hint: RANGE_HINT },
  { key: "top100", label: "District top 100", hint: "Students ranked 1 to 100 in their district and stream" },
  { key: "results", label: "Results", hint: "Students with a result" },
];

type Row = InsightGroup & { value: number | null; text: string; sub: string };

function measured(g: InsightGroup, measure: Measure): Row {
  if (measure === "results") return { ...g, value: g.students.length, text: count(g.students.length), sub: "" };
  if (measure === "top100") {
    const top = g.students.filter((s) => s.districtRank !== null && s.districtRank <= 100);
    return { ...g, students: top, value: top.length, text: count(top.length), sub: `Of ${studentsText(g.students.length)}` };
  }
  if (measure === "z") {
    const z = zSummary(g.students);
    const enough = z !== null && z.n >= SMALL_GROUP;
    return { ...g, value: enough ? z.mid : null, text: enough ? z.mid.toFixed(2) : `only ${studentsText(z?.n ?? 0)}`, sub: "" };
  }
  const pass = passedAll(g.students);
  const enough = pass.n >= SMALL_GROUP;
  return {
    ...g,
    students: g.students.filter((s) => passLevel(s) === "3"),
    value: enough ? pass.pct : null,
    text: enough ? `${pass.pct}%` : `only ${studentsText(pass.n)}`,
    sub: `${count(pass.passed)} of ${count(pass.n)}`,
  };
}

const SHADES = [36, 52, 68, 84, 100];
const shade = (i: number) => `color-mix(in oklch, var(--chart-1) ${SHADES[i]}%, var(--card))`;

export function Districts({ students, onShow }: { students: AlStudent[]; onShow: ShowStudents }) {
  const [measure, setMeasure] = useState<Measure>("pass");
  const [over, setOver] = useState<string | null>(null);
  const groups = byDistrict(students);
  const rows = groups.map((g) => measured(g, measure));
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const values = rows.flatMap((r) => (r.value === null || !(r.key in DISTRICT_SHAPES) ? [] : [r.value]));
  const low = Math.min(...values);
  const high = Math.max(...values);
  const shadeOf = (v: number) => (high === low ? SHADES.length - 1 : Math.min(SHADES.length - 1, Math.floor(((v - low) / (high - low)) * SHADES.length)));
  const say = (v: number) => (measure === "z" ? v.toFixed(2) : measure === "pass" ? `${Math.round(v)}%` : count(Math.round(v)));
  const { label, hint } = MEASURES.find((m) => m.key === measure)!;
  const pointed = over ? { name: DISTRICT_SHAPES[over].name, row: byKey.get(over) } : null;
  const open = (row: Row) => onShow(measure === "results" || measure === "z" ? row.label : `${row.label}, ${label.toLowerCase()}`, row.students);
  const small = rows.filter((r) => r.value === null);

  if (groups.length === 0) return <Empty>No results for these students yet</Empty>;
  return (
    <>
      <div className="max-w-full overflow-x-auto pb-1">
        <ToggleGroup type="single" variant="outline" size="sm" value={measure} onValueChange={(v) => v && setMeasure(v as Measure)} aria-label="What the map shows">
          {MEASURES.map((m) => (
            <ToggleGroupItem key={m.key} value={m.key} className="px-3">
              {m.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-5">
        <ChartCard className="xl:col-span-2" title={`${label} on the map`} description="A stronger blue is higher. Open a district to see its students">
          <p className="h-5 text-sm" aria-hidden>
            {pointed ? (
              <>
                {pointed.name}
                <span className="text-muted-foreground"> · {pointed.row ? pointed.row.text : "no results"}</span>
              </>
            ) : (
              <span className="text-muted-foreground">Point at or tap a district</span>
            )}
          </p>
          {/* The list beside it holds the same numbers as buttons, so the map stays out of the keyboard's way. */}
          <svg
            viewBox={`-2 -2 ${MAP_WIDTH + 4} ${MAP_HEIGHT + 4}`}
            role="img"
            aria-label={`Map of Sri Lanka: ${label.toLowerCase()} in each district. The list has the same numbers.`}
            className="mx-auto block h-auto w-full max-w-[17rem]"
            onMouseLeave={() => setOver(null)}
          >
            {Object.entries(DISTRICT_SHAPES).map(([key, d]) => {
              const row = byKey.get(key);
              const value = row?.value ?? null;
              return (
                <path
                  key={key}
                  d={d.path}
                  fill={value === null ? "var(--muted)" : shade(shadeOf(value))}
                  strokeDasharray={value === null ? "2 2" : undefined}
                  stroke={over === key ? "var(--foreground)" : "var(--muted-foreground)"}
                  strokeOpacity={over === key ? 1 : 0.45}
                  strokeWidth={over === key ? 1.5 : 0.75}
                  strokeLinejoin="round"
                  className={row && row.students.length > 0 ? "cursor-pointer" : undefined}
                  onMouseEnter={() => setOver(key)}
                  onClick={() => {
                    setOver(key);
                    if (row && row.students.length > 0) open(row);
                  }}
                />
              );
            })}
          </svg>
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-2 text-xs tabular-nums">
            {values.length > 0 && (
              <span className="flex items-center gap-2">
                {say(low)}
                <span aria-hidden className="flex gap-0.5">
                  {SHADES.map((_, i) => (
                    <span key={i} className="h-2.5 w-5 rounded-[2px]" style={{ background: shade(i) }} />
                  ))}
                </span>
                {say(high)}
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <span aria-hidden className="bg-muted border-muted-foreground/60 h-2.5 w-5 rounded-[2px] border border-dashed" />
              {measure === "results" || measure === "top100" ? "No results" : `Under ${SMALL_GROUP} students`}
            </span>
          </div>
          <p className="text-muted-foreground text-xs">
            Map{" "}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="hover:text-foreground underline underline-offset-2">
              © OpenStreetMap contributors
            </a>
          </p>
        </ChartCard>

        <ChartCard
          className="xl:col-span-3"
          title={`${label} by district`}
          description={hint}
          note={
            measure !== "z" &&
            small.length > 0 &&
            `Under ${SMALL_GROUP} students, so not ranked: ${small.map((r) => `${r.label} (${r.sub})`).join(", ")}`
          }
        >
          {measure === "z" ? (
            <RangeRows
              groups={[...rows].sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity))}
              color={() => "var(--chart-1)"}
              onShow={onShow}
            />
          ) : (
            <RankedBars
              key={measure}
              limit={10}
              empty={`No district has ${SMALL_GROUP} students yet`}
              head={["District", label]}
              rows={rows
                .filter((r) => r.value !== null && (measure !== "top100" || r.value > 0))
                .map((r) => ({ key: r.key, label: r.label, value: r.value!, figure: r.text, sub: r.sub || undefined }))}
              onSelect={(key) => open(byKey.get(key)!)}
            />
          )}
        </ChartCard>
      </div>
    </>
  );
}
