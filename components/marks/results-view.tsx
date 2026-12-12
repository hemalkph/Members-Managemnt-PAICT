"use client";

import { useDeferredValue, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AutoHeight } from "@animate-ui/react/primitives/effects/auto-height";
import { ScrollFade } from "@animate-ui/react/primitives/effects/scroll-fade";
import { ChartColumnIcon, ChevronDownIcon, SearchIcon, XIcon } from "lucide-react";
import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";
import { InsightCards } from "@/components/beautiful-ui/insight-cards";
import { RecordsTable, type RecordColumn } from "@/components/beautiful-ui/records-table";
import { EmptyState } from "@/components/empty-state";
import { SlidingTabs } from "@/components/fx/sliding-tabs";
import { IndexBoxes } from "@/components/marks/index-boxes";
import { PaperCompare } from "@/components/marks/paper-compare";
import { EntryText, FinalMark, gradeFill, markText, plural, shortPart, WROTE, type People } from "@/components/marks/parts";
import { SecondCheck } from "@/components/marks/second-check";
import { ScoreSpreadChart } from "@/components/marks/score-spread-chart";
import type { Desk } from "@/components/marks/use-desk";
import { PillSwitcher } from "@/components/rare-ui/pill-switcher";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import type { Centre } from "@/lib/marks/details-queries";
import {
  byHall,
  finals,
  findings,
  mcqVsEssay,
  ofWrote,
  searchFinals,
  sortFinals,
  spread,
  WHO_WROTE,
  type Final,
  type FinalSort,
  type WhoWrote,
} from "@/lib/marks/results";
import { summarise } from "@/lib/marks/score";
import { entryOf } from "@/lib/marks/types";
import { cn } from "@/lib/utils";

/** With fewer final marks than this a chart says nothing the list does not. */
const CHART_FROM = 5;
const PAGE = 100;

export type ResultsState = {
  who: WhoWrote;
  sort: FinalSort;
  q: string;
  /** The students behind a bar, a grade, a hall or a finding. */
  picked: { label: string; ids: string[] } | null;
  /** Past the first hundred rows. */
  all: boolean;
  /** The student whose slip was opened. */
  lastId: string | null;
};
const one = (n: number) => n.toFixed(1);

export function ResultsView({
  desk,
  people,
  centres,
  state,
  onState,
  onOpen,
}: {
  desk: Desk;
  people: People;
  centres: Centre[];
  state: ResultsState;
  onState: (state: ResultsState) => void;
  onOpen: (studentId: string) => void;
}) {
  const { config, rows } = desk;
  const { who, sort, picked, all, lastId } = state;
  const q = useDeferredValue(state.q);
  const ledger = useRef<HTMLElement>(null);
  const [comparing, setComparing] = useState(false);

  const everyone = useMemo(() => finals(rows, config), [rows, config]);
  const shown = useMemo(() => ofWrote(everyone, who), [everyone, who]);
  const sums = useMemo(
    () => summarise(who === "all" ? rows : shown.map((r) => r.row), config),
    [rows, shown, who, config],
  );
  const steps = useMemo(() => spread(shown, config), [shown, config]);
  const halls = useMemo(
    () => byHall(who === "all" ? rows : shown.map((r) => r.row), config, centres, shown),
    [rows, shown, who, config, centres],
  );
  const facts = useMemo(() => findings(shown, config, centres), [shown, config, centres]);
  const pairs = useMemo(() => mcqVsEssay(shown, config), [shown, config]);
  const list = useMemo(() => {
    const ids = picked && new Set(picked.ids);
    return sortFinals(searchFinals(ids ? shown.filter((r) => ids.has(r.row.student.id)) : shown, q), sort, config);
  }, [shown, picked, q, sort, config]);

  // Back from the slip: the list is where it was left.
  useLayoutEffect(() => {
    if (lastId) ledger.current?.querySelector(`[data-row="${lastId}"]`)?.scrollIntoView({ block: "center" });
  }, [lastId]);

  const pick = (label: string, ids: string[]) => {
    onState({ ...state, q: "", picked: { label, ids }, lastId: null });
    ledger.current?.scrollIntoView({ block: "start" });
  };

  if (!everyone.length) {
    return (
      <EmptyState
        icon={ChartColumnIcon}
        title="No final marks yet"
        description={
          rows.length
            ? "A student shows here when none of their papers is waiting"
            : `No students are on ${config.label} yet`
        }
      />
    );
  }

  const max = config.parts.reduce((sum, p) => sum + p.max, 0);
  const average = sums.average === null ? null : (sums.average * 100) / max;
  const open = sums.waiting + sums.partial;
  const figures = [
    {
      label: who === "all" ? "Marked" : WHO_WROTE[who],
      value: <SlidingNumber number={shown.length} />,
      note:
        who === "all"
          ? [`${open} waiting`, sums.absent && `${sums.absent} absent`].filter(Boolean).join(", ")
          : `of ${everyone.length} marked`,
    },
    {
      label: "Pass rate",
      value: sums.passRate === null ? "" : `${one(sums.passRate)}%`,
      note: `${sums.pass} of ${sums.complete} passed`,
    },
    {
      label: "Average",
      value: sums.average === null ? "" : one(sums.average),
      note: sums.median === null ? "" : `Median ${one(sums.median)}`,
    },
    { label: "Highest", value: markText(sums.highest), note: `Lowest ${markText(sums.lowest)}` },
  ];

  const by = (key: string, first = false) => ({
    sorted: sort.key !== key ? undefined : sort.desc ? ("descending" as const) : ("ascending" as const),
    onSort: () => onState({ ...state, sort: { key, desc: sort.key === key ? !sort.desc : first } }),
  });
  const hallName = new Map(centres.map((c) => [c.id, c.name]));
  const columns: RecordColumn<Final>[] = [
    {
      key: "rank",
      label: "Rank",
      ...by("rank"),
      right: true,
      className: "w-16 font-mono tabular-nums",
      cell: (r) => r.rank,
    },
    { key: "no", label: "Student ID", cell: (r) => <IndexBoxes no={r.row.student.no} /> },
    {
      key: "name",
      label: "Name",
      ...by("name"),
      className: "max-w-56",
      cell: (r) => (
        <button
          type="button"
          onClick={() => onOpen(r.row.student.id)}
          title={r.row.student.name}
          className="focus-visible:ring-ring/50 block max-w-full truncate rounded-md text-left outline-none hover:underline focus-visible:ring-[3px]"
        >
          {r.row.student.name}
        </button>
      ),
    },
    {
      key: "hall",
      label: "Hall and rank there",
      className: "text-muted-foreground max-w-48 max-lg:hidden",
      cell: (r) =>
        r.row.centreId && (
          <span className="flex gap-2">
            <span className="truncate">{hallName.get(r.row.centreId)}</span>
            <span className="font-mono tabular-nums">{r.hallRank}</span>
          </span>
        ),
    },
    ...config.parts.map((p) => ({
      key: p.id,
      label: `${shortPart(p)} / ${p.max}`,
      ...by(p.id, true),
      right: true,
      cell: (r: Final) => {
        const entry = entryOf(r.row, p.id);
        return entry.status === "marked" ? (
          <EntryText entry={entry} />
        ) : (
          <span className="text-muted-foreground text-xs">Did not write</span>
        );
      },
    })),
    {
      key: "wrote",
      label: "Wrote",
      className: "text-muted-foreground max-xl:hidden whitespace-nowrap",
      cell: (r) => r.score.wrote && WROTE[r.score.wrote],
    },
    { key: "final", label: "Final", right: true, cell: (r) => <FinalMark score={r.score} /> },
    {
      key: "pass",
      label: "Result",
      className: "w-20",
      cell: (r) => (r.score.pass ? "Pass" : <span className="text-destructive">Fail</span>),
    },
  ];
  const SORTS = [
    { value: "rank", label: "By rank" },
    { value: "name", label: "By name" },
    ...config.parts.map((p) => ({ value: p.id, label: `By ${shortPart(p)}` })),
  ];

  return (
    <div className="space-y-4">
      {config.parts.length > 1 && (
        <ScrollFade orientation="horizontal" className="max-w-full overflow-x-auto [scrollbar-width:none]">
          <SlidingTabs
            aria-label="Who to count"
            value={who}
            tabs={(Object.keys(WHO_WROTE) as WhoWrote[]).map((w) => ({
              key: w,
              label: WHO_WROTE[w],
              count: ofWrote(everyone, w).length,
              onSelect: () => onState({ ...state, who: w, picked: null }),
            }))}
          />
        </ScrollFade>
      )}

      {shown.length > 0 && (
        <dl className="bg-card grid grid-cols-2 rounded-xl border md:grid-cols-4 md:divide-x">
          {figures.map((f, i) => (
            <div
              key={f.label}
              className={cn("grid gap-1 px-4 py-3", i > 1 && "max-md:border-t", i % 2 === 1 && "max-md:border-l")}
            >
              <dt className="text-muted-foreground text-sm">{f.label}</dt>
              <dd className="font-mono text-2xl font-medium tabular-nums">{f.value}</dd>
              <dd className="text-muted-foreground text-xs">{f.note}</dd>
            </div>
          ))}
        </dl>
      )}

      {shown.length >= CHART_FROM && (
        <>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <section className="bg-card min-w-0 rounded-xl border p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <h2 className="text-sm font-medium">Final marks{max !== 100 && ", in percent"}</h2>
                <ul aria-label="Grades" className="text-muted-foreground flex gap-3 text-xs">
                  {config.grades.map((g) => (
                    <li key={g.grade} className="flex items-center gap-1.5">
                      <span aria-hidden className={cn("size-2 rounded-full", gradeFill(g.grade))} /> {g.grade}
                    </li>
                  ))}
                </ul>
              </div>
              <ScoreSpreadChart
                steps={steps}
                passPercent={config.passPercent}
                average={average}
                onPick={(s) => pick(`Final mark ${s.from} to ${s.to}`, s.ids)}
              />
            </section>
            <Breakdown
              grades={config.grades.map((g, i) => ({
                ...g,
                below: config.grades[i - 1]?.min ?? null,
                ids: shown.filter((r) => r.score.grade === g.grade).map((r) => r.row.student.id),
              }))}
              halls={halls}
              total={shown.length}
              onPick={pick}
            />
          </div>

          {facts.length > 0 && (
            <InsightCards
              label="Worth knowing"
              items={facts.map((f) => ({ ...f, onSelect: () => pick(f.text, f.ids) }))}
            />
          )}

          {pairs.length >= CHART_FROM && (
            <section className="bg-card rounded-xl border">
              <button
                type="button"
                aria-expanded={comparing}
                onClick={() => setComparing(!comparing)}
                className="focus-visible:ring-ring/50 flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-4 text-left text-sm outline-none focus-visible:ring-[3px]"
              >
                Compare MCQ and Essay
                <ChevronDownIcon
                  aria-hidden
                  strokeWidth={1.5}
                  className={cn("text-muted-foreground size-4 transition-transform", comparing && "rotate-180")}
                />
              </button>
              <AutoHeight deps={[comparing]}>
                {comparing && (
                  <div className="px-4 pt-2 pb-4">
                    <PaperCompare pairs={pairs} onOpen={onOpen} />
                  </div>
                )}
              </AutoHeight>
            </section>
          )}
        </>
      )}

      {desk.me.operator && <SecondCheck desk={desk} people={people} centres={centres} />}

      <section ref={ledger} aria-label="Ranked students" className="scroll-mt-40 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <InputGroup className="h-11 min-w-0 flex-1 basis-48 md:h-9 md:max-w-72">
            <InputGroupAddon>
              <SearchIcon strokeWidth={1.5} />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              value={state.q}
              onChange={(e) => onState({ ...state, q: e.target.value })}
              placeholder="ID or name"
              aria-label="Search the results"
              className="text-base md:text-sm"
            />
          </InputGroup>
          <PillSwitcher
            label="Sort"
            options={SORTS}
            value={sort.key}
            onChange={(key) => onState({ ...state, sort: { key, desc: key !== "rank" && key !== "name" } })}
            className="h-11 md:hidden"
          />
          {picked && (
            <Button
              type="button"
              variant="secondary"
              className="h-11 max-w-full rounded-full md:h-9"
              onClick={() => onState({ ...state, picked: null })}
            >
              <span className="truncate">{picked.label}</span>
              <XIcon strokeWidth={1.5} aria-hidden />
              <span className="sr-only">Show every student again</span>
            </Button>
          )}
          <p role="status" className="text-muted-foreground text-sm md:ml-auto">
            {plural(list.length, "student")}
          </p>
        </div>
        {list.length === 0 ? (
          <EmptyState icon={SearchIcon} title="No students match" description="Try another name or ID" />
        ) : (
          <>
            <RecordsTable
              label={`Results of ${config.label}`}
              columns={columns}
              rows={all ? list : list.slice(0, PAGE)}
              rowKey={(r) => r.row.student.id}
              phone={(r) => (
                <button
                  type="button"
                  onClick={() => onOpen(r.row.student.id)}
                  className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left"
                >
                  <span className="text-muted-foreground w-8 shrink-0 font-mono text-sm tabular-nums">{r.rank}</span>
                  <span className="grid min-w-0 flex-1 gap-1">
                    <span className="truncate text-sm">{r.row.student.name}</span>
                    <span className="text-muted-foreground flex flex-wrap gap-x-3 text-xs">
                      <span className="font-mono">{r.row.student.no ?? "No ID"}</span>
                      {config.parts.map((p) => (
                        <span key={p.id}>
                          {shortPart(p)} <EntryText entry={entryOf(r.row, p.id)} />
                        </span>
                      ))}
                    </span>
                  </span>
                  <FinalMark score={r.score} className="shrink-0 text-sm" />
                </button>
              )}
            />
            {!all && list.length > PAGE && (
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full md:h-9"
                onClick={() => onState({ ...state, all: true })}
              >
                Show all {list.length}
              </Button>
            )}
          </>
        )}
      </section>
    </div>
  );
}

/** Grades or halls as a list with thin bars. Quiet, so it never competes with the chart beside it. */
function Breakdown({
  grades,
  halls,
  total,
  onPick,
}: {
  grades: { grade: string; min: number; below: number | null; ids: string[] }[];
  halls: ReturnType<typeof byHall>;
  total: number;
  onPick: (label: string, ids: string[]) => void;
}) {
  const [tab, setTab] = useState<"grades" | "halls">("grades");
  const items =
    tab === "grades"
      ? grades.map((g) => ({
          key: g.grade,
          name: g.grade,
          hint: g.below === null ? `${g.min} and up` : g.min ? `From ${g.min}` : `Under ${g.below}`,
          value: String(g.ids.length),
          note: `${Math.round((g.ids.length / total) * 100)}%`,
          share: (g.ids.length / total) * 100,
          fill: gradeFill(g.grade),
          label: `Grade ${g.grade}`,
          ids: g.ids,
        }))
      : halls.map((h) => ({
          key: h.id ?? "none",
          name: h.name,
          hint:
            h.passRate === null
              ? plural(h.students, "student")
              : `${h.ids.length} of ${plural(h.students, "student")} marked, ${Math.round(h.passRate)}% passed`,
          value: h.average === null ? "" : one(h.average),
          note: "",
          share: h.average ?? 0,
          fill: "bg-primary",
          label: h.name,
          ids: h.ids,
        }));
  return (
    <section className="bg-card flex min-w-0 flex-col gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SlidingTabs
          aria-label="Break down by"
          value={tab}
          tabs={[
            { key: "grades", label: "Grades", onSelect: () => setTab("grades") },
            { key: "halls", label: "Halls", onSelect: () => setTab("halls") },
          ]}
        />
        <span className="text-muted-foreground text-xs">{tab === "grades" ? "Students" : "Average"}</span>
      </div>
      <ul className="-mx-2 grid gap-1">
        {items.map((i) => (
          <li key={i.key}>
            <button
              type="button"
              disabled={!i.ids.length}
              onClick={() => onPick(i.label, i.ids)}
              className="enabled:hover:bg-muted/60 focus-visible:ring-ring/50 grid w-full gap-1.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors outline-none focus-visible:ring-[3px]"
            >
              <span className="flex items-baseline gap-2">
                <span className="truncate">{i.name}</span>
                {tab === "grades" && <span className="text-muted-foreground text-xs whitespace-nowrap">{i.hint}</span>}
                <span className="ml-auto font-mono tabular-nums">{i.value}</span>
                {i.note && (
                  <span className="text-muted-foreground w-9 text-right font-mono text-xs tabular-nums">{i.note}</span>
                )}
              </span>
              <span aria-hidden className="bg-muted h-1.5 overflow-hidden rounded-full">
                <span className={cn("block h-full rounded-full", i.fill)} style={{ width: `${i.share}%` }} />
              </span>
              {tab === "halls" && <span className="text-muted-foreground text-xs">{i.hint}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
