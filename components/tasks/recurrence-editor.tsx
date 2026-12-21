"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Loader2Icon, PauseIcon, PlayIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteSeriesAction, runRecurringNowAction, setSeriesPausedAction } from "@/lib/actions/recurrence";
import { formatDate } from "@/lib/core/format";
import { nextOccurrences, ruleLabel, type RecurrenceRule } from "@/lib/tasks/recurrence";
import { cn } from "@/lib/utils";

const WEEKDAYS = [
  { n: 1, short: "Mon" },
  { n: 2, short: "Tue" },
  { n: 3, short: "Wed" },
  { n: 4, short: "Thu" },
  { n: 5, short: "Fri" },
  { n: 6, short: "Sat" },
  { n: 7, short: "Sun" },
];

/**
 * The repeat rule inside the task dialog, with the next three dates worked out
 * on the device as it is edited (the same rule the server uses to make them).
 */
export function RecurrenceEditor({
  rule,
  onChange,
  today,
  assigneeName,
}: {
  rule: RecurrenceRule;
  onChange: (rule: RecurrenceRule) => void;
  today: string;
  assigneeName: string | null;
}) {
  const set = (patch: Partial<RecurrenceRule>) => onChange({ ...rule, ...patch });
  const next = nextOccurrences(rule, today);
  const toggleDay = (n: number) =>
    set({ weekdays: rule.weekdays.includes(n) ? rule.weekdays.filter((d) => d !== n) : [...rule.weekdays, n] });

  return (
    <div className="grid gap-3 rounded-lg border p-3">
      <div className="flex gap-1.5" role="radiogroup" aria-label="How often">
        {(["weekly", "monthly"] as const).map((f) => (
          <Chip key={f} on={rule.frequency === f} onClick={() => set({ frequency: f })} role="radio">
            {f === "weekly" ? "Weekly" : "Monthly"}
          </Chip>
        ))}
      </div>

      {rule.frequency === "weekly" ? (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="On these days">
          {WEEKDAYS.map((d) => (
            <Chip key={d.n} on={rule.weekdays.includes(d.n)} onClick={() => toggleDay(d.n)}>
              {d.short}
            </Chip>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <Label htmlFor="repeat-day" className="shrink-0 font-normal">
            On day
          </Label>
          <Input
            id="repeat-day"
            type="number"
            inputMode="numeric"
            min={1}
            max={31}
            className="w-20 text-base tabular-nums sm:text-sm"
            value={rule.monthDay ?? ""}
            onChange={(e) => {
              const n = Number(e.target.value);
              set({ monthDay: Number.isInteger(n) && n >= 1 && n <= 31 ? n : null });
            }}
          />
          <span className="text-muted-foreground text-xs">of each month. Shorter months use their last day.</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="repeat-start" className="font-normal">
            Starts
          </Label>
          <Input
            id="repeat-start"
            type="date"
            min={today}
            className="text-base sm:text-sm"
            value={rule.startsOn}
            onChange={(e) => set({ startsOn: e.target.value || today })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="repeat-end" className="font-normal">
            Ends (optional)
          </Label>
          <Input
            id="repeat-end"
            type="date"
            min={rule.startsOn}
            className="text-base sm:text-sm"
            value={rule.endsOn ?? ""}
            onChange={(e) => set({ endsOn: e.target.value || null })}
          />
        </div>
      </div>

      <p className="text-muted-foreground text-xs" aria-live="polite">
        {next.length === 0
          ? "No dates. Pick the days it repeats on."
          : `Next: ${next.map((d) => formatDate(d)).join(", ")}${assigneeName ? ` · for ${assigneeName}` : ""}`}
      </p>
    </div>
  );
}

function Chip({
  on,
  onClick,
  role,
  children,
}: {
  on: boolean;
  onClick: () => void;
  role?: "radio";
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={role ? on : undefined}
      aria-pressed={role ? undefined : on}
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-xs transition-colors",
        on ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/60",
      )}
    >
      {children}
    </button>
  );
}

export type SeriesView = {
  id: string;
  title: string;
  assigneeName: string;
  rule: RecurrenceRule;
  paused: boolean;
  /** Tasks already made from it. */
  made: number;
  /** Days that could not be made, with why (the latest). */
  failed: number;
  lastError: string | null;
};

/** Tasks board rail: every repeating task, with pause, stop and a catch-up button. */
export function RecurringPanel({ series, today, readOnly }: { series: SeriesView[]; today: string; readOnly: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) toast.error(result.error);
      else toast.success(result.message);
      router.refresh();
    });

  if (series.length === 0) return null;
  return (
    <section aria-labelledby="repeating" className="bg-card space-y-3 rounded-2xl border p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <h2 id="repeating" className="text-base font-medium">
          Repeating
        </h2>
        {!readOnly && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground h-7 text-xs"
            disabled={pending}
            onClick={() => run(runRecurringNowAction)}
          >
            {pending ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />} Make due tasks
          </Button>
        )}
      </div>
      <ul className="space-y-3">
        {series.map((s) => {
          const next = s.paused ? [] : nextOccurrences(s.rule, today, 1);
          return (
            <li key={s.id} className="space-y-1">
              <p className="truncate text-sm" title={s.title}>
                {s.title}
              </p>
              <p className="text-muted-foreground text-xs">
                {ruleLabel(s.rule)} · {s.assigneeName}
              </p>
              <p className="text-muted-foreground text-xs tabular-nums">
                {s.paused ? "Paused" : next[0] ? `Next ${formatDate(next[0])}` : "Finished"} · {s.made} made
              </p>
              {s.failed > 0 && (
                <p className="text-destructive text-xs">
                  {s.failed} day{s.failed === 1 ? "" : "s"} not made. {s.lastError}
                </p>
              )}
              {!readOnly && (
                <div className="flex gap-1 pt-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground h-7 px-2 text-xs"
                    disabled={pending}
                    onClick={() => run(() => setSeriesPausedAction({ id: s.id, paused: !s.paused }))}
                  >
                    {s.paused ? <PlayIcon className="size-3.5" /> : <PauseIcon className="size-3.5" />}
                    {s.paused ? "Resume" : "Pause"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground hover:text-destructive h-7 px-2 text-xs"
                    disabled={pending}
                    onClick={() => run(() => deleteSeriesAction({ id: s.id }))}
                  >
                    <Trash2Icon className="size-3.5" /> Stop
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
