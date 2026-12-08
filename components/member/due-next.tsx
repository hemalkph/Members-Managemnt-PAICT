import Link from "next/link";
import { StatusDot } from "@/components/fx/status-dot";
import type { TaskView } from "@/lib/tasks/queries";
import { cn } from "@/lib/utils";

/** Where a task opens: its paper, or the work form filled in for it. */
export const taskHref = (t: Pick<TaskView, "id" | "paperId">) => (t.paperId ? `/papers/${t.paperId}` : `/work/new?task=${t.id}`);

/** Open tasks, overdue first then by due date. */
export function sortDue(tasks: TaskView[]): TaskView[] {
  return tasks
    .filter((t) => t.status === "open")
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
}

/** Dashboard: the next few open tasks as quiet rows. */
export function DueNext({ tasks }: { tasks: TaskView[] }) {
  const open = sortDue(tasks);
  if (open.length === 0) return null;
  const shown = open.slice(0, 5);

  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-medium">Due next</h2>
        {open.length > shown.length && (
          <Link href="/week" className="text-muted-foreground hover:text-foreground text-xs">
            {open.length} open
          </Link>
        )}
      </div>
      <ul className="bg-card divide-y rounded-xl border">
        {shown.map((t) => (
          <li key={t.id}>
            <Link
              href={taskHref(t)}
              className="hover:bg-muted/50 flex min-h-12 items-center gap-3 px-4 py-2.5 transition-colors first:rounded-t-xl last:rounded-b-xl"
            >
              <StatusDot
                tone={t.overdue ? "destructive" : t.dueSoon ? "warning" : "muted"}
                label=""
                className="gap-0"
              />
              <span className="min-w-0 flex-1 truncate text-sm">{t.title}</span>
              {t.priority === "high" && <span className="text-muted-foreground text-xs">High</span>}
              {t.dueLabel && (
                <span
                  className={cn(
                    "shrink-0 text-xs tabular-nums",
                    t.overdue ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {t.dueLabel}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
