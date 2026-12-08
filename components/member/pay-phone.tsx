"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRightIcon, BadgeCheckIcon, BriefcaseIcon, CalendarClockIcon, FlameIcon } from "lucide-react";
import { PhoneMockup } from "@/components/phone-mockup";
import CountUp from "@/components/reactbits/count-up";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/progress";
import { createClient } from "@/lib/supabase/client";
import { formatLKR } from "@/lib/core/format";
import { cn } from "@/lib/utils";

export type PhoneDueItem = { id: string; title: string; dueLabel: string | null; overdue: boolean; high: boolean; href: string };
export type PhoneDoneItem = { id: string; title: string; amount: number };

type Props = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  month: string;
  monthName: string;
  /** Today's day in the pay period (11th = day 1; 0 before it starts) and how many days it has. */
  day: number;
  daysInMonth: number;
  /** Full fixed monthly salary, and how much of it is earned so far. */
  salary: number;
  salaryEarned: number;
  workApproved: number;
  workPending: number;
  doneCount: number;
  dueCount: number;
  overdueCount: number;
  due: PhoneDueItem[];
  done: PhoneDoneItem[];
  /** Without bank details the phone's last line asks for them. */
  hasBank: boolean;
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

/** Read/write the last total this member saw, so the counter starts from there. */
function storageKey(userId: string, month: string) {
  return `pay-phone:${userId}:${month}`;
}
function readSeen(key: string): number | null {
  try {
    const raw = window.localStorage.getItem(key);
    const n = raw === null ? null : Number(raw);
    return n !== null && Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}
function writeSeen(key: string, value: number) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Storage is optional.
  }
}

/**
 * A phone screen on the dashboard showing what the member will be paid this
 * month. The total counts up: fixed salary grows day by day, and each piece of
 * work an admin approves is added on top (live, without reloading the page).
 */
export function PayPhone(props: Props) {
  const {
    userId,
    name,
    avatarUrl,
    month,
    monthName,
    day,
    daysInMonth,
    salary,
    salaryEarned,
    workApproved,
    workPending,
    doneCount,
    dueCount,
    overdueCount,
    due,
    done,
    hasBank,
  } = props;
  const router = useRouter();
  const reduce = useReducedMotion();
  const total = Math.round((salaryEarned + workApproved) * 100) / 100;
  const key = storageKey(userId, month);

  // The total this member last saw (null on the first visit this month).
  const [seen] = useState(() => (typeof window === "undefined" ? null : readSeen(key)));
  // The counter starts there, so only new money "counts up" on a return visit.
  const [from] = useState(() => Math.min(seen ?? 0, total));
  // The total already celebrated with a "+Rs …" bubble.
  const [base, setBase] = useState(() => seen ?? total);
  const [gain, setGain] = useState<{ id: number; amount: number } | null>(null);
  if (total < base) setBase(total); // e.g. approved work was removed

  useEffect(() => {
    writeSeen(key, total);
    if (total - base < 0.01) return;
    // Let the counter start first, then show what was added.
    const timer = setTimeout(() => {
      setGain({ id: Date.now(), amount: total - base });
      setBase(total);
    }, 300);
    return () => clearTimeout(timer);
  }, [key, total, base]);

  useEffect(() => {
    if (!gain) return;
    const timer = setTimeout(() => setGain(null), 4000);
    return () => clearTimeout(timer);
  }, [gain]);

  // When an admin approves work, a notification arrives: refresh the numbers.
  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 400);
    };
    const channel = supabase
      .channel(`pay-phone:${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, refresh)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [userId, router]);

  const perDay = daysInMonth > 0 ? salary / daysInMonth : 0;
  const salaryPct = salary > 0 ? Math.round((salaryEarned / salary) * 100) : 0;
  const firstName = name.split(" ")[0] || name;

  const cheer =
    overdueCount > 0
      ? `Finish ${overdueCount} overdue task${overdueCount === 1 ? "" : "s"} first`
      : workPending > 0
        ? `${formatLKR(workPending)} more is waiting for review`
        : dueCount > 0
          ? `${dueCount} task${dueCount === 1 ? "" : "s"} to go, each approved piece adds to your pay`
          : doneCount > 0
            ? "All caught up this month"
            : "Log your first work this month to start earning";

  return (
    <PhoneMockup className="w-[300px]">
      <div data-lenis-prevent className="space-y-3 px-3.5 pt-1 pb-3">
        {/* Who */}
        <div className="flex items-center gap-2.5">
          <Avatar className="ring-primary/60 ring-offset-background size-10 ring-2 ring-offset-2">
            {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
            <AvatarFallback className="bg-primary/10 text-primary text-xs font-medium">{initials(name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate text-sm leading-tight font-medium">Hi, {firstName}</p>
            <p className="text-muted-foreground text-[11px]">{monthName}</p>
          </div>
          <span className="text-muted-foreground ml-auto flex items-center gap-1.5 text-[11px]">
            <span className="bg-success size-1.5 rounded-full" aria-hidden />
            Live
          </span>
        </div>

        {/* Pay */}
        {/* One brand blue with a small tone shift and a hairline highlight, the way the desk is drawn. */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-b from-[#0a74e6] to-[#0860c8] p-3.5 text-white shadow-[0_10px_24px_-14px_rgb(8_40_120/0.7),inset_0_1px_0_rgb(255_255_255/0.25)]">
          <p className="text-xs text-white/80">Your pay this month</p>
          <p className="mt-1 flex items-baseline gap-1 font-mono text-[26px] leading-none font-medium tabular-nums">
            <span className="font-sans text-sm text-white/80">Rs.</span>
            <CountUp key={key} from={from} to={total} decimals={2} duration={1.6} />
          </p>
          <AnimatePresence>
            {gain && (
              <motion.span
                key={gain.id}
                className="absolute top-3 right-3 rounded-full bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700 tabular-nums"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={reduce ? { duration: 0 } : { duration: 0.25, ease: "easeOut" }}
              >
                +{formatLKR(gain.amount)}
              </motion.span>
            )}
          </AnimatePresence>
          <p className="mt-1.5 text-[11px] text-white/80 tabular-nums">
            {day > 0 ? `Day ${day} of ${daysInMonth}` : "Pay starts on the 11th"}
            {workPending > 0 && <> · +{formatLKR(workPending)} in review</>}
          </p>

          <div className="mt-3 space-y-2 rounded-xl bg-white/12 p-2.5 text-[11px]">
            {salary > 0 && (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1 text-white/80">
                    <BriefcaseIcon className="size-3" /> Salary so far
                  </span>
                  <span className="font-mono font-medium tabular-nums">{formatLKR(salaryEarned)}</span>
                </div>
                <Progress
                  value={salaryPct}
                  aria-label={`Salary earned: ${salaryPct}%`}
                  className="h-1.5 bg-white/20"
                  indicatorClassName="bg-white"
                />
                <p className="text-[11px] text-white/70 tabular-nums">
                  +{formatLKR(perDay)} every day · {formatLKR(salary)} by the month end
                </p>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1 text-white/80">
                <BadgeCheckIcon className="size-3" /> Approved work
              </span>
              <span className="font-mono font-medium tabular-nums">{formatLKR(workApproved)}</span>
            </div>
          </div>
        </div>

        {/* Due / done counts */}
        <div className="grid grid-cols-2 gap-2">
          <div className="bg-muted/40 rounded-xl border p-2.5">
            <p className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
              <span className="bg-warning size-1.5 rounded-full" aria-hidden /> Due
            </p>
            <p className="mt-1 font-mono text-xl leading-none font-medium tabular-nums">
              <CountUp to={dueCount} />
            </p>
            <p className="text-muted-foreground mt-1 text-[11px]">
              {overdueCount > 0 ? <span className="text-destructive">{overdueCount} overdue</span> : "tasks to do"}
            </p>
          </div>
          <div className="bg-muted/40 rounded-xl border p-2.5">
            <p className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
              <span className="bg-success size-1.5 rounded-full" aria-hidden /> Done
            </p>
            <p className="mt-1 font-mono text-xl leading-none font-medium tabular-nums">
              <CountUp to={doneCount} />
            </p>
            <p className="text-muted-foreground mt-1 text-[11px]">approved this month</p>
          </div>
        </div>

        {/* Due work */}
        <section className="space-y-1.5">
          <h3 className="text-xs font-medium">Due work</h3>
          {due.length === 0 ? (
            <p className="text-muted-foreground rounded-lg border border-dashed p-2 text-center text-[11px]">No tasks waiting</p>
          ) : (
            <ul className="space-y-1.5">
              {due.map((t) => (
                <li key={t.id}>
                  <Link
                    href={t.href}
                    className="hover:bg-accent/60 block rounded-lg border p-2 transition-colors"
                  >
                    <p className="flex items-center gap-1 text-[11px] font-medium">
                      {t.high && <FlameIcon className="text-destructive/80 size-3 shrink-0" aria-label="High priority" />}
                      <span className="truncate">{t.title}</span>
                    </p>
                    {t.dueLabel && (
                      <p
                        className={cn(
                          "text-muted-foreground mt-0.5 flex items-center gap-1 text-[11px]",
                          t.overdue && "text-destructive",
                        )}
                      >
                        <CalendarClockIcon className="size-2.5" /> {t.dueLabel}
                      </p>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Done work */}
        <section className="space-y-1.5">
          <h3 className="text-xs font-medium">Done work</h3>
          {done.length === 0 ? (
            <p className="text-muted-foreground rounded-lg border border-dashed p-2 text-center text-[11px]">
              Nothing approved yet
            </p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {done.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 px-2 py-1.5 text-[11px]">
                  <span className="truncate">{s.title}</span>
                  {s.amount > 0 && (
                    <span className="text-success shrink-0 font-mono font-medium tabular-nums">
                      +{formatLKR(s.amount)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* One quiet line: the bank reminder until there are bank details, then a nudge. */}
        {hasBank ? (
          <p className="text-muted-foreground px-0.5 text-[11px] leading-snug">{cheer}</p>
        ) : (
          <Link
            href="/bank"
            className="hover:bg-accent/60 flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[11px] leading-snug transition-colors"
          >
            <span className="flex-1">Add your bank details so we can pay you</span>
            <ArrowRightIcon className="text-muted-foreground size-3.5 shrink-0" />
          </Link>
        )}
      </div>
    </PhoneMockup>
  );
}
