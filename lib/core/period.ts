import { periodDays } from "@/lib/core/month";

export type PeriodRuler = {
  firstLabel: string;
  lastLabel: string;
  /** 1 on the 11th; 0 before the month starts; `days` once it has ended. */
  day: number;
  days: number;
  /** Share of the pay month that has passed, 0–100. */
  pct: number;
  state: "before" | "running" | "ended";
};

const dayNo = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
const label = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Where today sits in a pay month (11th to 10th), for the ruler under page titles. */
export function periodRuler(month: string, todayIso: string): PeriodRuler {
  const { first, last } = periodDays(month);
  const days = dayNo(last) - dayNo(first) + 1;
  const elapsed = dayNo(todayIso) - dayNo(first) + 1;
  const state = elapsed < 1 ? "before" : elapsed > days ? "ended" : "running";
  const day = Math.min(Math.max(elapsed, 0), days);
  return {
    firstLabel: label(first),
    lastLabel: label(last),
    day,
    days,
    pct: Math.round((day / days) * 100),
    state,
  };
}

/** One entry per day of a pay month, for the day ticks on the ruler. `newMonth` names the month on its 1st. */
export function periodTicks(month: string): { label: string; newMonth: string | null }[] {
  const { first, last } = periodDays(month);
  const days = dayNo(last) - dayNo(first) + 1;
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(Date.parse(`${first}T00:00:00Z`) + i * 86_400_000);
    const iso = d.toISOString().slice(0, 10);
    return {
      label: label(iso),
      newMonth: d.getUTCDate() === 1 ? d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }) : null,
    };
  });
}
