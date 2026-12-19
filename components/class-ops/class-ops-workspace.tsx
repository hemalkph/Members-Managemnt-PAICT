"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { BookCopyIcon, BookOpenIcon, PlusIcon, SchoolIcon, UploadIcon } from "lucide-react";
import { toast } from "sonner";
import { MoreMenu } from "@/components/class-desk/more-menu";
import { TodoStrip } from "@/components/class-desk/todo-strip";
import { PlanBoard } from "@/components/class-ops/plan-board";
import { ClassDialog } from "@/components/class-ops/class-dialog";
import { ClassList } from "@/components/class-ops/class-list";
import { PaidChart } from "@/components/class-ops/paid-chart";
import { EmptyState } from "@/components/empty-state";
import { SlidingTabs } from "@/components/fx/sliding-tabs";
import { ScrollFade } from "@animate-ui/react/primitives/effects/scroll-fade";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import {
  assignClassTutesAction,
  copyClassTutesAction,
  removeClassTuteAction,
  saveClassPaidCountAction,
  undoClassPaidCountAction,
} from "@/lib/actions/class-ops";
import { classTodos, paidChartRows } from "@/lib/class-ops/desk";
import { isPaidCountStale } from "@/lib/class-ops/helpers";
import type { ClassRow, PlannedTute, ShelfTute } from "@/lib/class-ops/queries";
import type { ActionResult } from "@/lib/core/action-result";
import { monthLabel, shiftMonth, todayISO } from "@/lib/core/month";
import { enterDelay, tween } from "@/lib/motion";

type Batch = { id: string; name: string; isActive: boolean };
export type OpsTab = "classes" | "plan" | "sessions" | "staff" | "equipment";
const SERVER_TABS: OpsTab[] = ["sessions", "staff", "equipment"];

/** Classes grouped by batch, in the overview's order. */
function byBatch(classes: ClassRow[]) {
  const groups: { batchId: string; batchName: string; classes: ClassRow[] }[] = [];
  for (const c of classes) {
    const last = groups[groups.length - 1];
    if (last?.batchId === c.batch_id) last.classes.push(c);
    else groups.push({ batchId: c.batch_id, batchName: c.batch_name, classes: [c] });
  }
  return groups;
}

export function ClassOpsWorkspace({
  months,
  classes,
  batches,
  tutes,
  coverUrls,
  plan,
  month,
  tab: initialTab,
  canEdit,
  opsView = null,
  showEquipment = false,
}: {
  months: string[];
  classes: ClassRow[];
  batches: Batch[];
  tutes: ShelfTute[];
  coverUrls: Record<string, string>;
  plan: PlannedTute[];
  month: string;
  tab: OpsTab;
  canEdit: boolean;
  /** Sessions, Staff or Equipment, loaded by the server for that tab. */
  opsView?: ReactNode;
  /** People with equipment access see its tab. */
  showEquipment?: boolean;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [pending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<OpsTab>(initialTab);
  const [showArchived, setShowArchived] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);

  const defaultBatchId = batches.find((b) => b.isActive)?.id ?? batches[0]?.id ?? "";
  const isThisMonth = month === todayISO().slice(0, 7);
  const nextMonth = shiftMonth(month, 1);

  const archivedCount = useMemo(() => classes.filter((c) => !c.is_active).length, [classes]);
  const activeGroups = useMemo(() => byBatch(classes.filter((c) => c.is_active)), [classes]);
  const listGroups = useMemo(
    () => byBatch(showArchived ? classes : classes.filter((c) => c.is_active)),
    [classes, showArchived],
  );
  const chartRows = useMemo(() => paidChartRows(classes), [classes]);

  const changeTab = (next: OpsTab) => {
    // Sessions and Staff come from the server; Classes and Tute plan switch in place.
    if (SERVER_TABS.includes(next) || SERVER_TABS.includes(activeTab)) {
      setActiveTab(next);
      startTransition(() => router.push(`?${new URLSearchParams({ month, tab: next })}`, { scroll: false }));
      return;
    }
    setActiveTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  };

  const todos = classTodos({
    classes,
    isThisMonth,
    nextMonthLabel: monthLabel(nextMonth),
    canEdit,
    onCount: () => {
      changeTab("classes");
      setFocusId(classes.find((c) => c.is_active && isPaidCountStale(c.paid_at, true))?.class_id ?? null);
    },
    onPlan: () => changeTab("plan"),
  });

  const run = (fn: () => Promise<ActionResult<unknown>>, after?: () => void) =>
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message);
      after?.();
      router.refresh();
    });

  /** Runs inside the count field's transition, so the typed number shows until the refresh lands. */
  const saveCount = async (row: ClassRow, count: number) => {
    const res = await saveClassPaidCountAction({ class_id: row.class_id, count }).catch(() => null);
    if (!res) {
      toast.error("Could not save. Check the connection and try again");
      return false;
    }
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    toast.success(res.message ?? `Saved ${count} paid so far`, {
      action: { label: "Undo", onClick: () => run(() => undoClassPaidCountAction(row.class_id)) },
    });
    router.refresh();
    return true;
  };

  const handleRemovePlanned = (item: PlannedTute) =>
    startTransition(async () => {
      const res = await removeClassTuteAction(item.id).catch(() => null);
      if (!res?.ok) {
        toast.error(res ? res.error : "Could not remove. Check the connection and try again");
        return;
      }
      toast.success(`Removed ${item.code || item.name} from ${monthLabel(item.month, "short")}`, {
        action: {
          label: "Undo",
          onClick: () =>
            run(() =>
              assignClassTutesAction({
                month: item.month,
                class_ids: [item.classId],
                tute_ids: [item.tuteId],
              }),
            ),
        },
      });
      router.refresh();
    });

  const handleCopyMonth = (classId: string, fromMonth: string, toMonth: string) =>
    run(() => copyClassTutesAction({ class_id: classId, from_month: fromMonth, to_month: toMonth }));

  const newClass = canEdit && batches.length > 0 && (
    <ClassDialog batches={batches} defaultBatchId={defaultBatchId} onSaved={() => router.refresh()}>
      <Button size="sm">
        <PlusIcon /> New class
      </Button>
    </ClassDialog>
  );

  if (classes.length === 0) {
    return (
      <EmptyState
        icon={SchoolIcon}
        title="No classes yet"
        description={
          batches.length === 0
            ? "Add a batch in Batches & exams first, then add its classes here."
            : "Add each class a batch runs (Physical, Online or both). Fee reminders, Tute stock and Speed Post use them."
        }
        action={newClass || undefined}
      />
    );
  }

  const enter = (step: number) =>
    reduce
      ? {}
      : { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: tween("move", enterDelay(step)) };

  return (
    <div className="space-y-6">
      <motion.div {...enter(0)} className="grid gap-4 lg:grid-cols-3">
        <section className="bg-card rounded-xl border p-4 lg:col-span-2" aria-label="Paid so far">
          <p className="text-muted-foreground mb-2 text-sm">Paid students per class</p>
          <PaidChart rows={chartRows} month={month} prevMonth={shiftMonth(month, -1)} />
        </section>
        <TodoStrip
          items={todos}
          doneText={isThisMonth ? "Counts and next month's tutes are done" : "Next month's tutes are planned"}
          className="bg-card rounded-xl border py-3"
        />
      </motion.div>

      <motion.div {...enter(1)} className="flex flex-wrap items-center justify-between gap-2">
        <ScrollFade orientation="horizontal" className="max-w-full overflow-x-auto [scrollbar-width:none]">
          <SlidingTabs
            aria-label="Classes view"
            value={activeTab}
            tabs={[
              { key: "classes", label: "Classes", onSelect: () => changeTab("classes") },
              { key: "plan", label: "Tute plan", onSelect: () => changeTab("plan") },
              { key: "sessions", label: "Sessions", onSelect: () => changeTab("sessions") },
              { key: "staff", label: "Staff", onSelect: () => changeTab("staff") },
              ...(showEquipment
                ? [{ key: "equipment" as const, label: "Equipment", onSelect: () => changeTab("equipment") }]
                : []),
            ]}
          />
        </ScrollFade>
        <div className="flex items-center gap-2">
          {newClass}
          <MoreMenu>
            {archivedCount > 0 && (
              <DropdownMenuItem onSelect={() => setShowArchived((v) => !v)}>
                {showArchived ? "Hide archived" : `Show archived (${archivedCount})`}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem asChild>
              <Link href="/admin/fee-reminders">
                <UploadIcon /> Upload paid list
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={`/admin/tutes?month=${month}`}>
                <BookCopyIcon /> Open Tute stock
              </Link>
            </DropdownMenuItem>
          </MoreMenu>
        </div>
      </motion.div>

      <motion.div {...enter(2)}>
        {SERVER_TABS.includes(activeTab) ? (
          initialTab === activeTab ? (
            opsView
          ) : (
            <p className="text-muted-foreground text-sm">Loading</p>
          )
        ) : activeTab === "classes" ? (
          <div className="space-y-3">
            {!isThisMonth && (
              <p className="text-muted-foreground text-sm">
                Showing {monthLabel(month)}. Paid counts can only be typed for this month.
              </p>
            )}
            {listGroups.length === 0 ? (
              <EmptyState
                icon={SchoolIcon}
                title="No classes in use"
                description="Tick In use on an archived class or add a new class."
                action={
                  archivedCount > 0 ? (
                    <Button size="sm" variant="outline" onClick={() => setShowArchived(true)}>
                      Show archived ({archivedCount})
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <ClassList
                groups={listGroups}
                batches={batches}
                plan={plan}
                coverUrls={coverUrls}
                month={month}
                canEdit={canEdit}
                isThisMonth={isThisMonth}
                focusId={focusId}
                onFocus={setFocusId}
                onSaveCount={saveCount}
                onSaved={() => router.refresh()}
              />
            )}
            <p className="text-muted-foreground px-1 text-xs">
              Paid so far is the newer of the uploaded paid list and a count typed here. Enter saves and moves to the
              next class.
            </p>
          </div>
        ) : activeGroups.length === 0 ? (
          <EmptyState icon={BookOpenIcon} title="No classes in use" description="Add a class or tick In use on one." />
        ) : (
          <PlanBoard
            groups={activeGroups}
            months={months}
            plan={plan}
            tutes={tutes}
            coverUrls={coverUrls}
            canEdit={canEdit}
            pending={pending}
            onPick={(classId, m, tuteId) =>
              run(() => assignClassTutesAction({ month: m, class_ids: [classId], tute_ids: [tuteId] }))
            }
            onRemove={handleRemovePlanned}
            onCopy={handleCopyMonth}
          />
        )}
      </motion.div>
    </div>
  );
}
