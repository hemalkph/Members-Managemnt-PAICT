"use client";

import { useMemo, useOptimistic } from "react";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { Building2Icon, SplitIcon, WifiIcon } from "lucide-react";
import { CountEntry } from "@/components/class-desk/count-entry";
import { NumberTick } from "@/components/class-desk/number-tick";
import { ClassDialog, MODE_LABEL } from "@/components/class-ops/class-dialog";
import { StatusDot } from "@/components/fx/status-dot";
import { BookletEmblem } from "@/components/tutes/booklet-emblem";
import { Button } from "@/components/ui/button";
import { checkPaidCountWarning, isPaidCountStale } from "@/lib/class-ops/helpers";
import type { ClassRow, PlannedTute } from "@/lib/class-ops/queries";
import { monthLabel, shiftMonth } from "@/lib/core/month";
import { rowLayoutAllowed, tween } from "@/lib/motion";
import type { ClassMode } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";

export type ClassGroup = { batchId: string; batchName: string; classes: ClassRow[] };
type Batch = { id: string; name: string; isActive: boolean };

const MODE_ICON: Record<ClassMode, typeof Building2Icon> = {
  physical: Building2Icon,
  online: WifiIcon,
  both: SplitIcon,
};

/** Classes by batch, one row each. The row's one action types today's paid count. */
export function ClassList({
  groups,
  batches,
  plan,
  coverUrls,
  month,
  canEdit,
  isThisMonth,
  focusId,
  onFocus,
  onSaveCount,
  onSaved,
}: {
  groups: ClassGroup[];
  batches: Batch[];
  plan: PlannedTute[];
  coverUrls: Record<string, string>;
  month: string;
  canEdit: boolean;
  isThisMonth: boolean;
  /** The class whose count is being typed. */
  focusId: string | null;
  onFocus: (id: string | null) => void;
  onSaveCount: (row: ClassRow, count: number) => Promise<boolean>;
  onSaved: () => void;
}) {
  const reduce = useReducedMotion();
  const prevMonth = shiftMonth(month, -1);
  const rows = useMemo(() => groups.flatMap((g) => g.classes), [groups]);
  const countable = useMemo(
    () => (canEdit && isThisMonth ? rows.filter((c) => c.is_active).map((c) => c.class_id) : []),
    [rows, canEdit, isThisMonth],
  );
  const planned = useMemo(() => {
    const m = new Map<string, PlannedTute[]>();
    for (const p of plan) if (p.month === month) m.set(p.classId, [...(m.get(p.classId) ?? []), p]);
    return m;
  }, [plan, month]);

  // The typed number shows at once; it falls back by itself if the save fails.
  const [paid, setPaid] = useOptimistic(
    useMemo(() => Object.fromEntries(rows.map((c) => [c.class_id, c.paid])), [rows]),
    (state: Record<string, number | null>, next: { id: string; n: number }) => ({ ...state, [next.id]: next.n }),
  );
  const animateLayout = !reduce && rowLayoutAllowed(rows.length);

  const next = (id: string) => {
    const at = countable.indexOf(id);
    onFocus(at >= 0 && at < countable.length - 1 ? countable[at + 1] : null);
  };

  return (
    <LayoutGroup id="class-list">
      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g.batchId} className="space-y-2" aria-label={g.batchName}>
            <h3 className="text-muted-foreground px-1 text-sm">
              {g.batchName} <span className="font-mono text-xs tabular-nums">{g.classes.length}</span>
            </h3>
            <ul className="bg-card divide-y overflow-hidden rounded-xl border">
              {g.classes.map((c) => {
                const ModeIcon = MODE_ICON[c.mode];
                const shown = paid[c.class_id] ?? null;
                const stale = isThisMonth && c.is_active && isPaidCountStale(c.paid_at, true);
                const tutes = planned.get(c.class_id) ?? [];
                const focused = focusId === c.class_id;
                const name = <span className="truncate text-sm font-medium">{c.name}</span>;
                return (
                  <li key={c.class_id} className={cn("relative isolate", !c.is_active && "text-muted-foreground")}>
                    {focused && (
                      <motion.div
                        layoutId="class-focus"
                        transition={animateLayout ? tween("move") : { duration: 0 }}
                        className="bg-muted absolute inset-0 -z-10"
                        aria-hidden
                      />
                    )}
                    <div className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                      <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
                        <div className="flex min-w-0 items-center gap-2">
                          <ModeIcon className="text-muted-foreground size-4 shrink-0" aria-label={MODE_LABEL[c.mode]} />
                          {canEdit ? (
                            <ClassDialog
                              batches={batches}
                              defaultBatchId={c.batch_id}
                              editing={{
                                id: c.class_id,
                                batchId: c.batch_id,
                                name: c.name,
                                mode: c.mode,
                                isActive: c.is_active,
                              }}
                              onSaved={onSaved}
                            >
                              <button
                                type="button"
                                className="focus-visible:ring-ring/50 min-w-0 truncate rounded-sm text-left underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
                                title={`Edit ${c.name}`}
                              >
                                {name}
                              </button>
                            </ClassDialog>
                          ) : (
                            name
                          )}
                          {!c.is_active && <span className="text-xs">Archived</span>}
                          {stale && (
                            <StatusDot
                              tone="warning"
                              label="Needs a count"
                              className="text-muted-foreground ml-1 text-xs"
                            />
                          )}
                        </div>
                        <p className="text-muted-foreground font-mono text-xs tabular-nums">
                          {c.last_month ?? 0} paid in {monthLabel(prevMonth, "short")} ·{" "}
                          {shown === null ? (
                            <>not counted in {monthLabel(month, "short")}</>
                          ) : (
                            <>
                              <NumberTick value={shown} className="text-foreground" /> so far in{" "}
                              {monthLabel(month, "short")}
                            </>
                          )}
                        </p>
                      </div>

                      {tutes.length > 0 && (
                        <div
                          className="hidden items-center gap-1.5 sm:flex"
                          aria-label={`${tutes.length} tutes in ${monthLabel(month)}`}
                        >
                          {tutes.slice(0, 3).map((t) => (
                            <BookletEmblem
                              key={t.id}
                              name={t.name}
                              code={t.code}
                              coverUrl={coverUrls[t.tuteId] ?? null}
                              size="sm"
                              className="h-10 w-8 text-[8px]"
                            />
                          ))}
                          {tutes.length > 3 && (
                            <span className="text-muted-foreground font-mono text-xs tabular-nums">
                              +{tutes.length - 3}
                            </span>
                          )}
                        </div>
                      )}

                      {countable.includes(c.class_id) && (
                        <div className="flex w-full justify-end sm:w-48">
                          {focused ? (
                            <CountEntry
                              id={`paid-${c.class_id}`}
                              label={`Paid so far for ${c.name}`}
                              hideLabel
                              autoFocus
                              initial={shown}
                              check={(n) => checkPaidCountWarning(n, c.paid, c.last_month)}
                              onSave={async (n) => {
                                setPaid({ id: c.class_id, n });
                                return onSaveCount(c, n);
                              }}
                              onNext={() => next(c.class_id)}
                              onCancel={() => onFocus(null)}
                              className="w-full"
                            />
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              className="w-full sm:w-auto"
                              onClick={() => onFocus(c.class_id)}
                            >
                              Count paid
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </LayoutGroup>
  );
}
