"use client";

import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDownIcon } from "lucide-react";
import type { TaskView } from "@/lib/tasks/queries";
import { cn } from "@/lib/utils";

export type TaskGroup = { key: string; title: string; hint?: string; items: TaskView[] };

/** Tasks first, then paper stages (the default grouping). */
export const bySource = (tasks: TaskView[]): TaskGroup[] => [
  { key: "tasks", title: "Tasks", items: tasks.filter((t) => !t.paperId) },
  { key: "papers", title: "Paper stages", items: tasks.filter((t) => t.paperId) },
];

/** Each non-empty group in its own collapsible list; one group shows without a header. */
export function TaskGroups({
  tasks,
  groups,
  render,
}: {
  tasks: TaskView[];
  groups?: TaskGroup[];
  render: (task: TaskView) => ReactNode;
}) {
  const shown = (groups ?? bySource(tasks)).filter((g) => g.items.length > 0);
  return (
    <div className="space-y-8">
      {shown.map((g) => (
        <TaskGroupSection key={g.key} group={g} showHeader={shown.length > 1} render={render} />
      ))}
    </div>
  );
}

/** Rows rise in one after another, and glide out when they move to another list. */
function Rows({ items, render }: { items: TaskView[]; render: (task: TaskView) => ReactNode }) {
  return (
    <div className="space-y-2.5">
      <AnimatePresence initial={true} mode="popLayout">
        {items.map((t, i) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.32, ease: [0.16, 1, 0.3, 1], delay: Math.min(i, 10) * 0.035 } }}
            exit={{ opacity: 0, x: 40, scale: 0.97, transition: { duration: 0.25 } }}
          >
            {render(t)}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function TaskGroupSection({
  group,
  showHeader,
  render,
}: {
  group: TaskGroup;
  showHeader: boolean;
  render: (task: TaskView) => ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const overdue = group.items.filter((t) => t.status === "open" && t.overdue).length;

  if (!showHeader) {
    return (
      <section aria-label={group.title}>
        <Rows items={group.items} render={render} />
      </section>
    );
  }

  return (
    <section aria-label={group.title} className="space-y-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="group/h focus-visible:ring-ring/50 flex w-full cursor-pointer items-center gap-3 rounded-lg px-1 py-1 text-left outline-none focus-visible:ring-2"
      >
        <span className="text-base font-semibold">{group.title}</span>
        <span className="bg-primary/10 text-primary rounded-full px-2 py-0.5 font-mono text-xs font-medium tabular-nums">
          {group.items.length}
        </span>
        {overdue > 0 && (
          <span className="bg-destructive/10 text-destructive rounded-full px-2 py-0.5 text-xs font-medium tabular-nums">
            {overdue} overdue
          </span>
        )}
        {group.hint && <span className="text-muted-foreground hidden text-xs sm:inline">{group.hint}</span>}
        <span aria-hidden className="bg-border mx-1 h-px flex-1" />
        <ChevronDownIcon
          className={cn(
            "text-muted-foreground group-hover/h:text-foreground size-4 transition-transform duration-200",
            !open && "-rotate-90",
          )}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="-mx-1 overflow-hidden px-1 pt-1 pb-1"
          >
            <Rows items={group.items} render={render} />
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
