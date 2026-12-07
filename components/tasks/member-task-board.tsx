"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { ArrowRightIcon, CheckIcon, FlameIcon, ListTodoIcon, Loader2Icon, RotateCcwIcon, SearchIcon, SearchXIcon, XIcon } from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { Desk } from "@/components/fx/desk";
import { FloatingDock } from "@/components/fx/dock";
import { Glass } from "@/components/fx/glass";
import { MotionRoot } from "@/components/fx/motion-root";
import { ProgressRing } from "@/components/fx/ring";
import { SlidingTabs } from "@/components/fx/sliding-tabs";
import { Stamp, StampHost, stamp } from "@/components/fx/stamp";
import { PaperRouteLine } from "@/components/papers/paper-route";
import { StageCountdown } from "@/components/papers/stage-countdown";
import CountUp from "@/components/reactbits/count-up";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TooltipProvider } from "@/components/ui/tooltip";
import { setTaskStatusAction } from "@/lib/actions/tasks";
import type { TaskView } from "@/lib/tasks/queries";
import type { WeekDay } from "@/lib/tasks/week";
import { cn } from "@/lib/utils";
import { TaskGroups, type TaskGroup } from "./task-groups";
import { TaskRow } from "./task-row";

/** Member "My tasks": a desk with the next task on glass, then the rest by state. */
export function MemberTaskBoard({
  showDone,
  openTasks,
  waitingTasks,
  doneTasks,
  weekDone = 0,
  week = [],
  streak = 0,
}: {
  showDone: boolean;
  openTasks: TaskView[];
  waitingTasks: TaskView[];
  doneTasks: TaskView[];
  /** Tasks finished in the last 7 days. */
  weekDone?: number;
  /** This Monday-to-Sunday week, day by day. */
  week?: WeekDay[];
  /** Days in a row with something finished. */
  streak?: number;
}) {
  const [search, setSearch] = useState("");
  const [source, setSource] = useState<"all" | "tasks" | "papers">("all");
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [day, setDay] = useState<string | null>(null);

  const overdueCount = useMemo(() => openTasks.filter((t) => t.overdue).length, [openTasks]);

  const baseList = useMemo(
    () => (showDone ? [...doneTasks] : [...openTasks, ...waitingTasks]),
    [showDone, openTasks, waitingTasks, doneTasks],
  );

  const visibleTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseList.filter((t) => {
      if (source === "tasks" && t.paperId) return false;
      if (source === "papers" && !t.paperId) return false;
      if (!showDone && onlyOverdue && !(t.status === "open" && t.overdue)) return false;
      if (day && t.dueDate !== day) return false;
      if (q) {
        const hay = [t.title, t.description, t.roleName, t.examLabel, t.centreName, t.typeName, t.fixNote]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [baseList, search, source, onlyOverdue, showDone, day]);

  const hasFilters = Boolean(search.trim() || source !== "all" || onlyOverdue || day);
  const reset = () => {
    setSearch("");
    setSource("all");
    setOnlyOverdue(false);
    setDay(null);
  };

  const next = openTasks[0];
  const groups: TaskGroup[] = showDone
    ? [{ key: "done", title: "Done", items: visibleTasks }]
    : [
        { key: "open", title: "To do", items: visibleTasks.filter((t) => t.status === "open") },
        {
          key: "waiting",
          title: "Up next",
          hint: "Paper stages that start when the stage before is done",
          items: visibleTasks.filter((t) => t.status === "waiting"),
        },
      ];

  const weekTotal = weekDone + openTasks.length;
  const mood =
    overdueCount > 0
      ? `${overdueCount} ${overdueCount === 1 ? "task is" : "tasks are"} late. Start there and the rest gets easier`
      : openTasks.length > 0
        ? `${openTasks.length} to do. One at a time, you've got this`
        : waitingTasks.length > 0
          ? "Nothing to do right now. Your next stages start soon"
          : "All clear. Enjoy the quiet";
  // The task to suggest after finishing one: the next open task that isn't it.
  const hintFor = (id: string) => {
    const after = openTasks.find((t) => t.id !== id);
    return after ? `Next: ${after.title}` : "That was the last one. Nice work";
  };

  return (
    <MotionRoot>
      <TooltipProvider delayDuration={150}>
        <StampHost />
        <div className="space-y-8">
          <Desk className="px-6 py-7 sm:px-8 sm:py-8">
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] lg:items-center">
              <div className="min-w-0 space-y-6">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">My tasks</h1>
                    {streak > 1 && (
                      <motion.span
                        initial={{ scale: 0.6, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: "spring", stiffness: 420, damping: 18, delay: 0.4 }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-amber-300 px-3 py-1 text-sm font-semibold text-amber-950 shadow-md"
                        title="Days in a row you finished something"
                      >
                        <FlameIcon className="size-4" /> {streak}-day streak
                      </motion.span>
                    )}
                  </div>
                  <p className="max-w-md text-base text-white/80">{mood}</p>
                </div>

                <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
                  <div className="flex items-center gap-3">
                    <ProgressRing
                      value={weekTotal ? weekDone / weekTotal : 0}
                      size={60}
                      stroke={6}
                      trackClassName="stroke-white/20"
                      barClassName="stroke-[#7dd3fc]"
                    >
                      <CountUp to={weekDone} className="text-lg font-semibold" />
                    </ProgressRing>
                    <div className="text-sm leading-tight">
                      <p className="font-medium">Done this week</p>
                      <p className="text-white/70 tabular-nums">
                        {weekDone} of {weekTotal}
                      </p>
                    </div>
                  </div>
                  <Figure label="To do" value={openTasks.length} />
                  <Figure label="Late" value={overdueCount} warn={overdueCount > 0} />
                  <Figure label="Up next" value={waitingTasks.length} />
                </div>

                <SlidingTabs
                  tone="glass"
                  aria-label="Show"
                  value={showDone ? "done" : "todo"}
                  tabs={[
                    { key: "todo", label: "To do", count: openTasks.length + waitingTasks.length, href: "/tasks" },
                    { key: "done", label: "Done", count: doneTasks.length, href: "/tasks?show=done" },
                  ]}
                />
              </div>

              <div id="next-up">{next ? <NextUp task={next} hint={hintFor(next.id)} /> : <AllClear waiting={waitingTasks.length} />}</div>
            </div>
          </Desk>

          {!showDone && week.length === 7 && <WeekStrip week={week} selected={day} onSelect={setDay} />}

          {baseList.length > 0 && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
                <Input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search your tasks"
                  aria-label="Search my tasks"
                  className="bg-card h-10 rounded-full pr-10 pl-10 shadow-xs"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    className="text-muted-foreground hover:text-foreground absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-0.5 transition-colors"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!showDone && overdueCount > 0 && (
                  <button
                    type="button"
                    aria-pressed={onlyOverdue}
                    onClick={() => setOnlyOverdue((v) => !v)}
                    className={cn(
                      "inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors",
                      onlyOverdue
                        ? "bg-destructive border-destructive text-white"
                        : "bg-card text-destructive border-destructive/30 hover:bg-destructive/10",
                    )}
                  >
                    <span aria-hidden className={cn("size-1.5 rounded-full", onlyOverdue ? "bg-white" : "bg-destructive")} />
                    Late <span className="font-mono tabular-nums">{overdueCount}</span>
                  </button>
                )}
                <SlidingTabs
                  aria-label="Filter by source"
                  value={source}
                  tabs={[
                    { key: "all", label: "All", onSelect: () => setSource("all") },
                    { key: "tasks", label: "Tasks", onSelect: () => setSource("tasks") },
                    { key: "papers", label: "Papers", onSelect: () => setSource("papers") },
                  ]}
                />
                {hasFilters && (
                  <Button type="button" variant="ghost" size="sm" onClick={reset} className="gap-1 rounded-full text-xs">
                    <RotateCcwIcon className="size-3" /> Reset
                  </Button>
                )}
              </div>
            </div>
          )}

          {visibleTasks.length === 0 ? (
            hasFilters ? (
              <EmptyState
                icon={SearchXIcon}
                title="No matching tasks"
                description="Clear the search or filter to see your tasks."
                action={
                  <Button variant="outline" size="sm" onClick={reset}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={ListTodoIcon}
                title={showDone ? "Nothing finished yet" : "No tasks right now"}
                description={
                  showDone
                    ? "Tasks you mark done show here."
                    : "When an admin gives you a task or a paper stage, it shows here and you get a notification."
                }
              />
            )
          ) : (
            <TaskGroups
              tasks={visibleTasks}
              groups={groups}
              render={(t) => <TaskRow key={t.id} task={t} mode="member" nextHint={hintFor(t.id)} />}
            />
          )}

          {next && !showDone && (
            <FloatingDock watch="next-up">
              <span className="text-muted-foreground hidden shrink-0 sm:inline">Next up</span>
              <span className="min-w-0 truncate font-medium">{next.title}</span>
              {next.dueLabel && (
                <span className={cn("hidden shrink-0 text-xs tabular-nums sm:inline", next.overdue ? "text-destructive" : "text-muted-foreground")}>
                  {next.dueLabel}
                </span>
              )}
              <Button asChild size="sm" className="shrink-0 rounded-full">
                <Link href={next.paperId ? `/papers/${next.paperId}` : `/work/new?task=${next.id}`}>
                  {next.paperId ? "Open paper" : "Log work"} <ArrowRightIcon />
                </Link>
              </Button>
            </FloatingDock>
          )}
        </div>
      </TooltipProvider>
    </MotionRoot>
  );
}

/** Mon to Sun: a tick per task finished, a dot per task due. Tapping a day with tasks due shows just those. */
function WeekStrip({ week, selected, onSelect }: { week: WeekDay[]; selected: string | null; onSelect: (d: string | null) => void }) {
  const done = week.reduce((n, d) => n + d.done, 0);
  const due = week.filter((d) => !d.past).reduce((n, d) => n + d.due, 0);
  return (
    <section aria-label="Your week" className="bg-card rounded-2xl border p-4 shadow-xs sm:p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-base font-semibold">Your week</h2>
        <p className="text-muted-foreground text-sm tabular-nums">
          {done} finished{due > 0 ? ` · ${due} still due` : ""}
        </p>
      </div>
      <ol className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {week.map((d, i) => {
          const on = selected === d.date;
          const clickable = d.due > 0;
          return (
            <li key={d.date}>
              <button
                type="button"
                disabled={!clickable}
                aria-pressed={clickable ? on : undefined}
                aria-label={`${d.label}: ${d.done} finished, ${d.due} due`}
                onClick={() => onSelect(on ? null : d.date)}
                className={cn(
                  "flex w-full flex-col items-center gap-1.5 rounded-xl border px-1 py-2.5 transition-[background-color,border-color,box-shadow] outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                  d.today && !on && "border-primary/40 bg-primary/5",
                  on && "border-primary bg-primary text-primary-foreground shadow-md",
                  !d.today && !on && "border-transparent",
                  clickable ? "hover:border-primary/40 cursor-pointer" : "cursor-default",
                  d.past && !d.done && !on && "opacity-60",
                )}
              >
                <span className={cn("text-xs", on ? "text-primary-foreground/80" : "text-muted-foreground")}>
                  <span className="sm:hidden">{d.label[0]}</span>
                  <span className="hidden sm:inline">{d.label}</span>
                </span>
                <span className={cn("text-base font-semibold tabular-nums", d.today && !on && "text-primary")}>
                  {Number(d.date.slice(8))}
                </span>
                <span className="flex h-4 items-center justify-center gap-0.5">
                  {d.done > 0 ? (
                    <motion.span
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ type: "spring", stiffness: 500, damping: 18, delay: 0.2 + i * 0.05 }}
                      className={cn(
                        "grid size-4 place-items-center rounded-full",
                        on ? "bg-white text-emerald-600" : "bg-emerald-500 text-white",
                      )}
                    >
                      <CheckIcon className="size-2.5" strokeWidth={4} />
                    </motion.span>
                  ) : null}
                  {d.done > 1 && <span className="text-[10px] font-semibold tabular-nums">{d.done}</span>}
                  {d.due > 0 &&
                    Array.from({ length: Math.min(d.due, 3) }).map((_, k) => (
                      <span
                        key={k}
                        aria-hidden
                        className={cn("size-1.5 rounded-full", on ? "bg-white" : d.past ? "bg-destructive" : "bg-amber-500")}
                      />
                    ))}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Figure({ label, value, warn = false }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className="leading-tight">
      <p className={cn("text-2xl font-semibold tabular-nums", warn && "text-[#fecaca]")}>
        <CountUp to={value} />
      </p>
      <p className="text-sm text-white/70">{label}</p>
    </div>
  );
}

/** The one task to do first, on glass, with its main action. */
function NextUp({ task, hint }: { task: TaskView; hint: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const paper = Boolean(task.paperId);
  const cut = paper ? task.title.indexOf(": ") : -1;
  const stageLabel = cut > 0 ? task.title.slice(0, cut) : null;
  const heading = cut > 0 ? task.title.slice(cut + 2) : task.title;

  const finish = () =>
    startTransition(async () => {
      const result = await setTaskStatusAction({ id: task.id, status: "done" });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      stamp("Done", heading.length > 28 ? undefined : heading);
      toast.success(result.message, { description: hint });
      setTimeout(() => router.refresh(), 700);
    });

  return (
    <Glass className="p-5 sm:p-6">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 text-sm font-medium text-[#0868D8] dark:text-sky-300">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-current" />
            </span>
            Next up
          </span>
          {task.overdue ? (
            <span className="bg-destructive/12 text-destructive rounded-full px-2.5 py-0.5 text-xs font-medium">Late</span>
          ) : task.fixNote ? (
            <span className="bg-destructive/12 text-destructive rounded-full px-2.5 py-0.5 text-xs font-medium">Sent back</span>
          ) : task.priority === "high" ? (
            <span className="rounded-full bg-orange-500/15 px-2.5 py-0.5 text-xs font-medium text-orange-700 dark:text-orange-300">
              High priority
            </span>
          ) : null}
        </div>

        <div className="space-y-1.5">
          {stageLabel && <p className="text-sm text-slate-600 dark:text-white/70">{stageLabel}</p>}
          <p className="text-xl leading-snug font-semibold break-words">{heading}</p>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-600 dark:text-white/70">
          {paper ? (
            <StageCountdown dueAt={task.stageDueAt} dueDate={task.dueDate} status="in_progress" className="text-sm" />
          ) : (
            task.dueLabel && <span className={cn("tabular-nums", task.overdue && "text-destructive")}>{task.dueLabel}</span>
          )}
          {paper && task.paperRoute ? (
            <PaperRouteLine stops={task.paperRoute} mine={task.paperStage} />
          ) : (
            <span>{task.typeName ?? "Task"}</span>
          )}
        </div>

        {task.fixNote && (
          <p className="bg-destructive/8 rounded-xl px-3 py-2 text-sm break-words whitespace-pre-line">
            <span className="text-destructive font-medium">Sent back: </span>
            {task.fixNote}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button asChild className="h-10 rounded-full px-5 shadow-md">
            <Link href={paper ? `/papers/${task.paperId}` : `/work/new?task=${task.id}`}>
              {paper ? "Open paper" : "Log work"} <ArrowRightIcon />
            </Link>
          </Button>
          {!paper && (
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={finish}
              className="h-10 rounded-full border-emerald-600/40 bg-white/60 px-5 text-emerald-700 hover:bg-emerald-600 hover:text-white dark:bg-white/5 dark:text-emerald-300"
            >
              {pending ? <Loader2Icon className="animate-spin" /> : <CheckIcon />} Mark done
            </Button>
          )}
        </div>
      </div>
    </Glass>
  );
}

/** No open task: a calm card with a stamp. */
function AllClear({ waiting }: { waiting: number }) {
  return (
    <Glass className="flex items-center gap-5 p-6">
      <Stamp label="All clear" animate className="shrink-0" />
      <div className="space-y-1">
        <p className="text-lg font-semibold">Nothing waiting on you</p>
        <p className="text-sm text-slate-600 dark:text-white/70">
          {waiting > 0
            ? `${waiting} paper stage${waiting === 1 ? "" : "s"} will come to you when the stage before is done`
            : "New tasks show here, and you get a notification"}
        </p>
      </div>
    </Glass>
  );
}
