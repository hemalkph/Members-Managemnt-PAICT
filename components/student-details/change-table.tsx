"use client";

import type { ReactNode } from "react";
import { DiffTable } from "@/components/beautiful-ui/diff-table";
import { IndexBoxes } from "@/components/marks/index-boxes";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import type { ImportPlan } from "@/lib/marks/details-import";
import type { DetailRow } from "@/lib/marks/parse-details";

/** Enough to check by eye. The rest is counted, so a first upload of 3,000 students opens at once. */
const SHOWN = 100;

function Group({
  id,
  title,
  note,
  count,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  count: number;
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
        {count > SHOWN && (
          <p className="text-muted-foreground pt-2 text-xs">
            Showing the first {SHOWN} of {count.toLocaleString("en-US")}
          </p>
        )}
      </AccordionContent>
    </AccordionItem>
  );
}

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

/** What saving the file would do, sorted by how much reading each group needs. */
export function ChangeTable({ plan, problems }: { plan: ImportPlan; problems: string[] }) {
  return (
    <div>
      <Accordion type="multiple" defaultValue={["look", "changed"]}>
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
        <Group id="changed" title="Updated" count={plan.changed.length}>
          <DiffTable
            rows={plan.changed
              .slice(0, SHOWN)
              .map((c) => ({ key: String(c.row.rowNo), label: c.row.name, changes: c.changes }))}
          />
        </Group>
        <Group id="new" title="New" count={plan.fresh.length}>
          <Rows rows={plan.fresh} />
        </Group>
        <Group id="papers" title="Only papers written changed" count={plan.papersOnly.length}>
          <Rows rows={plan.papersOnly} />
        </Group>
      </Accordion>
      {plan.same > 0 && (
        <p className="text-muted-foreground border-t pt-3 text-sm">
          <span className="font-mono tabular-nums">{plan.same.toLocaleString("en-US")}</span> already up to date
        </p>
      )}
    </div>
  );
}
