"use client";

import { useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon, TriangleAlertIcon } from "lucide-react";
import { AgendaRow } from "@/components/agenda/agenda-list";
import { CalendarGrid } from "@/components/21st/calendar-grid";
import { SlidingTabs } from "@/components/fx/sliding-tabs";
import SpotlightCard from "@/components/reactbits/spotlight-card";
import { Button } from "@/components/ui/button";
import { isOverdue, itemsOn, type AgendaItem, type WeekView } from "@/lib/agenda/build";
import { formatDay } from "@/lib/core/format";
import { addDays } from "@/lib/papers";
import { cn } from "@/lib/utils";


const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });
const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const AGENDA_DAYS = 60;

const dayName = (day: string, today: string) =>
  day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : WEEKDAY.format(new Date(`${day}T00:00:00Z`));
const shiftMonth = (month: string, n: number) => {
  const d = new Date(Date.parse(`${month}-01T00:00:00Z`));
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};

/**
 * My week in three views. Everything is loaded once, so switching views and months
 * never waits on the server. The view is kept in the URL.
 */
export function WeekViews({
  items,
  today,
  away,
  initialView,
}: {
  items: AgendaItem[];
  today: string;
  /** The member's days off, "YYYY-MM-DD". */
  away: string[];
  initialView: WeekView;
}) {
  const [view, setView] = useState<WeekView>(initialView);
  const awaySet = new Set(away);
  const overdue = items.filter((i) => isOverdue(i, today));
  const undated = items.filter((i) => !i.first);
  // Week view: the next few items after its seven days.
  const weekEnd = addDays(today, 6);
  const later =
    view === "week"
      ? items
          .filter((i) => i.first && i.first > weekEnd)
          .sort((a, b) => a.first!.localeCompare(b.first!))
          .slice(0, 6)
      : [];

  const choose = (next: WeekView) => {
    setView(next);
    const url = new URL(window.location.href);
    if (next === "week") url.searchParams.delete("view");
    else url.searchParams.set("view", next);
    window.history.replaceState(null, "", url);
  };

  return (
    <div className="space-y-6">
      <SlidingTabs
        aria-label="Calendar view"
        value={view}
        tabs={[
          { key: "agenda", label: "Agenda", onSelect: () => choose("agenda") },
          { key: "week", label: "Week", onSelect: () => choose("week") },
          { key: "month", label: "Month", onSelect: () => choose("month") },
        ]}
      />

      {overdue.length > 0 && (
        <SpotlightCard className="border-destructive/40 bg-destructive/5 space-y-2 p-4">
          <p className="text-destructive flex items-center gap-1.5 text-sm font-semibold">
            <TriangleAlertIcon className="size-4" /> Overdue – do these first
          </p>
          <div className="grid gap-2">
            {overdue.map((i) => (
              <AgendaRow key={i.key} item={i} />
            ))}
          </div>
        </SpotlightCard>
      )}

      {view === "week" && <WeekList items={items} today={today} away={awaySet} />}
      {view === "agenda" && <AgendaList items={items} today={today} />}
      {view === "month" && <MonthView items={items} today={today} away={awaySet} />}

      {(later.length > 0 || undated.length > 0) && (
        <div className="grid gap-4 sm:grid-cols-2">
          {later.length > 0 && <Group label="Later" items={later} />}
          {undated.length > 0 && <Group label="No date" items={undated} />}
        </div>
      )}
    </div>
  );
}

function Group({ label, items }: { label: string; items: AgendaItem[] }) {
  return (
    <div className="space-y-2">
      <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">{label}</p>
      {items.map((i) => (
        <AgendaRow key={i.key} item={i} />
      ))}
    </div>
  );
}

/** The seven days from today, as the page has always shown them. */
function WeekList({ items, today, away }: { items: AgendaItem[]; today: string; away: Set<string> }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  return (
    <ol className="space-y-3">
      {days.map((day, idx) => {
        const dayItems = itemsOn(items, day, today);
        return (
          <li
            key={day}
            className={cn(
              "grid gap-3 rounded-xl border p-3 sm:grid-cols-[110px_minmax(0,1fr)] sm:p-4",
              idx === 0 && "border-primary/50 bg-primary/5",
            )}
          >
            <div className="flex items-baseline gap-2 sm:block">
              <p className={cn("font-semibold", idx === 0 && "text-primary")}>{dayName(day, today)}</p>
              <p className="text-muted-foreground text-xs">{formatDay(day)}</p>
            </div>
            {dayItems.length === 0 ? (
              <p className="text-muted-foreground self-center text-sm">{away.has(day) ? "Day off" : "Free"}</p>
            ) : (
              <div className="grid min-w-0 gap-2">
                {dayItems.map((i) => (
                  <AgendaRow key={i.key} item={i} day={day} />
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Only the days that have work, for the next 60 days. */
function AgendaList({ items, today }: { items: AgendaItem[]; today: string }) {
  const days = Array.from({ length: AGENDA_DAYS }, (_, i) => addDays(today, i))
    .map((day) => ({ day, items: itemsOn(items, day, today) }))
    .filter((d) => d.items.length > 0);
  if (days.length === 0) return <p className="text-muted-foreground text-sm">Nothing dated in the next {AGENDA_DAYS} days</p>;
  return (
    <ol className="space-y-4">
      {days.map(({ day, items: dayItems }) => (
        <li key={day} className="grid gap-2 sm:grid-cols-[110px_minmax(0,1fr)] sm:gap-3">
          <div className="flex items-baseline gap-2 sm:block sm:pt-2.5">
            <p className={cn("text-sm font-medium", day === today && "text-primary")}>{dayName(day, today)}</p>
            <p className="text-muted-foreground text-xs">{formatDay(day)}</p>
          </div>
          <div className="grid min-w-0 gap-2">
            {dayItems.map((i) => (
              <AgendaRow key={i.key} item={i} day={day} />
            ))}
          </div>
        </li>
      ))}
    </ol>
  );
}

function MonthView({ items, today, away }: { items: AgendaItem[]; today: string; away: Set<string> }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState<string | null>(today);
  const chosen = selected ? itemsOn(items, selected, today) : [];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">{MONTH.format(new Date(`${month}-01T00:00:00Z`))}</p>
        <div className="flex gap-1">
          <Button variant="outline" size="icon" className="size-8" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeftIcon />
          </Button>
          <Button variant="outline" size="icon" className="size-8" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRightIcon />
          </Button>
        </div>
      </div>
      <CalendarGrid
        month={month}
        today={today}
        selected={selected}
        onSelect={setSelected}
        renderDay={(day) => {
          const dayItems = itemsOn(items, day, today);
          return (
            <>
              {/* Phones: one dot per item. Wider screens: the first two titles. */}
              <span className="flex flex-wrap gap-1 sm:hidden">
                {dayItems.slice(0, 4).map((i) => (
                  <span key={i.key} className={cn("size-1.5 rounded-full", i.kind === "stage" ? "bg-primary" : i.kind === "shift" ? "bg-chart-4" : "bg-chart-2")} />
                ))}
              </span>
              <span className="hidden min-w-0 space-y-0.5 sm:block">
                {dayItems.slice(0, 2).map((i) => (
                  <span key={i.key} className="bg-muted block truncate rounded px-1.5 py-0.5 text-[11px]">
                    {i.title}
                  </span>
                ))}
                {dayItems.length > 2 && (
                  <span className="text-muted-foreground block px-1.5 text-[11px]">{dayItems.length - 2} more</span>
                )}
              </span>
              {dayItems.length === 0 && away.has(day) && (
                <span className="text-muted-foreground hidden text-[11px] sm:block">Day off</span>
              )}
            </>
          );
        }}
      />
      {selected && (
        <div className="space-y-2">
          <p className="text-sm font-medium">
            {dayName(selected, today)} <span className="text-muted-foreground font-normal">· {formatDay(selected)}</span>
          </p>
          {chosen.length === 0 ? (
            <p className="text-muted-foreground text-sm">{away.has(selected) ? "Day off" : "Nothing planned"}</p>
          ) : (
            chosen.map((i) => <AgendaRow key={i.key} item={i} day={selected} />)
          )}
        </div>
      )}
    </div>
  );
}
