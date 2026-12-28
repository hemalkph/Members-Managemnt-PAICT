"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, TriangleAlertIcon } from "lucide-react";
import { daysWaiting, didWhat, holderOf, idIsOf, isLate, issuesPerStudent, issueText, shortDay, showPhone, sorted, waited, type Sort, type SortBy } from "@/lib/issues/rules";
import type { Issue, IssuesSetup, LastStep } from "@/lib/issues/types";
import { whatsAppLink } from "@/lib/tasks/whatsapp";
import { cn } from "@/lib/utils";
import { wordsOf } from "./new-issue";
import { Btn, FOCUS, FromStudent, HolderPick, KindPick, KindTag, Stars, StatusPick, StatusTag, TextCell } from "./ui";
import type { Issues } from "./use-issues";

type Col = { label: string; width: number; sort?: SortBy };
const COLS: Col[] = [
  { label: "Ticket", width: 124, sort: "ticket" },
  { label: "Student", width: 164, sort: "student" },
  { label: "Student ID", width: 92 },
  { label: "WhatsApp", width: 112 },
  { label: "Category", width: 126, sort: "kind" },
  { label: "Issue", width: 228 },
  { label: "Status", width: 122, sort: "status" },
  { label: "Assigned to", width: 112, sort: "holder" },
  { label: "Reported", width: 112, sort: "reported" },
  { label: "Waybill", width: 120 },
  { label: "Last action", width: 200 },
  { label: "Notes", width: 220 },
];
/** Only main admins see how students found the help. */
const STARS: Col = { label: "Stars", width: 60 };
const STEP = 100;

const lastAction = (i: Issue): string => {
  const step = i.last_step as LastStep | null;
  if (!step) return "";
  return step.kind === "sheet" ? (step.body ?? "") : `${step.by?.split(" ")[0] ?? "Someone"} ${didWhat(step)}`;
};

const ARROWS: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
/** Arrow keys go from cell to cell, as in Excel. Enter or Space opens the cell. */
function moveBetweenCells(e: KeyboardEvent) {
  const step = ARROWS[e.key];
  const from = e.target as HTMLElement;
  let cell = from.closest<HTMLTableCellElement>("td");
  if (!step || !cell || !from.matches("[data-cell]") || e.altKey || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  e.stopPropagation();
  const col = cell.cellIndex;
  while (cell) {
    const row: Element | null = step[0] < 0 ? cell.parentElement!.previousElementSibling : cell.parentElement!.nextElementSibling;
    cell = step[0] ? ((row?.children[col] as HTMLTableCellElement) ?? null) : ((step[1] < 0 ? cell.previousElementSibling : cell.nextElementSibling) as HTMLTableCellElement | null);
    const target = cell?.querySelector<HTMLElement>("[data-cell]");
    if (target) return target.focus();
  }
}

type Props = {
  rows: Issue[];
  store: Issues;
  setup: IssuesSetup;
  me: string;
  today: string;
  open: string | null;
  onOpen: (id: string) => void;
  /** Changes when the filter does, so the list starts from the top again. */
  filterKey: string;
};

function usePage({ rows, setup, filterKey }: Props) {
  const [sort, setSort] = useState<Sort>({ by: "ticket", down: true });
  const [page, setPage] = useState({ key: filterKey, shown: STEP });
  const shown = page.key === filterKey ? page.shown : STEP;
  return { sort, setSort, list: sorted(rows, sort, setup.team).slice(0, shown), left: Math.max(0, rows.length - shown), more: () => setPage({ key: filterKey, shown: shown + STEP }) };
}

const More = ({ left, onClick }: { left: number; onClick: () => void }) =>
  left > 0 && (
    <div className="sticky left-0 w-fit p-2">
      <Btn onClick={onClick}>Show {Math.min(left, STEP)} more</Btn>
    </div>
  );

/** The issues as the Excel sheet has them: one row each, changed right in the cell. `first` is the empty row on top. */
export function SheetView({ first, ...props }: Props & { first: ReactNode }) {
  const { rows, store, setup, me, today, open, onOpen } = props;
  const { sort, setSort, list, left, more } = usePage(props);
  const counts = issuesPerStudent(store.issues);
  const { stars, names } = setup.help;
  const cols = stars ? COLS.flatMap((c) => (c.label === "Assigned to" ? [c, STARS] : [c])) : COLS;
  const head = "bg-muted text-muted-foreground sticky top-0 z-20 h-8 border-r border-b px-1.5 text-left text-xs font-normal whitespace-nowrap";
  const td = "bg-card group-hover:bg-[color-mix(in_oklch,var(--muted)_55%,var(--card))] group-data-open:bg-[color-mix(in_oklch,var(--primary)_14%,var(--card))] h-9 border-r border-b px-1.5 whitespace-nowrap";

  return (
    <div data-lenis-prevent className="min-h-0 flex-1 scroll-pt-18 scroll-pl-[292px] overflow-auto overscroll-x-contain" onKeyDownCapture={moveBetweenCells}>
      <table className="table-fixed border-separate border-spacing-0 text-sm" style={{ width: cols.reduce((sum, c) => sum + c.width, 0) }}>
        <caption className="sr-only">Student issues. Arrow keys move between cells, Enter changes one</caption>
        <colgroup>
          {cols.map((c) => (
            <col key={c.label} style={{ width: c.width }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {cols.map((c, i) => (
              <th
                key={c.label}
                scope="col"
                aria-sort={c.sort && sort.by === c.sort ? (sort.down ? "descending" : "ascending") : undefined}
                className={cn(head, i === 0 && "left-0 z-30", i === 1 && "left-[124px] z-30")}
              >
                {c.sort ? (
                  <button
                    type="button"
                    onClick={() => setSort({ by: c.sort!, down: sort.by === c.sort ? !sort.down : c.sort === "ticket" || c.sort === "reported" })}
                    className={cn("hover:text-foreground flex h-6 w-full items-center gap-1 rounded px-1", FOCUS)}
                  >
                    {c.label}
                    {sort.by === c.sort && (sort.down ? <ArrowDownIcon className="size-3" /> : <ArrowUpIcon className="size-3" />)}
                  </button>
                ) : (
                  <span className="px-1">{c.label}</span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        {first}
        <tbody>
          {list.map((i) => {
            const guess = i.student_no ? undefined : setup.guesses[i.id];
            const late = isLate(i, today);
            const real = idIsOf(i, names);
            const count = counts.get(i.id) ?? 1;
            const action = lastAction(i);
            const saving = !i.updated_at;
            return (
              <tr key={i.id} data-open={open === i.id || undefined} aria-busy={saving || undefined} className={cn("group", saving && "pointer-events-none opacity-60")}>
                <td className={cn(td, "sticky left-0 z-10")}>
                  <button type="button" data-cell onClick={() => onOpen(i.id)} className={cn("hover:bg-accent h-7 w-full rounded-md px-1 text-left tabular-nums", FOCUS)}>
                    {i.ticket}
                  </button>
                </td>
                <td className={cn(td, "sticky left-[124px] z-10")}>
                  <button type="button" data-cell title={i.student_name} onClick={() => onOpen(i.id)} className={cn("hover:bg-accent flex h-7 w-full items-center gap-1.5 rounded-md px-1 text-left", FOCUS)}>
                    <span className="truncate font-medium">{i.student_name}</span>
                    {i.from_student && <FromStudent small />}
                    {count > 1 && <span className="text-muted-foreground shrink-0 text-xs">{count} issues</span>}
                  </button>
                </td>
                <td className={cn(td, "tabular-nums")}>
                  {guess ? (
                    <button
                      type="button"
                      data-cell
                      aria-label={`Use student ID ${guess} for ${i.student_name}. One student has this name and exam year`}
                      title="One student has this name and exam year. Press if it is right"
                      onClick={() => void store.set(i, "student_no", guess)}
                      className={cn("border-primary/60 hover:bg-primary/12 flex h-6 w-full items-center justify-between rounded-md border border-dashed px-1.5 text-xs", FOCUS)}
                    >
                      {guess}? <CheckIcon className="text-primary size-3.5" />
                    </button>
                  ) : (
                    <span className="flex items-center">
                    <TextCell value={i.student_no ?? ""} label={`Student ID of ${i.student_name}`} empty="No ID yet" inputMode="numeric" maxLength={10} onSave={(v) => store.set(i, "student_no", v || null)} />
                    {real && (
                      <button type="button" title={`${i.student_no} is ${real} in our records`} aria-label={`Check the ID. ${i.student_no} is ${real} in our records`} onClick={() => onOpen(i.id)} className={cn("text-destructive hover:bg-accent grid size-6 shrink-0 place-items-center rounded-md", FOCUS)}>
                        <TriangleAlertIcon className="size-3.5" />
                      </button>
                    )}
                    </span>
                  )}
                </td>
                <td className={cn(td, "tabular-nums")}>
                  {i.phone ? (
                    <a data-cell href={whatsAppLink(i.phone, "")} target="_blank" rel="noreferrer" title="Open the chat in WhatsApp" className={cn("hover:bg-accent flex h-7 items-center rounded-md px-1", FOCUS)}>
                      {showPhone(i.phone)}
                    </a>
                  ) : (
                    <TextCell value="" label={`WhatsApp number of ${i.student_name}`} empty="No number" inputMode="tel" onSave={(v) => store.setPhone(i, v)} />
                  )}
                </td>
                <td className={td}>
                  <KindPick kind={i.kind} label={`Category of ${i.ticket}`} onPick={(k) => void store.set(i, "kind", k)} />
                </td>
                <td className={td}>
                  <TextCell
                    value={issueText(i)}
                    label={`Issue of ${i.ticket}`}
                    locked={store.mayWrite(i) ? undefined : i.status === "resolved" ? "Resolved. Open it again to correct the words" : "Only the person who wrote it can correct it. You can add a note"}
                    maxLength={1000}
                    onSave={(details) => store.write(i, { details })}
                  />
                </td>
                <td className={td}>
                  <StatusPick status={i.status} label={`Status of ${i.ticket}`} onPick={(s) => void store.set(i, "status", s)} />
                </td>
                <td className={td}>
                  <HolderPick holder={holderOf(i, setup.team)} team={setup.team} me={me} label={`${i.ticket} assigned to`} onPick={(id) => void store.set(i, "holder", id)} />
                </td>
                {stars && <td className={cn(td, "px-2.5")}>{stars[i.id] && <Stars n={stars[i.id]} />}</td>}
                <td className={cn(td, "tabular-nums")}>
                  <span className="flex items-baseline justify-between gap-1 px-1">
                    {shortDay(i.reported_on, today)}
                    {late && <span className="text-destructive text-xs">{waited(daysWaiting(i, today))}</span>}
                  </span>
                </td>
                <td className={cn(td, "tabular-nums")}>
                  <TextCell value={i.waybill ?? ""} label={`Waybill of ${i.ticket}`} onSave={(v) => store.set(i, "waybill", v || null)} />
                </td>
                <td className={cn(td, "text-muted-foreground")}>
                  <span title={action || undefined} className="block truncate px-1">
                    {action}
                  </span>
                </td>
                <td className={td}>
                  <TextCell value={i.last_note ?? ""} label={`Newest note on ${i.ticket}. Enter adds one`} startEmpty maxLength={1000} onSave={(body) => store.note(i.id, body)} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!rows.length && <p className="text-muted-foreground sticky left-0 w-fit px-3 py-8 text-sm">No issues here</p>}
      <More left={left} onClick={more} />
    </div>
  );
}

/** The same issues on a phone: two short lines each, everything else is in the ticket. */
export function PhoneList(props: Props) {
  const { rows, setup, today, onOpen, me } = props;
  const { list, left, more } = usePage(props);
  if (!rows.length) return <p className="text-muted-foreground py-8 text-center text-sm">No issues here</p>;
  return (
    <>
      <ul className="divide-y">
        {list.map((i) => {
          const holder = holderOf(i, setup.team);
          const late = isLate(i, today);
          return (
            <li key={i.id} className={cn(!i.updated_at && "pointer-events-none opacity-60")}>
              <button type="button" onClick={() => onOpen(i.id)} className={cn("active:bg-accent grid w-full grid-cols-[minmax(0,1fr)] gap-1 px-3 py-2.5 text-left text-sm", FOCUS)}>
                <span className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-sm font-medium">{i.student_name}</span>
                    {i.from_student && <FromStudent />}
                  </span>
                  <StatusTag status={i.status} />
                </span>
                <span className="flex items-center gap-2">
                  <KindTag kind={i.kind} />
                  <span className="truncate">{wordsOf(i)}</span>
                </span>
                <span className="text-muted-foreground flex justify-between gap-2 text-xs tabular-nums">
                  <span>
                    {i.ticket}, {holder ? (holder.id === me ? "me" : holder.name.split(" ")[0]) : "anyone"}
                  </span>
                  <span className={cn(late && "text-destructive")}>{late ? waited(daysWaiting(i, today)) : shortDay(i.reported_on, today)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <More left={left} onClick={more} />
    </>
  );
}
