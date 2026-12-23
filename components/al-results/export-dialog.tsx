"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { SuffixNumberInput } from "@/components/21st/suffix-number-input";
import { StatefulButton } from "@/components/aceternity/stateful-button";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { ExportColumns } from "@/components/marks/export-columns";
import { Pick, Section, Ticks } from "@/components/marks/export-parts";
import { plural } from "@/components/marks/parts";
import { RubberSegment } from "@/components/reactbits/rubber-segment";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { getAlCallLogAction, logAlExportAction } from "@/lib/actions/al-results";
import { colomboDate } from "@/lib/al-results/analytics";
import { callSummaries } from "@/lib/al-results/calls";
import {
  AL_EVERYONE,
  alAllColumns,
  alCells,
  alFiltersInWords,
  alHasCalls,
  alHasContacts,
  alUsualColumns,
  pickAlStudents,
  readAlColumns,
  toAlCsv,
  withoutContacts,
  type AlCalls,
  type AlExportFilters,
  type AlExportKind,
  type AlExportSort,
  type AlRangeKey,
} from "@/lib/al-results/export";
import type { AlCampaign, AlStudent, AlTeamMember } from "@/lib/al-results/types";
import {
  AL_TOP_SIZES,
  alHasCallSheets,
  buildAlWorkbook,
  DEFAULT_AL_SHEETS,
  type AlTopSize,
  type AlWorkbookSheets,
} from "@/lib/al-results/workbook";
import { writeAlWorkbook } from "@/lib/al-results/workbook-xlsx";
import { setupProblem, type ExportColumn } from "@/lib/marks/export";
import { cn } from "@/lib/utils";

const SHOWN = 8;
const GRADES = ["A", "B", "C", "S", "F", "AB"];
const SHEETS: { key: Exclude<keyof AlWorkbookSheets, "tops">; label: string; contacts?: true }[] = [
  { key: "summary", label: "Summary" },
  { key: "ictAB", label: "ICT A and B" },
  { key: "streams", label: "Streams" },
  { key: "districts", label: "Districts" },
  { key: "team", label: "Team" },
  { key: "allResults", label: "All results" },
  { key: "notCollected", label: "Not collected yet" },
  { key: "callDistrict", label: "District rank calls", contacts: true },
  { key: "callIsland", label: "Island rank calls", contacts: true },
];
const RANGES: { key: AlRangeKey; label: string }[] = [
  { key: "districtRank", label: "District rank" },
  { key: "islandRank", label: "Island rank" },
  { key: "z", label: "Z-score" },
];
const NO_RANGES = Object.fromEntries(RANGES.map((r) => [r.key, { from: "", to: "" }])) as Record<AlRangeKey, { from: string; to: string }>;
const MIME: Record<AlExportKind, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv;charset=utf-8",
};

const kept = (kind: AlExportKind) => `al:export:${kind}`;
const recall = (kind: AlExportKind) => {
  try {
    return window.localStorage.getItem(kept(kind));
  } catch {
    return null;
  }
};
const distinct = (values: string[]) =>
  [...new Set(values.map((v) => v.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));

/** One Excel file with a sheet for each part, or one CSV list. Both are made in the browser. */
export function ExportDialog({
  onClose,
  campaign,
  students,
  filteredStudents,
  team,
  exportedBy,
  canIncludeContacts,
}: {
  onClose: () => void;
  campaign: AlCampaign;
  students: AlStudent[];
  /** The Students list as it is filtered now. */
  filteredStudents: AlStudent[];
  team: AlTeamMember[];
  exportedBy: string;
  /** Phone numbers, email and NIC, for A/L editors only. */
  canIncludeContacts: boolean;
}) {
  // Kept here, above StepSheet, which starts its content again when a phone is turned sideways.
  const [kind, setKind] = useState<AlExportKind>("xlsx");
  const [columns, setColumns] = useState<Record<AlExportKind, ExportColumn[]>>(() => ({
    xlsx: readAlColumns(recall("xlsx"), "xlsx", canIncludeContacts),
    csv: readAlColumns(recall("csv"), "csv", canIncludeContacts),
  }));
  const [sheets, setSheets] = useState<AlWorkbookSheets>(DEFAULT_AL_SHEETS);
  const [scope, setScope] = useState<"all" | "filtered">("all");
  const [filters, setFilters] = useState<AlExportFilters>(AL_EVERYONE);
  /** The boxes as typed, such as "-" on the way to -1. */
  const [ranges, setRanges] = useState(NO_RANGES);
  const [sort, setSort] = useState<AlExportSort>("z");
  const [error, setError] = useState<string | null>(null);
  const [calls, setCalls] = useState<AlCalls>();
  const [callsFailed, setCallsFailed] = useState(false);
  const readCalls = useCallback(async () => {
    const res = await getAlCallLogAction(campaign.id).catch(() => null);
    if (res?.ok && res.data) setCalls(callSummaries(res.data));
    setCallsFailed(!res?.ok);
  }, [campaign.id]);
  const callSheets = kind === "xlsx" && alHasCallSheets(sheets);
  const needsCalls = alHasCalls(columns[kind]) || callSheets;
  // Read once a call column is chosen, so the other exports never wait for it.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set only once the server answers
    if (needsCalls) void readCalls();
  }, [needsCalls, readCalls]);

  const names = useMemo(() => new Map(team.map((m) => [m.id, m.fullName])), [team]);
  const streams = useMemo(() => distinct(students.map((s) => s.stream)), [students]);
  const districts = useMemo(() => distinct(students.map((s) => s.district)), [students]);
  const isFiltered = filteredStudents.length < students.length;
  const onPage = isFiltered && scope === "filtered";
  const picked = useMemo(
    () => pickAlStudents(onPage ? filteredStudents : students, filters, sort),
    [onPage, filteredStudents, students, filters, sort],
  );

  const chosen = columns[kind];
  const contacts = alHasContacts(chosen) || callSheets;
  const { tops, ...others } = sheets;
  const problem =
    setupProblem({ kind: "excel", columns: chosen }) ??
    (kind === "xlsx" && !tops.length && !Object.values(others).some(Boolean) ? "Choose a sheet" : null);

  const change = (next: ExportColumn[]) => {
    setColumns((c) => ({ ...c, [kind]: next }));
    try {
      // Contact columns are added each time, never carried over from the last export.
      window.localStorage.setItem(kept(kind), JSON.stringify(withoutContacts(next)));
    } catch {
      // The columns are only not remembered.
    }
  };
  const filter = (more: Partial<AlExportFilters>) => setFilters((f) => ({ ...f, ...more }));
  const usual = alUsualColumns(kind);
  const changed = JSON.stringify(usual) !== JSON.stringify(chosen);
  const words = alFiltersInWords(filters);

  const download = async () => {
    setError(null);
    const now = new Date();
    try {
      const count = picked.length.toLocaleString("en-US");
      const which = [onPage && "the list as filtered on the page", words].filter(Boolean).join(", ");
      const file =
        kind === "csv"
          ? toAlCsv(picked, chosen, names, calls)
          : await writeAlWorkbook(
              buildAlWorkbook({
                title: campaign.title,
                examYear: campaign.examYear,
                exportedBy,
                studentsLabel: which ? `${count} of ${students.length.toLocaleString("en-US")}, ${which}` : `all ${count}`,
                students: picked,
                team,
                sheets,
                columns: chosen,
                ranks: filters,
                calls,
                now,
              }),
            );
      const url = URL.createObjectURL(new Blob([file], { type: MIME[kind] }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `PAICT_${campaign.examYear}_AL_results_${colomboDate(now)}.${kind}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Could not make the file. Check the connection and try again");
      return false;
    }
    toast.success(`${plural(picked.length, "student")} exported`);
    // The file is already saved, so the log never holds it up.
    void logAlExportAction({ campaign_id: campaign.id, students: picked.length, contacts })
      .catch(() => null)
      .then((res) => {
        if (!res?.ok) toast("The file is saved, but the export wasn't added to the activity log");
      });
    return true;
  };

  return (
    <StepSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Export ${campaign.title}`}
      description="Choose the file, its columns and its students"
      className="sm:max-w-5xl"
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="grid min-w-0 content-start gap-5">
          <RubberSegment
            label="File"
            value={kind}
            onChange={(next) => {
              setKind(next);
              setError(null);
            }}
            options={[
              { value: "xlsx", label: "Excel file" },
              { value: "csv", label: "CSV file" },
            ]}
            className="w-fit"
          />

          {kind === "xlsx" && (
            <Section title="Sheets">
              <div className="grid grid-cols-2 gap-x-3">
                {SHEETS.filter((s) => canIncludeContacts || !s.contacts).map((s) => (
                  <label key={s.key} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm md:min-h-8">
                    <Checkbox
                      checked={sheets[s.key]}
                      onCheckedChange={(on) => setSheets((v) => ({ ...v, [s.key]: on === true }))}
                    />
                    {s.label}
                  </label>
                ))}
              </div>
              <p className="text-muted-foreground text-xs">Highest Z-scores</p>
              <ToggleGroup
                type="multiple"
                variant="outline"
                aria-label="Top students by Z-score"
                value={tops.map(String)}
                onValueChange={(v) => setSheets((now) => ({ ...now, tops: v.map((n) => Number(n) as AlTopSize) }))}
                className="w-full"
              >
                {AL_TOP_SIZES.map((n) => (
                  <ToggleGroupItem key={n} value={String(n)} className="h-10 flex-1 px-1 md:h-9">
                    {`Top ${n}`}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              {callSheets && (
                <p className="text-muted-foreground text-xs">
                  Call sheets list ranks 1 to 100, or the ranks you type under Students, with numbers to tap and a call result to choose. Results chosen in Excel stay in that file
                </p>
              )}
            </Section>
          )}

          <Section
            title={kind === "xlsx" ? "Columns on the student sheets" : "Columns"}
            action={
              changed && (
                <Button type="button" variant="ghost" size="sm" onClick={() => change(usual)}>
                  Back to the usual columns
                </Button>
              )
            }
          >
            <ExportColumns all={alAllColumns(canIncludeContacts)} value={chosen} onChange={change} />
            {contacts && (
              <p className="text-muted-foreground text-xs">This file has contact details, so keep it safe</p>
            )}
          </Section>

          <Section
            title="Students"
            action={
              words && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFilters(AL_EVERYONE);
                    setRanges(NO_RANGES);
                  }}
                >
                  Clear filters
                </Button>
              )
            }
          >
            {isFiltered && (
              <RubberSegment
                label="Which students"
                value={scope}
                onChange={setScope}
                options={[
                  { value: "all", label: `All ${students.length.toLocaleString("en-US")}` },
                  { value: "filtered", label: `Current list, ${filteredStudents.length.toLocaleString("en-US")}` },
                ]}
                className="w-fit"
              />
            )}
            <div className="flex flex-wrap gap-2">
              <Pick
                label="Status"
                value={filters.status}
                onChange={(status) => filter({ status })}
                options={[
                  { value: "any", label: "Any status" },
                  { value: "collected", label: "Results collected" },
                  { value: "waiting", label: "Not collected yet" },
                ]}
              />
              <Pick
                label="District"
                value={filters.district ?? ""}
                onChange={(v) => filter({ district: v || null })}
                options={[{ value: "", label: "Any district" }, ...districts.map((d) => ({ value: d, label: d }))]}
              />
              <Pick
                label="Order"
                value={sort}
                onChange={setSort}
                options={[
                  { value: "z", label: "By Z-score" },
                  { value: "districtRank", label: "By district rank" },
                  { value: "island", label: "By island rank" },
                  { value: "name", label: "By name" },
                  { value: "district", label: "By district" },
                ]}
              />
            </div>
            <Ticks
              label="ICT"
              options={GRADES.map((g) => ({ value: g, label: g }))}
              value={filters.grades}
              onChange={(grades) => filter({ grades })}
            />
            {streams.length > 0 && (
              <Ticks
                label="Streams"
                options={streams.map((s) => ({ value: s, label: s }))}
                value={filters.streams}
                onChange={(next) => filter({ streams: next })}
              />
            )}
            {RANGES.map(({ key, label }) => (
              <div key={key} className="flex items-center gap-2 text-sm">
                <span className="w-24 shrink-0">{label}</span>
                {(["from", "to"] as const).map((end) => (
                  <SuffixNumberInput
                    key={end}
                    aria-label={`${label} ${end}`}
                    placeholder={end === "from" ? "From" : "To"}
                    // The number keypad on iPhones has no minus, and Z-scores can be below 0.
                    inputMode={key === "z" ? "text" : "numeric"}
                    groupClassName="h-10 w-24 md:h-9"
                    value={ranges[key][end]}
                    onChange={(e) => {
                      const text = key === "z" ? e.target.value.replace(",", ".").replace(/[^\d.-]/g, "") : e.target.value.replace(/\D/g, "");
                      const n = Number(text);
                      setRanges((r) => ({ ...r, [key]: { ...r[key], [end]: text } }));
                      filter({ [key]: { ...filters[key], [end]: text && Number.isFinite(n) ? n : null } });
                    }}
                  />
                ))}
              </div>
            ))}
          </Section>
        </div>

        <div className="grid min-w-0 content-start gap-3 lg:sticky lg:top-0 lg:self-start">
          <p className="text-sm font-medium" aria-live="polite">
            {plural(picked.length, "student")} {kind === "csv" ? "in the file" : "chosen"}
          </p>
          <div
            className="overflow-x-auto rounded-xl border"
            tabIndex={0}
            role="region"
            aria-label={kind === "csv" ? "What the file will have" : "What the student sheets will have"}
          >
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/50 border-b">
                  {chosen.map((c) => (
                    <th key={c.key} scope="col" className="px-3 py-2 text-left font-medium whitespace-nowrap">
                      {c.heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {alCells(picked.slice(0, SHOWN), chosen, names, calls).map((line, i) => (
                  <tr key={picked[i].id}>
                    {line.map((v, at) => (
                      <td
                        key={chosen[at].key}
                        className={cn(
                          "max-w-64 truncate px-3 py-2 whitespace-nowrap",
                          /^-?[\d.]+$/.test(v) && "font-mono tabular-nums",
                        )}
                      >
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {!picked.length && <p className="text-muted-foreground p-4 text-sm">No student fits these choices</p>}
          </div>
          {picked.length > SHOWN && (
            <p className="text-muted-foreground text-xs">
              Showing the first {SHOWN} of {picked.length.toLocaleString("en-US")}
            </p>
          )}
          {kind === "xlsx" && (
            <p className="text-muted-foreground text-xs">
              Top lists start with Rank and always go by Z-score. Summary, Streams, Districts and Team keep their own columns
            </p>
          )}
          {(problem || error) && (
            <p role="alert" className="text-destructive text-sm">
              {problem ?? error}
            </p>
          )}
          {needsCalls && !calls && (
            <div role="status" className="flex flex-wrap items-center gap-3 text-sm">
              {callsFailed ? (
                <>
                  Could not read the calls for this file
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setCallsFailed(false);
                      void readCalls();
                    }}
                  >
                    Try again
                  </Button>
                </>
              ) : (
                <span className="text-muted-foreground">Getting the calls</span>
              )}
            </div>
          )}
          <div className="flex justify-end">
            <StatefulButton onClick={download} disabled={Boolean(problem) || !picked.length || (needsCalls && !calls)} doneLabel="Downloaded">
              Download
            </StatefulButton>
          </div>
        </div>
      </div>
    </StepSheet>
  );
}
