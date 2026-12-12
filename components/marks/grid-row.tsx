"use client";

import { memo } from "react";
import { EllipsisIcon, PenOffIcon, UserRoundPenIcon } from "lucide-react";
import { IndexBoxes } from "@/components/marks/index-boxes";
import { MarkBox, signOf } from "@/components/marks/mark-box";
import { EntryText, entryText, FinalMark, nameIn, shortPart, type People } from "@/components/marks/parts";
import type { PaperState } from "@/components/marks/use-desk";
import { StatusMark } from "@/components/reactbits/status-mark";
import { SwipeRow } from "@/components/reactbits/swipe-row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { scoreRow } from "@/lib/marks/score";
import { entryOf, type Entry, type EntryStatus, type ExamConfig, type SheetRow } from "@/lib/marks/types";
import { cn } from "@/lib/utils";

/** Everything a row can ask for. The same object for the life of the list, so a row draws only when it changes. */
export type RowHandlers = {
  select: (id: string) => void;
  open: (id: string) => void;
  give: (id: string) => void;
  missing: (id: string, partId: string | null) => void;
  move: (id: string, partId: string, by: 1 | -1) => void;
  paste: (id: string, partId: string, text: string) => void;
  enter: (row: SheetRow, partId: string, status: EntryStatus, marks: number | null, version?: number) => void;
  canMark: (entry: Entry) => boolean;
};

export const GRID_COLUMNS = "md:grid-cols-[1.75rem_7.5rem_minmax(8rem,1fr)_7rem_var(--marks)_6rem_minmax(6rem,10rem)_2.25rem]";
export const cellName = (studentId: string, partId: string) => `${studentId}:${partId}`;

function Row({
  row,
  config,
  hall,
  people,
  states,
  selected,
  phone,
  operator,
  windowed,
  on,
}: {
  row: SheetRow;
  config: ExamConfig;
  hall: string;
  people: People;
  /** The state of each paper in order, joined, so equal states are equal props. */
  states: string;
  selected: boolean;
  phone: boolean;
  operator: boolean;
  windowed: boolean;
  on: RowHandlers;
}) {
  const { student } = row;
  const state = states.split(",").map((s) => (s || null) as PaperState);
  const score = scoreRow(row, config);
  const free = config.parts.filter((p) => entryOf(row, p.id).status === "waiting" && on.canMark(entryOf(row, p.id)));
  const waiting = config.parts.some((p) => entryOf(row, p.id).status === "waiting");
  const owners = [...new Set(config.parts.map((p) => nameIn(people, entryOf(row, p.id).assignedTo)))];
  const given =
    owners.length === 1
      ? (owners[0] ?? "")
      : config.parts.flatMap((p) => nameIn(people, entryOf(row, p.id).assignedTo) ? `${shortPart(p)} ${nameIn(people, entryOf(row, p.id).assignedTo)}` : []).join(", ");

  const choices: ({ label: string; run: () => void } | null)[] = [
    { label: "Open the slip", run: () => on.open(student.id) },
    ...(operator && waiting && config.state === "open" ? [{ label: "Give to", run: () => on.give(student.id) }] : []),
    ...(free.length ? [null, ...free.map((p) => ({ label: `${shortPart(p)}, did not write`, run: () => on.missing(student.id, p.id) }))] : []),
  ];
  const tick = (
    <Checkbox checked={selected} onCheckedChange={() => on.select(student.id)} aria-label={`Choose ${student.name}`} className="after:absolute after:-inset-3 relative" />
  );
  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-11 md:size-8" aria-label={`More for ${student.name}`}>
          <EllipsisIcon strokeWidth={1.5} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {choices.map((c, i) =>
          c ? (
            <DropdownMenuItem key={c.label} onSelect={c.run}>
              {c.label}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuSeparator key={i} />
          ),
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const drawn = windowed && "[content-visibility:auto] [contain-intrinsic-size:auto_44px]";

  if (phone) {
    return (
      <li data-row={student.id} className={cn("border-b last:border-b-0", drawn)}>
        <SwipeRow
          actions={[
            ...(free.length ? [{ label: "Not written", icon: PenOffIcon, onSelect: () => on.missing(student.id, null) }] : []),
            ...(operator && waiting && config.state === "open" ? [{ label: "Give to", icon: UserRoundPenIcon, onSelect: () => on.give(student.id) }] : []),
          ]}
        >
          <div className={cn("flex items-center gap-3 py-1 pr-1 pl-4", selected && "bg-primary/5")}>
            {tick}
            <button type="button" onClick={() => on.open(student.id)} className="grid min-h-14 min-w-0 flex-1 content-center gap-1 text-left">
              <span className="flex items-center gap-2 text-sm">
                <span className="truncate">{student.name}</span>
                <FinalMark score={score} className="ml-auto shrink-0" />
              </span>
              <span className="text-muted-foreground flex flex-wrap items-center gap-x-3 text-xs">
                <span className="font-mono">{student.no ?? "No ID"}</span>
                {config.parts.map((p, i) => (
                  <span key={p.id} className="inline-flex items-center gap-1">
                    {shortPart(p)} <EntryText entry={entryOf(row, p.id)} />
                    {state[i] && <StatusMark sign={signOf(entryOf(row, p.id), state[i])} />}
                  </span>
                ))}
              </span>
            </button>
            {menu}
          </div>
        </SwipeRow>
      </li>
    );
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <li
          data-row={student.id}
          className={cn("grid min-h-11 items-center gap-3 border-b px-4 text-sm last:border-b-0", GRID_COLUMNS, selected ? "bg-primary/5" : "hover:bg-muted/40", drawn)}
        >
          {tick}
          <IndexBoxes no={student.no} />
          <button type="button" onClick={() => on.open(student.id)} className="focus-visible:ring-ring/50 flex min-w-0 items-center gap-2 rounded-md text-left outline-none hover:underline focus-visible:ring-[3px]">
            <span className="truncate" title={student.name}>
              {student.name}
            </span>
            {student.toCheck && (
              <Badge variant="outline" className="border-warning/60 bg-warning/15 shrink-0">
                To check
              </Badge>
            )}
          </button>
          <span className="text-muted-foreground truncate">{hall}</span>
          <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${config.parts.length}, minmax(0, 1fr))` }}>
            {config.parts.map((p, i) => {
              const entry = entryOf(row, p.id);
              return (
                <span key={p.id} className="flex items-center gap-1.5">
                  {on.canMark(entry) ? (
                    <MarkBox
                      compact
                      cell={cellName(student.id, p.id)}
                      label={`${p.name} of ${student.name}`}
                      entry={entry}
                      max={p.max}
                      onCommit={(status, marks, version) => on.enter(row, p.id, status, marks, version)}
                      onEnter={() => on.move(student.id, p.id, 1)}
                      onMove={(by) => on.move(student.id, p.id, by)}
                      onPasteList={(text) => on.paste(student.id, p.id, text)}
                    />
                  ) : (
                    <span className={cn("flex-1 truncate text-right", entry.status === "marked" ? "font-mono tabular-nums" : "text-muted-foreground text-xs")}>
                      {entryText(entry)}
                    </span>
                  )}
                  <StatusMark sign={signOf(entry, state[i])} />
                </span>
              );
            })}
          </div>
          <span className="text-right">
            <FinalMark score={score} />
          </span>
          <span className="text-muted-foreground truncate text-xs" title={given}>
            {given}
          </span>
          {menu}
        </li>
      </ContextMenuTrigger>
      <ContextMenuContent>
        {choices.map((c, i) =>
          c ? (
            <ContextMenuItem key={c.label} onSelect={c.run}>
              {c.label}
            </ContextMenuItem>
          ) : (
            <ContextMenuSeparator key={i} />
          ),
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
export const GridRow = memo(Row);
