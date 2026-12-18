import Link from "next/link";
import { ChevronRightIcon, ClockIcon, FileStackIcon, FlameIcon, HourglassIcon, ListTodoIcon } from "lucide-react";
import { StageCountdown } from "@/components/papers/stage-countdown";
import { Badge } from "@/components/ui/badge";
import type { AgendaItem } from "@/lib/agenda/build";
import { cn } from "@/lib/utils";

/** One stage or task on My week. `day` adds the Starts and Due marks for that day. */
export function AgendaRow({ item, day }: { item: AgendaItem; day?: string }) {
  const waiting = item.state === "waiting";
  const starts = day && item.first === day && item.first !== item.last;
  const due = day && item.last === day;
  return (
    <Link
      href={item.href}
      className={cn(
        "hover:bg-accent/50 flex items-center gap-3 rounded-lg border p-2.5 transition-colors",
        waiting && "border-dashed",
      )}
    >
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-md",
          item.kind === "stage"
            ? "bg-primary/10 text-primary"
            : item.kind === "shift"
              ? "bg-chart-4/15 text-chart-4"
              : "bg-chart-2/15 text-chart-2",
        )}
      >
        {item.kind === "stage" ? (
          <FileStackIcon className="size-4" />
        ) : item.kind === "shift" ? (
          <ClockIcon className="size-4" />
        ) : (
          <ListTodoIcon className="size-4" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          {item.high && <FlameIcon className="text-destructive size-3.5 shrink-0" />}
          <span className="truncate">{item.title}</span>
        </span>
        <span className="text-muted-foreground block truncate text-xs">{item.sub}</span>
      </span>
      {item.kind === "stage" && !waiting && (
        <StageCountdown dueAt={item.dueAt} dueDate={item.last} status="in_progress" className="shrink-0" />
      )}
      <span className="flex shrink-0 flex-col items-end gap-1">
        {waiting && (
          <Badge variant="outline" className="text-[10px]">
            <HourglassIcon /> Waiting
          </Badge>
        )}
        {starts && <Badge variant="secondary">Starts</Badge>}
        {due && <Badge variant={waiting ? "outline" : "default"}>Due</Badge>}
      </span>
      <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" />
    </Link>
  );
}
