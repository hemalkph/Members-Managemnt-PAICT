"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckIcon } from "lucide-react";
import { toast } from "sonner";
import { StampHost, stamp } from "@/components/fx/stamp";
import { StatusDot } from "@/components/fx/status-dot";
import { SwipeRow } from "@/components/reactbits/swipe-row";
import { Button } from "@/components/ui/button";
import { setTaskStatusAction } from "@/lib/actions/tasks";
import { CoverAsks } from "@/components/agenda/cover-asks";
import { groupMyDay, type AgendaItem } from "@/lib/agenda/build";
import type { CoverAsk } from "@/lib/sessions/queries";
import { CATEGORY_LABEL, type MyIssue } from "@/lib/work/issues";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

const NO_DATE_SHOWN = 3;

/** Dashboard: what the member does today, from the same records as My week. */
export function MyDay({
  items,
  today,
  dateLabel,
  issues = [],
  coverAsks = [],
}: {
  items: AgendaItem[];
  today: string;
  dateLabel: string;
  /** Open blockers and corrections I raised or must act on. */
  issues?: MyIssue[];
  /** Duties someone on leave asked me to cover. */
  coverAsks?: CoverAsk[];
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Rows marked done leave at once; the server's answer keeps them gone or brings them back.
  const [finished, finish] = useOptimistic(new Set<string>(), (set, id: string) => new Set(set).add(id));
  const day = groupMyDay(
    items.filter((i) => !finished.has(i.key)),
    today,
  );

  const markDone = (item: AgendaItem) =>
    startTransition(async () => {
      finish(item.key);
      try {
        const result = await setTaskStatusAction({ id: item.id, status: "done" });
        if (!result.ok) {
          toast.error(result.error, { description: item.title });
          return;
        }
        stamp("Done", item.title.length > 28 ? undefined : item.title);
        router.refresh();
      } catch {
        toast.error("Could not reach the server. Try again.", { description: item.title });
      }
    });

  const groups = [
    { key: "overdue", label: "Overdue", items: day.overdue, tone: "destructive" as const },
    { key: "today", label: "Today", items: day.today, tone: "muted" as const },
    { key: "fix", label: "Sent back to fix", items: day.fix, tone: "warning" as const },
    { key: "returned", label: "Work sent back from review", items: day.returned, tone: "warning" as const },
    { key: "undated", label: "No date", items: day.undated.slice(0, NO_DATE_SHOWN), tone: "muted" as const },
  ].filter((g) => g.items.length > 0);
  const moreUndated = day.undated.length - NO_DATE_SHOWN;

  return (
    <section aria-labelledby="my-day" className="space-y-3">
      <StampHost />
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="my-day" className="text-sm font-medium">
          My day <span className="text-muted-foreground font-normal">· {dateLabel}</span>
        </h2>
        <Link href="/week" className="text-muted-foreground hover:text-foreground text-xs">
          My week
        </Link>
      </div>

      {groups.length === 0 && issues.length === 0 && coverAsks.length === 0 ? (
        <p className="bg-card text-muted-foreground rounded-xl border px-4 py-3 text-sm">
          Nothing due today. Upcoming work is on{" "}
          <Link href="/week" className="text-foreground underline underline-offset-2">
            My week
          </Link>
        </p>
      ) : (
        <div className="bg-card divide-y rounded-xl border">
          {coverAsks.length > 0 && <CoverAsks asks={coverAsks} />}
          {groups.map((g) => (
            <div key={g.key} className="py-1">
              <p className={cn("px-4 pt-2 pb-1 text-xs", g.key === "overdue" ? "text-destructive" : "text-muted-foreground")}>
                {g.label}
              </p>
              <ul>
                <AnimatePresence initial={false}>
                  {g.items.map((item) => (
                    <motion.li
                      key={item.key}
                      layout="position"
                      exit={{ opacity: 0, height: 0, transition: tween("move") }}
                      className="overflow-hidden"
                    >
                      <DayRow item={item} tone={g.tone} onDone={() => markDone(item)} />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
              {g.key === "undated" && moreUndated > 0 && (
                <Link href="/week" className="text-muted-foreground hover:text-foreground block px-4 pb-2 text-xs">
                  {moreUndated} more with no date
                </Link>
              )}
            </div>
          ))}
          {issues.length > 0 && (
            <div className="py-1">
              <p className="text-muted-foreground px-4 pt-2 pb-1 text-xs">Blockers and corrections</p>
              <ul>
                {issues.map((i) => (
                  <li key={i.id}>
                    <Link href={i.href} className="hover:bg-muted/40 flex min-h-12 items-center gap-3 px-4 py-1.5 transition-colors">
                      <StatusDot tone={i.raisedByMe ? "muted" : "warning"} label="" className="gap-0" />
                      <span className="min-w-0 flex-1 py-1">
                        <span className="block truncate text-sm">{i.title}</span>
                        <span className="text-muted-foreground block truncate text-xs">
                          {i.kind === "blocker" ? "Blocked" : "Correction"} · {CATEGORY_LABEL[i.category]} ·{" "}
                          {i.raisedByMe
                            ? i.state === "acknowledged"
                              ? "they've seen it"
                              : "waiting for them"
                            : "for you to sort out"}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function DayRow({
  item,
  tone,
  onDone,
}: {
  item: AgendaItem;
  tone: "destructive" | "warning" | "muted";
  onDone: () => void;
}) {
  const row = (
    <div className="flex min-h-12 items-center gap-3 px-4 py-1.5">
      <StatusDot tone={tone} label="" className="gap-0" />
      <Link href={item.href} className="min-w-0 flex-1 py-1 hover:underline hover:underline-offset-2">
        <span className="block truncate text-sm">{item.title}</span>
        <span className="text-muted-foreground block truncate text-xs">
          {item.state === "waiting" ? "Waiting on the stage before" : item.sub}
        </span>
      </Link>
      {item.high && <span className="text-muted-foreground text-xs">High</span>}
      {item.canFinish && (
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-foreground size-8 shrink-0"
          aria-label={`Mark ${item.title} done`}
          onClick={onDone}
        >
          <CheckIcon />
        </Button>
      )}
    </div>
  );
  return item.canFinish ? <SwipeRow actions={[{ label: "Done", icon: CheckIcon, onSelect: onDone }]}>{row}</SwipeRow> : row;
}
