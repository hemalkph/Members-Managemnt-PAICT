"use client";

import { useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { dateInColombo } from "@/lib/core/month";
import { daysWaiting, holderOf, isLate, shortDay, sorted, waited } from "@/lib/issues/rules";
import { ISSUE_STATUSES, STATUS, type Issue, type IssuesSetup, type IssueStatus } from "@/lib/issues/types";
import { cn } from "@/lib/utils";
import { wordsOf } from "./new-issue";
import { Btn, Face, FOCUS, FromStudent, KindTag, PickMenu, StatusMark, StatusTag } from "./ui";
import type { Issues } from "./use-issues";

/** Resolved issues stay on the board this long, then they are only in the sheet. */
const RESOLVED_DAYS = 7;
const MOST = 50;

type Props = {
  rows: Issue[];
  store: Issues;
  setup: IssuesSetup;
  me: string;
  today: string;
  open: string | null;
  onOpen: (id: string) => void;
  /** The rest of a column, in the sheet. */
  onSheet: (status: IssueStatus) => void;
};

const cardId = (id: string) => `issue-card-${id}`;

/** The same issues by status. Drag with a mouse or finger, or use the arrow keys or the menu on a card. */
export function BoardView({ rows, store, setup, me, today, open, onOpen, onSheet }: Props) {
  const [dragging, setDragging] = useState<Issue | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Hold a moment to pick a card up, so a finger can still scroll.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );
  const move = (issue: Issue, to: IssueStatus, keep?: boolean) => {
    flushSync(() => void store.set(issue, "status", to));
    // The card is drawn again in its new column; the keyboard stays on it.
    if (keep) document.getElementById(cardId(issue.id))?.focus();
  };
  const drop = ({ active, over }: DragEndEvent) => {
    const issue = rows.find((i) => i.id === active.id);
    setDragging(null);
    if (issue && over && over.id !== issue.status) move(issue, over.id as IssueStatus);
  };
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - RESOLVED_DAYS * 86_400_000).toISOString().slice(0, 10);
  // One resolved in the Excel sheet has no date, so it is only in the sheet view.
  const fresh = (i: Issue) => i.status !== "resolved" || (i.solved_at !== null && dateInColombo(i.solved_at) >= since);
  const list = sorted(rows, { by: "ticket", down: true }, setup.team);

  const card = (i: Issue) => <Card issue={i} setup={setup} me={me} today={today} />;
  return (
    <DndContext sensors={sensors} onDragStart={({ active }) => setDragging(rows.find((i) => i.id === active.id) ?? null)} onDragCancel={() => setDragging(null)} onDragEnd={drop}>
      <div className="-mx-4 grid snap-x snap-mandatory auto-cols-[82%] grid-flow-col gap-2 overflow-x-auto px-4 pb-2 data-dragging:snap-none sm:mx-0 sm:auto-cols-[minmax(15rem,1fr)] sm:px-0" data-dragging={dragging ? "" : undefined}>
        {ISSUE_STATUSES.map((s) => {
          const all = list.filter((i) => i.status === s);
          const shown = all.filter(fresh).slice(0, MOST);
          return (
            <Column key={s} status={s} count={all.length} left={all.length - shown.length} onSheet={() => onSheet(s)}>
              {shown.map((i) => (
                <Drag
                  key={i.id}
                  issue={i}
                  open={open === i.id}
                  onOpen={() => onOpen(i.id)}
                  onMove={(to, keep) => move(i, to, keep)}
                >
                  {card(i)}
                </Drag>
              ))}
            </Column>
          );
        })}
      </div>
      <DragOverlay dropAnimation={null}>{dragging && <div className="bg-card cursor-grabbing rounded-lg border p-2.5 shadow-lg">{card(dragging)}</div>}</DragOverlay>
    </DndContext>
  );
}

function Column({ status, count, left, onSheet, children }: { status: IssueStatus; count: number; left: number; onSheet: () => void; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section ref={setNodeRef} aria-label={STATUS[status]} className={cn("bg-muted/60 min-h-64 min-w-0 snap-center rounded-xl p-2 ring-2 ring-transparent transition-shadow ring-inset", isOver && "ring-primary/60")}>
      <h2 className="flex items-center justify-between px-0.5 pb-2 text-xs font-normal">
        <StatusTag status={status} />
        <span className="text-muted-foreground tabular-nums">{count}</span>
      </h2>
      <ul className="grid gap-2">{children}</ul>
      {left > 0 && (
        <Btn tone="plain" onClick={onSheet} className="mt-2 font-normal">
          {left} more in the sheet
        </Btn>
      )}
    </section>
  );
}

function Drag({ issue, open, onOpen, onMove, children }: { issue: Issue; open: boolean; onOpen: () => void; onMove: (to: IssueStatus, keep?: boolean) => void; children: React.ReactNode }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: issue.id, disabled: !issue.updated_at });
  const key = (e: KeyboardEvent) => {
    const at = ISSUE_STATUSES.indexOf(issue.status);
    const to = ISSUE_STATUSES[at + (e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0)];
    if (!to || to === issue.status) return;
    e.preventDefault();
    onMove(to, true);
  };
  return (
    <li
      ref={setNodeRef}
      {...listeners}
      data-open={open || undefined}
      className={cn("bg-card data-open:border-primary relative cursor-grab rounded-lg border select-none [-webkit-touch-callout:none]", isDragging && "opacity-40", !issue.updated_at && "pointer-events-none opacity-60")}
    >
      <button
        id={cardId(issue.id)}
        type="button"
        onClick={onOpen}
        onKeyDown={key}
        aria-label={`${issue.ticket}, ${issue.student_name}, ${wordsOf(issue)}, ${STATUS[issue.status]}. Enter opens it, left and right arrows move it`}
        className={cn("block w-full cursor-[inherit] rounded-lg p-2.5 text-left", FOCUS)}
      >
        {children}
      </button>
      <PickMenu
        label={`Move ${issue.ticket}`}
        value={issue.status}
        options={ISSUE_STATUSES.map((s) => ({ value: s, label: STATUS[s], show: <StatusTag status={s} /> }))}
        onPick={(s) => s !== issue.status && onMove(s as IssueStatus)}
        className="hover:bg-accent text-muted-foreground absolute top-1 right-1 grid size-9 place-items-center md:size-7"
      >
        <StatusMark status={issue.status} />
      </PickMenu>
    </li>
  );
}

function Card({ issue, setup, me, today }: { issue: Issue; setup: IssuesSetup; me: string; today: string }) {
  const holder = holderOf(issue, setup.team);
  const late = isLate(issue, today);
  return (
    <span className="grid grid-cols-[minmax(0,1fr)] gap-1 text-sm leading-snug">
      <span className="text-muted-foreground flex items-center justify-between text-xs tabular-nums">
        {issue.ticket} {issue.from_student && <FromStudent />}
      </span>
      <span className="truncate font-medium">{issue.student_name}</span>
      <span className="line-clamp-2">{wordsOf(issue)}</span>
      <span>
        <KindTag kind={issue.kind} />
      </span>
      <span className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
        <span className="flex min-w-0 items-center gap-1.5">
          {holder && <Face name={holder.name} />}
          <span className="truncate">{holder ? (holder.id === me ? "Me" : holder.name.split(" ")[0]) : "Anyone"}</span>
        </span>
        <span className={cn("shrink-0 tabular-nums", late && "text-destructive")}>{late ? waited(daysWaiting(issue, today)) : shortDay(issue.reported_on, today)}</span>
      </span>
    </span>
  );
}
