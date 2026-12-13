"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUpRightIcon, LockIcon } from "lucide-react";
import { RelativeTime } from "@/components/21st/relative-time";
import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";
import { gradeFill, plural } from "@/components/marks/parts";
import { Button } from "@/components/ui/button";
import type { PaperMarking } from "@/lib/papers/marking";
import { cn } from "@/lib/utils";

/** Each hall keeps one colour, in the order of the halls. */
const HALL = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

function Bar({ value, color, className }: { value: number; color: string; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <div className={cn("bg-muted h-2 overflow-hidden rounded-full", className)}>
      <motion.div
        className="h-full origin-left rounded-full"
        style={{ background: color, width: `${value}%` }}
        initial={reduce ? false : { scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}

/** One ring per hall, outermost first, each filled as far as that hall is marked. */
function HallRings({ halls }: { halls: PaperMarking["halls"] }) {
  const reduce = useReducedMotion();
  const shown = halls.slice(0, 5);
  const size = 160;
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="size-40 shrink-0 -rotate-90"
      role="img"
      aria-label={shown.map((h) => `${h.name} ${h.done} of ${h.total}`).join(", ")}
    >
      {shown.map((h, i) => {
        const r = size / 2 - 6 - i * 13;
        const c = 2 * Math.PI * r;
        const to = c * (1 - pct(h.done, h.total) / 100);
        return (
          <g key={h.id ?? "none"}>
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={9} className="stroke-muted" />
            <motion.circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              strokeWidth={9}
              strokeLinecap="round"
              stroke={HALL[i % HALL.length]}
              strokeDasharray={c}
              initial={reduce ? false : { strokeDashoffset: c }}
              animate={{ strokeDashoffset: to }}
              transition={{ duration: 0.8, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
            />
          </g>
        );
      })}
    </svg>
  );
}

/** How the marking of this paper is going, hall by hall, and its results once marks are in. */
export function PaperMarkingCard({ m }: { m: PaperMarking }) {
  const graded = m.grades.reduce((a, g) => a + g.count, 0);
  return (
    <section aria-labelledby="marking-title" className="bg-card grid gap-6 rounded-2xl border p-5 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 id="marking-title" className="text-base font-medium">
            Marking
          </h2>
          <p className="text-muted-foreground text-sm">
            {m.part ? `${m.part} of ${m.exam}` : m.exam}
            {m.locked && (
              <span className="ml-2 inline-flex items-center gap-1">
                <LockIcon className="size-3.5" strokeWidth={1.5} /> Locked
              </span>
            )}
          </p>
        </div>
        <Button asChild variant="outline" className="h-11 md:h-9">
          <Link href={`/admin/marks?exam=${m.examId}`}>
            Open on Marks desk <ArrowUpRightIcon strokeWidth={1.5} />
          </Link>
        </Button>
      </header>

      {m.total === 0 ? (
        <p className="text-muted-foreground text-sm">
          No students are on {m.exam} yet. They are added as their papers arrive.
        </p>
      ) : (
        <>
          <div className="grid gap-3">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-4xl tabular-nums">
                <SlidingNumber number={m.done} />
              </span>
              <span className="text-muted-foreground">of {plural(m.total, "paper")} marked</span>
              {m.missing > 0 && <span className="text-muted-foreground text-sm">{m.missing} did not write</span>}
            </p>
            <Bar value={pct(m.done, m.total)} color="var(--primary)" className="h-2.5" />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="grid content-start gap-3">
              <h3 className="text-sm">By hall</h3>
              <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
                <HallRings halls={m.halls} />
                <ul className="grid w-full min-w-0 gap-3">
                  {m.halls.map((h, i) => (
                    <li key={h.id ?? "none"} className="grid gap-1.5">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            aria-hidden
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ background: HALL[i % HALL.length] }}
                          />
                          <span className="truncate">{h.name}</span>
                        </span>
                        <span className="text-muted-foreground shrink-0 font-mono tabular-nums">
                          {h.done} / {h.total}
                        </span>
                      </div>
                      <Bar value={pct(h.done, h.total)} color={HALL[i % HALL.length]} />
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="grid content-start gap-3">
              <h3 className="text-sm">Results so far</h3>
              {graded === 0 ? (
                <p className="text-muted-foreground text-sm">Results show once a student has every paper marked.</p>
              ) : (
                <>
                  <div
                    className="flex h-3 gap-0.5 overflow-hidden rounded-full"
                    role="img"
                    aria-label={m.grades.map((g) => `${g.grade} ${g.count}`).join(", ")}
                  >
                    {m.grades
                      .filter((g) => g.count > 0)
                      .map((g) => (
                        <div
                          key={g.grade}
                          className={cn("h-full first:rounded-l-full last:rounded-r-full", gradeFill(g.grade))}
                          style={{ flexGrow: g.count }}
                        />
                      ))}
                  </div>
                  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    {m.grades.map((g) => (
                      <li key={g.grade} className="flex items-center gap-1.5">
                        <span aria-hidden className={cn("size-2.5 rounded-full", gradeFill(g.grade))} />
                        {g.grade} <span className="text-muted-foreground font-mono tabular-nums">{g.count}</span>
                      </li>
                    ))}
                  </ul>
                  <dl className="grid grid-cols-3 gap-3">
                    {[
                      ["Average", m.average === null ? "" : m.average.toFixed(1)],
                      ["Pass rate", m.passRate === null ? "" : `${Math.round(m.passRate)}%`],
                      ["Highest", m.highest === null ? "" : String(m.highest)],
                    ].map(([label, value]) => (
                      <div key={label} className="grid gap-0.5">
                        <dt className="text-muted-foreground text-sm">{label}</dt>
                        <dd className="text-xl tabular-nums">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="text-muted-foreground text-sm">
                    {plural(m.complete, "student")} with every paper marked
                  </p>
                </>
              )}
            </div>
          </div>

          {m.waiting.length > 0 && (
            <div className="grid gap-2">
              <h3 className="text-sm">Given out, still waiting</h3>
              <ul className="flex flex-wrap gap-2">
                {m.waiting.map((w) => (
                  <li key={w.name} className="bg-muted/50 rounded-full px-3 py-1 text-sm">
                    {w.name} <span className="text-muted-foreground font-mono tabular-nums">{w.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {m.online.length > 0 && (
        <div className="grid gap-2">
          <h3 className="text-sm">
            Online answers <span className="text-muted-foreground font-mono tabular-nums">{m.online.length}</span>
          </h3>
          <ul className="divide-y overflow-hidden rounded-xl border">
            {m.online.slice(0, 50).map((a) => (
              <li key={`${a.sheetId}${a.partId}`}>
                <a
                  href={`/api/marks/answer/${a.sheetId}/${a.partId}?open`}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:bg-muted/50 focus-visible:ring-ring flex min-h-11 items-center gap-3 px-3 py-2 text-sm transition-colors outline-none focus-visible:ring-2"
                >
                  <span className="w-16 shrink-0 font-mono tabular-nums">{a.no ?? ""}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{a.name}</span>
                    {a.sentAt && (
                      <span className="text-muted-foreground block text-xs">
                        Sent <RelativeTime at={a.sentAt} />
                      </span>
                    )}
                  </span>
                  <span
                    className={cn("shrink-0 text-right tabular-nums", a.mark === "Waiting" && "text-muted-foreground")}
                  >
                    {a.mark}
                  </span>
                  <ArrowUpRightIcon
                    className="text-muted-foreground size-4 shrink-0"
                    strokeWidth={1.5}
                    aria-label="Open the answer"
                  />
                </a>
              </li>
            ))}
          </ul>
          {m.online.length > 50 && (
            <p className="text-muted-foreground text-sm">The newest 50 are shown. Every answer is on the Marks desk.</p>
          )}
        </div>
      )}
    </section>
  );
}

/** One quiet line for people without the Marks desk, and for the Papers list. */
export function MarkingLine({ total, done, locked }: { total: number; done: number; locked: boolean }) {
  if (!total) return <span className="text-muted-foreground">On the Marks desk, no students yet</span>;
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span className="text-muted-foreground shrink-0">
        {locked ? "Results ready" : done === total ? "Marked" : `Marking ${done} of ${total}`}
      </span>
      <span className="bg-muted h-1.5 w-20 overflow-hidden rounded-full" aria-hidden>
        <span className="bg-primary block h-full rounded-full" style={{ width: `${pct(done, total)}%` }} />
      </span>
    </span>
  );
}
