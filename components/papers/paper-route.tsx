"use client";

import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import { FileTextIcon } from "lucide-react";
import { Glass } from "@/components/fx/glass";
import { ProgressRing } from "@/components/fx/ring";
import { paperRoute, STAGE_LABEL, type StageStatus } from "@/lib/papers";
import type { PaperStageName } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";

export type RouteStop = {
  stage: PaperStageName;
  status: StageStatus;
  position: number;
  overdue?: boolean;
  ownerName?: string | null;
  /** Pre-formatted, e.g. "due Tue 9 Dec". */
  when?: string | null;
};

const firstName = (name?: string | null) => (name ?? "").split(" ")[0] || null;

/** The colour of one stage's bar: done, under way, late or still to come. */
function barClass(s: RouteStop) {
  if (s.status === "done") return "bg-emerald-500";
  if (s.status === "in_progress") return s.overdue ? "bg-destructive" : "bg-[#0868D8] dark:bg-sky-400";
  return "bg-slate-900/10 dark:bg-white/15";
}

/**
 * A paper's route on glass: a ring with how much is done, where the paper is now,
 * and every stage as a bar that fills in, with a paper marker on the live stage.
 */
export function PaperRoute({
  stops,
  status,
  examLine,
}: {
  stops: RouteStop[];
  status: "in_progress" | "done" | "cancelled";
  examLine?: string | null;
}) {
  const route = paperRoute(stops);
  const now = route.now.map((s) => STAGE_LABEL[s.stage]);
  const finished = status === "done" || route.done === route.total;
  const track = useRef<HTMLOListElement>(null);

  // On a narrow screen the track scrolls sideways: start it at the live stage, not stage 1.
  useEffect(() => {
    const el = track.current;
    const live = el?.querySelector<HTMLElement>('[aria-current="step"]');
    if (el && live && el.scrollWidth > el.clientWidth) {
      el.scrollLeft = live.offsetLeft - el.clientWidth / 2 + live.offsetWidth / 2;
    }
  }, []);
  const headline =
    status === "cancelled"
      ? "Cancelled"
      : finished
        ? "Finished. Every stage is done"
        : now.length > 0
          ? `Now at ${now.join(" and ")}`
          : "Waiting for the next stage";

  return (
    <Glass className="p-5 sm:p-6">
      <section aria-label="Where the paper is" className="space-y-5">
        <div className="flex items-center gap-4">
          <ProgressRing
            value={route.total ? route.done / route.total : 0}
            size={64}
            stroke={6}
            trackClassName="stroke-slate-900/10 dark:stroke-white/15"
            barClassName="stroke-emerald-500"
          >
            <span className="text-sm font-semibold tabular-nums">
              {route.done}/{route.total}
            </span>
          </ProgressRing>
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm text-slate-600 dark:text-white/70">Where the paper is</p>
            <p className="text-lg leading-snug font-semibold sm:text-xl">{headline}</p>
            <p className="text-sm text-slate-600 tabular-nums dark:text-white/70">
              {route.done} of {route.total} stages done{examLine ? <> · {examLine}</> : null}
            </p>
          </div>
        </div>

        <ol
          ref={track}
          className="relative grid snap-x auto-cols-[minmax(92px,1fr)] grid-flow-col gap-2 overflow-x-auto pt-1 pb-1 [mask-image:linear-gradient(to_right,transparent,black_12px,black_calc(100%-24px),transparent)] sm:[mask-image:none]"
        >
          {route.live.map((s, i) => {
            const active = s.status === "in_progress";
            return (
              <li
                key={s.stage}
                className="relative min-w-0 snap-center space-y-2"
                aria-current={active ? "step" : undefined}
              >
                {/* A row for the paper marker in every stage, so the track keeps one height and nothing is clipped. */}
                <span aria-hidden className="flex h-6 items-end">
                  {active && (
                    <motion.span
                      aria-hidden
                      initial={{ y: -10, opacity: 0, rotate: -20 }}
                      animate={{ y: 0, opacity: 1, rotate: -6 }}
                      transition={{ type: "spring", stiffness: 380, damping: 14, delay: 0.5 + i * 0.05 }}
                      className={cn(
                        "grid size-6 place-items-center rounded-lg text-white shadow-md ring-2 ring-white/70 dark:ring-white/25",
                        s.overdue ? "bg-destructive" : "bg-[#0868D8] dark:bg-sky-500",
                      )}
                    >
                      <FileTextIcon className="size-3.5" />
                    </motion.span>
                  )}
                </span>
                <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-slate-900/8 dark:bg-white/10">
                  <motion.span
                    className={cn("block h-full origin-left rounded-full", barClass(s))}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.45, delay: 0.1 + i * 0.06, ease: [0.16, 1, 0.3, 1] }}
                  />
                </span>
                <div className="space-y-0.5">
                  <p
                    className={cn("truncate text-xs", active ? "font-semibold" : "text-slate-600 dark:text-white/70")}
                    title={STAGE_LABEL[s.stage]}
                  >
                    <span className="font-mono tabular-nums">{i + 1}</span> {STAGE_LABEL[s.stage]}
                  </p>
                  <p
                    className={cn(
                      "truncate text-xs",
                      s.overdue && active ? "text-destructive" : "text-slate-500 dark:text-white/55",
                    )}
                  >
                    {s.status === "done"
                      ? (firstName(s.ownerName) ?? "Done")
                      : [firstName(s.ownerName), s.when].filter(Boolean).join(" · ") || "No owner"}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </Glass>
  );
}

/** One line for a list: the route as small bars and "Stage 3 of 10". */
export function PaperRouteLine({ stops, mine }: { stops: RouteStop[]; mine?: PaperStageName | null }) {
  const route = paperRoute(stops, mine);
  if (route.total === 0) return null;
  const mineNow = route.now.some((s) => s.stage === mine);
  const now = route.now.map((s) => STAGE_LABEL[s.stage]);
  const label = [
    route.place && mine
      ? `Stage ${route.place} of ${route.total} · ${STAGE_LABEL[mine]}`
      : `${route.done} of ${route.total} stages done`,
    // Only worth saying when the paper is somewhere else than this stage.
    !mineNow && now.length > 0 ? `paper now at ${now.length > 1 ? `${now[0]} +${now.length - 1}` : now[0]}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <span className="inline-flex min-w-0 items-center gap-2" title={label}>
      <span aria-hidden className="flex shrink-0 items-center gap-0.5">
        {route.live.map((s) => (
          <span
            key={s.stage}
            className={cn(
              "h-1 w-2.5 rounded-full",
              s.stage === mine && s.status !== "done"
                ? "bg-primary"
                : s.status === "done"
                  ? "bg-emerald-500"
                  : s.status === "in_progress"
                    ? "bg-foreground/30"
                    : "bg-foreground/10",
            )}
          />
        ))}
      </span>
      <span className="truncate tabular-nums">{label}</span>
    </span>
  );
}
