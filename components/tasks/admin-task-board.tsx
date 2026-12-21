"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { CheckCircle2Icon, ListTodoIcon, PlusIcon, SearchXIcon, XCircleIcon } from "lucide-react";
import { useUrlFilters } from "@/components/admin/url-filters";
import { EmptyState } from "@/components/empty-state";
import { Desk } from "@/components/fx/desk";
import { MotionRoot } from "@/components/fx/motion-root";
import { Avatar } from "@/components/fx/people";
import { ReadOnlyNotice } from "@/components/read-only-notice";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { TaskView } from "@/lib/tasks/queries";
import { RecurringPanel, type SeriesView } from "./recurrence-editor";
import { TaskDialog, type TaskFormOptions } from "./task-dialog";
import { TaskFilters, type SourceFilter, type UrgencyFilter } from "./task-filters";
import { TaskGroups } from "./task-groups";
import { TaskKpiStrip, type TaskKpiItem } from "./task-kpi-strip";
import { TaskRow } from "./task-row";
import { TaskTypesButton } from "./task-type-manager";
import { cn } from "@/lib/utils";

export type TeamLoad = { id: string; name: string; open: number; overdue: number };

/**
 * Admin tasks: the team at a glance (figures and who is behind), then the
 * filters and every task, with the controls to assign, edit and review.
 */
export function AdminTaskBoard({
  view,
  tasks,
  counts,
  kpis,
  filters,
  options,
  allMembers,
  allExams,
  today,
  phones = {},
  readOnly = false,
  team = [],
  series = [],
}: {
  view: "open" | "done" | "cancelled";
  tasks: TaskView[];
  counts: { open: number; done: number; cancelled: number };
  kpis: { open: number; overdue: number; dueThisWeek: number; done30Days: number };
  filters: { member: string; role: string; exam: string; type: string };
  options: TaskFormOptions;
  allMembers: { id: string; name: string }[];
  allExams: { id: string; label: string }[];
  today: string;
  phones?: Record<string, string>;
  readOnly?: boolean;
  team?: TeamLoad[];
  series?: SeriesView[];
}) {
  const { setParams } = useUrlFilters();
  const [dialog, setDialog] = useState<{ task: TaskView | null; key: number } | null>(null);
  const [search, setSearch] = useState("");
  const [urgency, setUrgency] = useState<UrgencyFilter>("all");
  const [source, setSource] = useState<SourceFilter>("all");
  const [needsReviewOnly, setNeedsReviewOnly] = useState(false);

  const weekAhead = useMemo(
    () => new Date(Date.parse(`${today}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10),
    [today],
  );

  // Per-view counts for quick chips (based on currently server-filtered tasks)
  const urgencyCounts = useMemo(
    () => ({
      overdue: tasks.filter((t) => t.status === "open" && t.overdue).length,
      dueSoon: tasks.filter(
        (t) => t.status === "open" && Boolean(t.dueDate && t.dueDate >= today && t.dueDate <= weekAhead),
      ).length,
      high: tasks.filter((t) => t.status === "open" && t.priority === "high").length,
      sentBack: tasks.filter((t) => t.status === "open" && Boolean(t.fixNote)).length,
    }),
    [tasks, today, weekAhead],
  );

  const needsReviewCount = useMemo(
    () =>
      tasks.filter(
        (t) => t.status === "done" && (Boolean(t.sentBackAt) || t.files.some((f) => f.kind === "work" && !f.seen)),
      ).length,
    [tasks],
  );

  // Client-side instant search + quick-chip filtering + smart sorting
  const visibleTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = tasks.filter((t) => {
      if (source === "tasks" && t.paperId) return false;
      if (source === "papers" && !t.paperId) return false;

      if (view === "open") {
        if (urgency === "overdue" && !(t.status === "open" && t.overdue)) return false;
        if (
          urgency === "due_soon" &&
          !(t.status === "open" && t.dueDate && t.dueDate >= today && t.dueDate <= weekAhead)
        )
          return false;
        if (urgency === "high" && !(t.status === "open" && t.priority === "high")) return false;
        if (urgency === "sent_back" && !(t.status === "open" && Boolean(t.fixNote))) return false;
      }

      if (view === "done" && needsReviewOnly) {
        const hasNewWork = t.files.some((f) => f.kind === "work" && !f.seen);
        if (!t.sentBackAt && !hasNewWork) return false;
      }

      if (q) {
        const hay = [
          t.title,
          t.description,
          t.assigneeName,
          t.roleName,
          t.examLabel,
          t.centreName,
          t.typeName,
          t.fixNote,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (view === "open") {
      // Overdue first → Sent back → High priority → Open before waiting → Earliest due date
      return [...filtered].sort((a, b) => {
        const rank = (t: TaskView) => {
          if (t.status === "waiting") return 4;
          if (t.overdue) return 0;
          if (t.fixNote) return 1;
          if (t.priority === "high") return 2;
          return 3;
        };
        return rank(a) - rank(b) || (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999");
      });
    }

    if (view === "done") {
      // Unseen work / fixed-again near top, otherwise newest completed first
      return [...filtered].sort((a, b) => {
        const attention = (t: TaskView) =>
          Number(Boolean(t.sentBackAt) || t.files.some((f) => f.kind === "work" && !f.seen));
        return (
          attention(b) - attention(a) ||
          (b.completedAt ?? b.dueDate ?? "").localeCompare(a.completedAt ?? a.dueDate ?? "")
        );
      });
    }

    return filtered;
  }, [tasks, search, source, urgency, needsReviewOnly, view, today, weekAhead]);

  const hasServerFilters = Boolean(filters.member || filters.role || filters.exam || filters.type);
  const hasClientFilters = Boolean(search.trim() || urgency !== "all" || source !== "all" || needsReviewOnly);
  const hasActiveFilters = hasServerFilters || hasClientFilters;

  const resetAllFilters = () => {
    setSearch("");
    setUrgency("all");
    setSource("all");
    setNeedsReviewOnly(false);
    if (hasServerFilters) {
      setParams({ member: null, role: null, exam: null, type: null });
    }
  };

  // Interactive 4-card KPI strip (clicking toggles corresponding filter!)
  const kpiItems: TaskKpiItem[] = [
    {
      key: "open",
      label: "Open",
      value: kpis.open,
      hint: `${counts.open - kpis.open} more up next`,
      active: view === "open" && urgency === "all",
      onClick: () => {
        setUrgency("all");
        setNeedsReviewOnly(false);
        if (view !== "open") setParams({ view: null });
      },
    },
    {
      key: "overdue",
      label: "Overdue",
      value: kpis.overdue,
      hint: kpis.overdue > 0 ? "Past their due date" : "Nothing past due",
      tone: "destructive",
      active: view === "open" && urgency === "overdue",
      onClick: () => {
        const next = view === "open" && urgency === "overdue" ? "all" : "overdue";
        setUrgency(next);
        if (view !== "open") setParams({ view: null });
      },
    },
    {
      key: "due_week",
      label: "Due in 7 days",
      value: kpis.dueThisWeek,
      hint: "Open and due this week",
      active: view === "open" && urgency === "due_soon",
      onClick: () => {
        const next = view === "open" && urgency === "due_soon" ? "all" : "due_soon";
        setUrgency(next);
        if (view !== "open") setParams({ view: null });
      },
    },
    {
      key: "done_30",
      label: "Done in 30 days",
      value: kpis.done30Days,
      hint: `${counts.done} done in all`,
      active: view === "done",
      onClick: () => {
        setUrgency("all");
        setParams({ view: "done" });
      },
    },
  ];

  // Contextual empty state per view + filter state
  const emptyConfig = (() => {
    if (hasActiveFilters) {
      return {
        icon: SearchXIcon,
        title: "No tasks match your filters",
        description: "Change the search or clear a filter.",
        action: (
          <Button variant="outline" size="sm" onClick={resetAllFilters}>
            Clear all filters
          </Button>
        ),
      };
    }
    if (view === "done") {
      return {
        icon: CheckCircle2Icon,
        title: "No completed tasks yet",
        description: "Finished tasks and members' hand-ins show here for review.",
        action: undefined,
      };
    }
    if (view === "cancelled") {
      return {
        icon: XCircleIcon,
        title: "No cancelled tasks",
        description: "Cancelled tasks stay here so you can restore them.",
        action: undefined,
      };
    }
    return {
      icon: ListTodoIcon,
      title: "No open tasks",
      description: "Assign work with a due date, role and files to anyone on the team.",
      action: !readOnly ? (
        <Button size="sm" onClick={() => setDialog({ task: null, key: Date.now() })}>
          <PlusIcon /> Assign a task
        </Button>
      ) : undefined,
    };
  })();

  const liveSubtitle =
    view === "open"
      ? `${counts.open} open · ${kpis.overdue} overdue · ${visibleTasks.length} shown`
      : view === "done"
        ? `${counts.done} done · ${needsReviewCount > 0 ? `${needsReviewCount} to review` : `${kpis.done30Days} in the last 30 days`}`
        : `${counts.cancelled} cancelled`;

  return (
    <MotionRoot>
      <TooltipProvider delayDuration={150}>
        <div className="space-y-8">
          <Desk className="space-y-6 px-6 py-7 sm:px-8" sheets="none">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-1.5">
                <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Tasks</h1>
                <p className="text-base text-white/80 tabular-nums">{liveSubtitle}</p>
              </div>

              {!readOnly && (
                <div className="flex flex-wrap items-center gap-2">
                  <TaskTypesButton types={options.types} options={options} />
                  <Button
                    onClick={() => setDialog({ task: null, key: Date.now() })}
                    className="h-10 rounded-full bg-white px-5 text-[#0838A8] shadow-md hover:bg-white/90"
                  >
                    <PlusIcon /> Assign a task
                  </Button>
                </div>
              )}
            </div>

            <TaskKpiStrip items={kpiItems} />
          </Desk>

          {readOnly && <ReadOnlyNotice />}

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
            <div className="min-w-0 space-y-5">
              <TaskFilters
                view={view}
                counts={counts}
                member={filters.member}
                role={filters.role}
                exam={filters.exam}
                type={filters.type}
                members={allMembers}
                roles={options.roles}
                exams={allExams}
                types={options.types.map((t) => ({ id: t.id, label: t.name }))}
                search={search}
                onSearchChange={setSearch}
                urgency={urgency}
                onUrgencyChange={setUrgency}
                source={source}
                onSourceChange={setSource}
                needsReviewOnly={needsReviewOnly}
                onNeedsReviewChange={setNeedsReviewOnly}
                needsReviewCount={needsReviewCount}
                urgencyCounts={urgencyCounts}
                hasActiveFilters={hasActiveFilters}
                onResetAll={resetAllFilters}
              />

              {visibleTasks.length === 0 ? (
                <EmptyState
                  icon={emptyConfig.icon}
                  title={emptyConfig.title}
                  description={emptyConfig.description}
                  action={emptyConfig.action}
                />
              ) : (
                <TaskGroups
                  tasks={visibleTasks}
                  render={(t) => (
                    <TaskRow
                      key={t.id}
                      task={t}
                      mode="admin"
                      readOnly={readOnly}
                      whatsapp={phones[t.assigneeId]}
                      onEdit={(task) => setDialog({ task, key: Date.now() })}
                    />
                  )}
                />
              )}
            </div>

            {(team.length > 0 || series.length > 0) && (
              <div className="space-y-6 lg:sticky lg:top-4">
                {team.length > 0 && (
                  <TeamPanel team={team} active={filters.member} onPick={(id) => setParams({ member: id, view: null })} />
                )}
                <RecurringPanel series={series} today={today} readOnly={readOnly} />
              </div>
            )}
          </div>

          {dialog && (
            <TaskDialog
              key={dialog.key}
              open
              onOpenChange={(open) => !open && setDialog(null)}
              task={dialog.task}
              options={options}
              today={today}
            />
          )}
        </div>
      </TooltipProvider>
    </MotionRoot>
  );
}

/** Who carries the open work: avatar, open count, and a bar that grows in, red for the late part. */
function TeamPanel({
  team,
  active,
  onPick,
}: {
  team: TeamLoad[];
  active: string;
  onPick: (id: string | null) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const maxOpen = Math.max(1, ...team.map((m) => m.open));
  return (
    <aside aria-label="Open tasks by member" className="bg-card rounded-2xl border shadow-xs lg:sticky lg:top-4">
      <div className="flex items-baseline justify-between px-4 pt-4 pb-2">
        <h2 className="text-base font-semibold">Team</h2>
        <span className="text-muted-foreground text-xs">Open · late</span>
      </div>
      <ul className="p-2" onMouseLeave={() => setHover(null)}>
        {team.map((m, i) => {
          const on = active === m.id;
          return (
            <li key={m.id} className="relative" onMouseEnter={() => setHover(m.id)}>
              {(hover === m.id || (on && !hover)) && (
                <motion.span
                  layoutId="team-highlight"
                  transition={{ type: "spring", stiffness: 500, damping: 40 }}
                  className={cn(
                    "absolute inset-0 rounded-xl",
                    on ? "bg-primary/10 ring-primary/25 ring-1" : "bg-muted",
                  )}
                />
              )}
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onPick(on ? null : m.id)}
                className="focus-visible:ring-ring/50 relative flex w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-left outline-none focus-visible:ring-2"
              >
                <Avatar name={m.name} />
                <span className="min-w-0 flex-1 space-y-1.5">
                  <span className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate font-medium">{m.name}</span>
                    <span className="shrink-0 font-mono text-xs tabular-nums">
                      {m.open}
                      {m.overdue > 0 && <span className="text-destructive"> · {m.overdue}</span>}
                    </span>
                  </span>
                  <span aria-hidden className="bg-foreground/8 flex h-1.5 overflow-hidden rounded-full">
                    <motion.span
                      className="bg-destructive h-full"
                      initial={{ width: 0 }}
                      animate={{ width: `${(m.overdue / maxOpen) * 100}%` }}
                      transition={{ duration: 0.8, delay: 0.1 + i * 0.04, ease: [0.16, 1, 0.3, 1] }}
                    />
                    <motion.span
                      className="h-full bg-gradient-to-r from-[#0888F8] to-[#08B8F8]"
                      initial={{ width: 0 }}
                      animate={{ width: `${((m.open - m.overdue) / maxOpen) * 100}%` }}
                      transition={{ duration: 0.8, delay: 0.1 + i * 0.04, ease: [0.16, 1, 0.3, 1] }}
                    />
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
