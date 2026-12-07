import { dateInColombo } from "@/lib/core/month";

export type WeekDay = {
  /** "YYYY-MM-DD" */
  date: string;
  /** "Mon" */
  label: string;
  /** Tasks finished that day. */
  done: number;
  /** Open tasks due that day. */
  due: number;
  today: boolean;
  past: boolean;
};

const DAY = 86_400_000;
const LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** The Monday-to-Sunday week holding `today`: what was finished and what is due each day. */
export function weekStrip(
  today: string,
  done: { completedAt: string | null }[],
  open: { dueDate: string | null }[],
): WeekDay[] {
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  const monday = shift(today, -dow);
  const doneDays = done.flatMap((t) => (t.completedAt ? [dateInColombo(t.completedAt)] : []));
  return LABELS.map((label, i) => {
    const date = shift(monday, i);
    return {
      date,
      label,
      done: doneDays.filter((d) => d === date).length,
      due: open.filter((t) => t.dueDate === date).length,
      today: date === today,
      past: date < today,
    };
  });
}

/**
 * Days in a row with at least one task finished, up to today. A day with
 * nothing finished yet today doesn't break it; yesterday's run still counts.
 */
export function streak(today: string, done: { completedAt: string | null }[]): number {
  const days = new Set(done.flatMap((t) => (t.completedAt ? [dateInColombo(t.completedAt)] : [])));
  let day = days.has(today) ? today : shift(today, -1);
  let n = 0;
  while (days.has(day)) {
    n++;
    day = shift(day, -1);
  }
  return n;
}
