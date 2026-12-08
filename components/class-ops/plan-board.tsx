"use client";

import { Fragment, useMemo } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CopyIcon, EllipsisVerticalIcon, PlusIcon, XIcon } from "lucide-react";
import { TutePicker } from "@/components/class-ops/tute-picker";
import { BookletEmblem } from "@/components/tutes/booklet-emblem";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ClassGroup } from "@/components/class-ops/class-list";
import { planCellState } from "@/lib/class-ops/desk";
import type { ClassRow, PlannedTute, ShelfTute } from "@/lib/class-ops/queries";
import { monthLabel } from "@/lib/core/month";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** Three months of tutes, one row per class in use. An empty month asks for tutes. */
export function PlanBoard({
  groups,
  months,
  plan,
  tutes,
  coverUrls,
  canEdit,
  pending,
  onPick,
  onRemove,
  onCopy,
}: {
  /** Classes in use, by batch. */
  groups: ClassGroup[];
  months: string[];
  plan: PlannedTute[];
  tutes: ShelfTute[];
  coverUrls: Record<string, string>;
  canEdit: boolean;
  pending: boolean;
  onPick: (classId: string, month: string, tuteId: string) => void;
  onRemove: (item: PlannedTute) => void;
  onCopy: (classId: string, fromMonth: string, toMonth: string) => void;
}) {
  const byCell = useMemo(() => {
    const m = new Map<string, PlannedTute[]>();
    for (const p of plan) {
      const key = `${p.classId}:${p.month}`;
      m.set(key, [...(m.get(key) ?? []), p]);
    }
    return m;
  }, [plan]);
  const cell = (classId: string, month: string) => byCell.get(`${classId}:${month}`) ?? [];

  return (
    <div className="bg-card overflow-hidden rounded-xl border">
      <div className="text-muted-foreground hidden grid-cols-[minmax(0,14rem)_repeat(3,minmax(0,1fr))] border-b text-sm md:grid">
        <span className="px-4 py-2.5">Class</span>
        {months.map((m) => (
          <span key={m} className="px-3 py-2.5">
            {monthLabel(m)}
          </span>
        ))}
      </div>
      {groups.map((g) => (
        <Fragment key={g.batchId}>
          <p className="text-muted-foreground bg-muted/40 border-b px-4 py-1.5 text-sm">{g.batchName}</p>
          {g.classes.map((c) => (
            <div
              key={c.class_id}
              className="grid grid-cols-1 border-b last:border-b-0 md:grid-cols-[minmax(0,14rem)_repeat(3,minmax(0,1fr))]"
            >
              <div className="flex items-center justify-between gap-2 px-4 py-3">
                <span className="truncate text-sm font-medium">{c.name}</span>
                {canEdit && (
                  <CopyMenu
                    row={c}
                    months={months}
                    count={(m) => cell(c.class_id, m).length}
                    disabled={pending}
                    onCopy={onCopy}
                  />
                )}
              </div>
              {months.map((m) => (
                <PlanCell
                  key={m}
                  row={c}
                  month={m}
                  items={cell(c.class_id, m)}
                  state={planCellState(c, m, plan)}
                  tutes={tutes}
                  coverUrls={coverUrls}
                  canEdit={canEdit}
                  pending={pending}
                  onPick={(tuteId) => onPick(c.class_id, m, tuteId)}
                  onRemove={onRemove}
                />
              ))}
            </div>
          ))}
        </Fragment>
      ))}
    </div>
  );
}

function CopyMenu({
  row,
  months,
  count,
  disabled,
  onCopy,
}: {
  row: ClassRow;
  months: string[];
  count: (month: string) => number;
  disabled: boolean;
  onCopy: (classId: string, fromMonth: string, toMonth: string) => void;
}) {
  const copies = months.slice(1).flatMap((to, i) => {
    const from = months[i];
    const n = count(from);
    return n > 0 ? [{ from, to, n }] : [];
  });
  if (copies.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`More for ${row.name}`} disabled={disabled}>
          <EllipsisVerticalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {copies.map(({ from, to, n }) => (
          <DropdownMenuItem key={to} onSelect={() => onCopy(row.class_id, from, to)}>
            <CopyIcon /> Copy {monthLabel(from, "short")} into {monthLabel(to, "short")} ({n})
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PlanCell({
  row,
  month,
  items,
  state,
  tutes,
  coverUrls,
  canEdit,
  pending,
  onPick,
  onRemove,
}: {
  row: ClassRow;
  month: string;
  items: PlannedTute[];
  state: ReturnType<typeof planCellState>;
  tutes: ShelfTute[];
  coverUrls: Record<string, string>;
  canEdit: boolean;
  pending: boolean;
  onPick: (tuteId: string) => void;
  onRemove: (item: PlannedTute) => void;
}) {
  const reduce = useReducedMotion();
  const label = `Tutes for ${row.name} in ${monthLabel(month)}`;
  const picker = (trigger: React.ReactNode) =>
    canEdit ? (
      <TutePicker
        tutes={tutes}
        coverUrls={coverUrls}
        existing={items.map((i) => i.tuteId)}
        label={label}
        onPick={onPick}
      >
        {trigger}
      </TutePicker>
    ) : (
      trigger
    );

  return (
    <div className="flex min-h-20 items-center gap-2 px-4 pb-3 md:px-3 md:py-3" aria-label={label} role="group">
      <span className="text-muted-foreground w-20 shrink-0 text-xs md:hidden">{monthLabel(month, "short")}</span>
      {state === "needs" ? (
        picker(
          <button
            type="button"
            disabled={!canEdit || pending}
            className={cn(
              "text-muted-foreground flex h-14 flex-1 items-center justify-center gap-1.5 rounded-lg border border-dashed text-sm",
              canEdit &&
                "hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 transition-colors outline-none focus-visible:ring-[3px]",
            )}
          >
            {canEdit && <PlusIcon className="size-4" aria-hidden />}
            Needs tutes
          </button>,
        )
      ) : (
        <ul className="flex flex-wrap items-center gap-2">
          <AnimatePresence initial={false}>
            {items.map((p) => (
              <motion.li
                key={p.id}
                initial={reduce ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={tween("move")}
                className="group/tute relative"
              >
                <BookletEmblem
                  name={p.name}
                  code={p.code}
                  coverUrl={coverUrls[p.tuteId] ?? null}
                  className="h-14 w-11"
                />
                {canEdit && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => onRemove(p)}
                    aria-label={`Remove ${p.name} from ${row.name} in ${monthLabel(month)}`}
                    className="bg-background text-muted-foreground hover:text-destructive focus-visible:ring-ring/50 absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full border opacity-0 transition-opacity outline-none group-focus-within/tute:opacity-100 group-hover/tute:opacity-100 focus-visible:ring-[3px] pointer-coarse:opacity-100"
                  >
                    <XIcon className="size-3" />
                  </button>
                )}
              </motion.li>
            ))}
          </AnimatePresence>
          {canEdit && (
            <li>
              {picker(
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`Add a tute to ${row.name} in ${monthLabel(month)}`}
                  className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 grid h-14 w-11 place-items-center rounded-md border border-dashed transition-colors outline-none focus-visible:ring-[3px]"
                >
                  <PlusIcon className="size-4" />
                </button>,
              )}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
