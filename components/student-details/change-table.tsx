"use client";

import type { ReactNode } from "react";
import { DiffTable } from "@/components/beautiful-ui/diff-table";
import { IndexBoxes } from "@/components/marks/index-boxes";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Checkbox } from "@/components/ui/checkbox";
import type { ImportPlan } from "@/lib/marks/details-import";
import type { DetailRow } from "@/lib/marks/parse-details";
import type { StudentLite } from "@/lib/marks/types";

/** Enough to check by eye. The rest is counted, so a first upload of 3,000 students opens at once. */
const SHOWN = 100;

function Group({
  id,
  title,
  note,
  count,
  all = false,
  foot,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  count: number;
  /** Every row is listed, because each one has a choice. */
  all?: boolean;
  foot?: ReactNode;
  children: ReactNode;
}) {
  if (!count) return null;
  return (
    <AccordionItem value={id}>
      <AccordionTrigger>
        <span className="flex flex-1 flex-wrap items-baseline gap-x-3">
          <span>{title}</span>
          <span className="font-mono tabular-nums">{count.toLocaleString("en-US")}</span>
          {note && <span className="text-muted-foreground font-normal">{note}</span>}
        </span>
      </AccordionTrigger>
      <AccordionContent>
        <div className="max-h-72 overflow-y-auto rounded-lg border px-3" tabIndex={0} role="region" aria-label={title}>
          {children}
        </div>
        {!all && count > SHOWN && (
          <p className="text-muted-foreground pt-2 text-xs">
            Showing the first {SHOWN} of {count.toLocaleString("en-US")}
          </p>
        )}
        {foot}
      </AccordionContent>
    </AccordionItem>
  );
}

const about = (no: string | null, year: number, district: string) =>
  [no ? `ID ${no}` : "no ID", `${year} A/L`, district].filter(Boolean).join(", ");

const Rows = ({ rows }: { rows: DetailRow[] }) => (
  <ul>
    {rows.slice(0, SHOWN).map((r) => (
      <li key={r.rowNo} className="flex items-center gap-3 border-b py-2 last:border-0">
        <IndexBoxes no={r.studentNo || null} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">{r.name}</span>
        <span className="text-muted-foreground shrink-0">{r.year} A/L</span>
      </li>
    ))}
  </ul>
);

export type UploadChoices = {
  /** New students not added unless ticked, because their name is saved already. */
  same: ReadonlyMap<number, StudentLite[]>;
  ticked: ReadonlySet<number>;
  useFile: boolean;
};

/** What saving the file would do. New students come first; everyone saved already is left as they are. */
export function ChangeTable({
  plan,
  problems,
  choices: { same, ticked, useFile },
  onTick,
  onUseFile,
}: {
  plan: ImportPlan;
  problems: string[];
  choices: UploadChoices;
  onTick: (rowNo: number, on: boolean) => void;
  onUseFile: (on: boolean) => void;
}) {
  const fresh = plan.fresh.filter((r) => !same.has(r.rowNo));
  const asked = plan.fresh.filter((r) => same.has(r.rowNo));
  const diff = (rows: ImportPlan["filled"]) => (
    <DiffTable
      rows={rows.slice(0, SHOWN).map((c) => ({ key: String(c.row.rowNo), label: c.row.name, changes: c.changes }))}
    />
  );
  return (
    <div className="space-y-3">
      <p className="text-sm">
        <span className="font-mono tabular-nums">{plan.fresh.length.toLocaleString("en-US")}</span> new{" "}
        {plan.fresh.length === 1 ? "student" : "students"},{" "}
        <span className="font-mono tabular-nums">{plan.saved.toLocaleString("en-US")}</span> saved already
      </p>
      <Accordion type="multiple" defaultValue={["new", "same", "look"]} className="border-t">
        <Group id="new" title="New" count={fresh.length}>
          <Rows rows={fresh} />
        </Group>
        <Group id="same" title="Same name as a saved student" note="not added unless ticked" count={asked.length} all>
          <ul>
            {asked.map((r) => (
              <li key={r.rowNo} className="border-b last:border-0">
                <label className="flex min-h-12 cursor-pointer items-start gap-3 py-3">
                  <Checkbox checked={ticked.has(r.rowNo)} onCheckedChange={(on) => onTick(r.rowNo, on === true)} />
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="block font-medium">{r.name}</span>
                    <span className="text-muted-foreground block">{about(r.studentNo, r.year, r.district)}</span>
                    {same.get(r.rowNo)!.map((s) => (
                      <span key={s.id} className="text-muted-foreground block">
                        Saved as {s.name}, {about(s.no, s.year, s.district)}
                      </span>
                    ))}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </Group>
        <Group id="filled" title="Filled in" note="a detail was empty" count={plan.filled.length}>
          {diff(plan.filled)}
        </Group>
        <Group
          id="different"
          title="Different in the file"
          note={useFile ? "changed to match the file" : "not changed"}
          count={plan.different.length}
          foot={
            <label className="flex min-h-11 cursor-pointer items-center gap-3 pt-2">
              <Checkbox checked={useFile} onCheckedChange={(on) => onUseFile(on === true)} />
              Use the file&rsquo;s details for {plan.different.length === 1 ? "this student" : `all ${plan.different.length.toLocaleString("en-US")}`}
            </label>
          }
        >
          {useFile ? (
            diff(plan.different)
          ) : (
            <ul>
              {plan.different.slice(0, SHOWN).map(({ row, changes }) => (
                <li key={row.rowNo} className="border-b py-2 last:border-0">
                  <span className="block font-medium">{row.name}</span>
                  {changes.map(([field, saved, file]) => (
                    <span key={field} className="text-muted-foreground block">
                      {field} saved as <span className="text-foreground">{saved}</span>, the file says {file}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </Group>
        <Group id="look" title="Needs a look" note="not saved" count={plan.look.length + problems.length}>
          <ul>
            {problems.slice(0, SHOWN).map((p, i) => (
              <li key={i} className="border-b py-2 last:border-0">
                {p}
              </li>
            ))}
            {plan.look.slice(0, SHOWN).map(({ row, reason }) => (
              <li key={row.rowNo} className="flex flex-wrap justify-between gap-x-3 border-b py-2 last:border-0">
                <span className="font-medium">{row.name}</span>
                <span className="text-muted-foreground">{reason}</span>
              </li>
            ))}
          </ul>
        </Group>
      </Accordion>
      {plan.papers > 0 && (
        <p className="text-muted-foreground text-sm">
          The number of papers written is updated for{" "}
          <span className="font-mono tabular-nums">{plan.papers.toLocaleString("en-US")}</span>{" "}
          {plan.papers === 1 ? "saved student" : "saved students"}
        </p>
      )}
    </div>
  );
}
