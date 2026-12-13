"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { SuffixNumberInput } from "@/components/21st/suffix-number-input";
import { StatefulButton } from "@/components/aceternity/stateful-button";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { ExportColumns } from "@/components/marks/export-columns";
import { plural, type People } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import { PillSwitcher } from "@/components/rare-ui/pill-switcher";
import { RubberSegment } from "@/components/reactbits/rubber-segment";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { exportMarksAction } from "@/lib/actions/marks";
import type { Centre } from "@/lib/marks/details-queries";
import {
  allColumns,
  buildExport,
  columnsFor,
  EVERYONE,
  readColumns,
  setupProblem,
  toFile,
  type ExportColumn,
  type ExportFilters,
  type ExportKind,
  type ExportSort,
} from "@/lib/marks/export";
import { cn } from "@/lib/utils";

const SHOWN = 8;
const NO_EMAILS: ReadonlyMap<string, string> = new Map();
const kept = (kind: ExportKind) => `marks:export:${kind}`;
const recall = (kind: ExportKind) => {
  try {
    return window.localStorage.getItem(kept(kind));
  } catch {
    return null;
  }
};

/** The file for the LMS, or one for Excel. What is shown on the right is what the file will have. */
export function ExportDialog({
  desk,
  centres,
  people,
  onClose,
  onLook,
}: {
  desk: Desk;
  centres: Centre[];
  people: People;
  onClose: () => void;
  onLook: () => void;
}) {
  const { config, rows, sending, refresh } = desk;
  const [kind, setKind] = useState<ExportKind>("lms");
  const [columns, setColumns] = useState<Record<ExportKind, ExportColumn[]>>(() => ({
    lms: readColumns(recall("lms"), "lms", config),
    excel: readColumns(recall("excel"), "excel", config),
  }));
  const [filters, setFilters] = useState<ExportFilters>(EVERYONE);
  const [range, setRange] = useState({ from: "", to: "" });
  const [sort, setSort] = useState<ExportSort>("no");
  const [error, setError] = useState<string | null>(null);

  // The marks the others just typed belong in the file too.
  useEffect(() => void refresh(), [refresh]);

  const about = useMemo(
    () => ({
      config,
      halls: new Map(centres.map((c) => [c.id, c.name])),
      people: new Map([...people].map(([id, m]) => [id, m.fullName])),
    }),
    [config, centres, people],
  );
  const setup = { kind, columns: columns[kind], filters, sort };
  const table = buildExport(rows, setup, { ...about, emails: NO_EMAILS });
  const email = setup.columns.some((c) => c.key === "email" || c.key === "formEmail");

  const { unsent, box } = sending;
  const look = Object.keys(box.clashes).length + Object.keys(box.refused).length;
  const problem = look
    ? `${plural(look, "mark")} ${look === 1 ? "needs" : "need"} a look first`
    : unsent
      ? `${plural(unsent, "mark")} on this device ${unsent === 1 ? "is" : "are"} not saved yet`
      : setupProblem(setup);

  const change = (next: ExportColumn[]) => {
    setColumns((c) => ({ ...c, [kind]: next }));
    try {
      window.localStorage.setItem(kept(kind), JSON.stringify(next));
    } catch {
      // The columns are only not remembered.
    }
  };
  const filter = (more: Partial<ExportFilters>) => setFilters((f) => ({ ...f, ...more }));
  const start = columnsFor(kind, config);
  const changed = JSON.stringify(start) !== JSON.stringify(setup.columns);
  const filtered = JSON.stringify(filters) !== JSON.stringify(EVERYONE);

  const download = async () => {
    setError(null);
    const res = await exportMarksAction({ examId: desk.examId, kind, students: table.ids, emails: email }).catch(
      () => ({
        ok: false as const,
        error: "There is no connection. Try again.",
      }),
    );
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    const forms = new Map<string, string[]>();
    for (const c of res.data ?? []) if (c.form) forms.set(c.id, [...(forms.get(c.id) ?? []), c.email]);
    const file = email
      ? buildExport(rows, setup, {
          ...about,
          emails: new Map(res.data?.filter((c) => !c.form).map((c) => [c.id, c.email])),
          formEmails: forms,
        })
      : table;
    const url = URL.createObjectURL(new Blob([toFile(kind, file)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${
      config.label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "exam"
    }-${kind === "lms" ? "lms-" : ""}marks.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${plural(file.cells.length, "student")} exported`);
    return true;
  };

  return (
    <StepSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Export ${config.label}`}
      description="Choose the file, its columns and its students"
      className="sm:max-w-5xl"
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="grid content-start gap-5">
          <RubberSegment
            label="File"
            value={kind}
            onChange={(next) => {
              setKind(next);
              setError(null);
            }}
            options={[
              { value: "lms", label: "LMS file" },
              { value: "excel", label: "Excel file" },
            ]}
          />
          <Section
            title="Columns"
            action={
              changed && (
                <Button type="button" variant="ghost" size="sm" onClick={() => change(start)}>
                  {kind === "lms" ? "Back to the LMS format" : "Back to the usual columns"}
                </Button>
              )
            }
          >
            <ExportColumns all={allColumns(config)} value={setup.columns} onChange={change} />
          </Section>
          <Section
            title="Students"
            action={
              filtered && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFilters(EVERYONE);
                    setRange({ from: "", to: "" });
                  }}
                >
                  Clear filters
                </Button>
              )
            }
          >
            <div className="flex flex-wrap gap-2">
              {kind === "excel" && (
                <Pick
                  label="Status"
                  value={filters.status}
                  onChange={(status) => filter({ status })}
                  options={[
                    { value: "any", label: "Any status" },
                    { value: "done", label: "Finished" },
                    { value: "open", label: "Not finished" },
                  ]}
                />
              )}
              <Pick
                label="Papers"
                value={filters.wrote}
                onChange={(wrote) => filter({ wrote })}
                options={[
                  { value: "any", label: "Any paper" },
                  { value: "full", label: "Full paper" },
                  { value: "one", label: "One paper" },
                  { value: "mcq", label: "MCQ only" },
                  { value: "essay", label: "Essay only" },
                ]}
              />
              <Pick
                label="Result"
                value={filters.result}
                onChange={(result) => filter({ result })}
                options={[
                  { value: "any", label: "Pass and fail" },
                  { value: "pass", label: "Pass" },
                  { value: "fail", label: "Fail" },
                ]}
              />
              <Pick
                label="Order"
                value={sort}
                onChange={setSort}
                options={[
                  { value: "no", label: "By Student ID" },
                  { value: "rank", label: "By rank" },
                  { value: "name", label: "By name" },
                  { value: "hall", label: "By hall" },
                ]}
              />
            </div>
            <Ticks
              label="Grades"
              options={config.grades.map((g) => ({ value: g.grade, label: g.grade }))}
              value={filters.grades}
              onChange={(grades) => filter({ grades })}
            />
            <Ticks
              label="Halls"
              options={[
                ...centres
                  .filter((c) => rows.some((r) => r.centreId === c.id))
                  .map((c) => ({ value: c.id, label: c.name })),
                { value: "", label: "No hall" },
              ]}
              value={filters.halls}
              onChange={(halls) => filter({ halls })}
            />
            <div className="flex items-center gap-2 text-sm">
              <span className="w-14 shrink-0">Marks</span>
              {(["from", "to"] as const).map((end) => (
                <SuffixNumberInput
                  key={end}
                  aria-label={`Final mark ${end}`}
                  placeholder={end === "from" ? "From" : "To"}
                  groupClassName="h-10 w-24 md:h-9"
                  value={range[end]}
                  onChange={(e) => {
                    const text = e.target.value.replace(",", ".").replace(/[^\d.]/g, "");
                    const n = Number(text);
                    setRange((r) => ({ ...r, [end]: text }));
                    filter({ [end]: text && Number.isFinite(n) ? n : null });
                  }}
                />
              ))}
            </div>
          </Section>
        </div>

        <div className="grid min-w-0 content-start gap-3 lg:sticky lg:top-0 lg:self-start">
          <p className="text-sm font-medium" aria-live="polite">
            {plural(table.cells.length, "student")} in the file
          </p>
          <div
            className="overflow-x-auto rounded-xl border"
            tabIndex={0}
            role="region"
            aria-label="What the file will have"
          >
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/50 border-b">
                  {setup.columns.map((c) => (
                    <th key={c.key} scope="col" className="px-3 py-2 text-left font-medium whitespace-nowrap">
                      {c.heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {table.cells.slice(0, SHOWN).map((line, i) => (
                  <tr key={table.ids[i]}>
                    {line.map((v, at) => (
                      <td
                        key={setup.columns[at].key}
                        className={cn("px-3 py-2 whitespace-nowrap", /^[\d.]+$/.test(v) && "font-mono tabular-nums")}
                      >
                        {setup.columns[at].key === "email" || setup.columns[at].key === "formEmail" ? (
                          <span className="text-muted-foreground">Added on download</span>
                        ) : (
                          v
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {!table.cells.length && <p className="text-muted-foreground p-4 text-sm">No student fits these choices</p>}
          </div>
          {table.cells.length > SHOWN && (
            <p className="text-muted-foreground text-xs">
              Showing the first {SHOWN} of {table.cells.length.toLocaleString("en-US")}
            </p>
          )}
          {table.leftOut.length > 0 && (
            <Accordion type="single" collapsible className="rounded-xl border px-3">
              <AccordionItem value="left">
                <AccordionTrigger>{plural(table.leftOut.length, "student")} left out of the LMS file</AccordionTrigger>
                <AccordionContent>
                  <ul className="max-h-48 divide-y overflow-y-auto" tabIndex={0} aria-label="Left out">
                    {table.leftOut.map((s) => (
                      <li key={s.id} className="flex flex-wrap justify-between gap-x-3 py-2">
                        <span>{s.name}</span>
                        <span className="text-muted-foreground">{s.reason}</span>
                      </li>
                    ))}
                  </ul>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          )}
          {(problem || error) && (
            <p role="alert" className="text-destructive text-sm">
              {problem ?? error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            {look > 0 && (
              <Button type="button" variant="outline" onClick={onLook}>
                Look at them
              </Button>
            )}
            <StatefulButton
              onClick={download}
              disabled={Boolean(problem) || !table.cells.length}
              doneLabel="Downloaded"
            >
              Download
            </StatefulButton>
          </div>
        </div>
      </div>
    </StepSheet>
  );
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-3">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Pick<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <PillSwitcher
      label={label}
      options={options}
      value={value}
      onChange={(v) => onChange(v as T)}
      className="h-11 md:h-9"
    />
  );
}

/** Nothing ticked means all of them. */
function Ticks({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <div className="flex items-baseline gap-2 text-sm" role="group" aria-label={label}>
      <span className="w-14 shrink-0">{label}</span>
      <div className="flex min-w-0 flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o.value);
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
              className="hover:bg-accent aria-pressed:border-primary aria-pressed:bg-primary/10 focus-visible:ring-ring/50 h-10 min-w-10 rounded-full border px-3 transition-colors outline-none focus-visible:ring-[3px] md:h-8 md:min-w-8"
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
