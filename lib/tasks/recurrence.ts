/**
 * Repeating tasks: which days a rule falls on. Must agree with the database's
 * task_series_days(), which makes the tasks; the dialog's preview uses this.
 */
export type RecurrenceRule = {
  frequency: "weekly" | "monthly";
  /** ISO weekdays: 1 Monday … 7 Sunday. */
  weekdays: number[];
  /** 1–31. On the 29th to 31st, shorter months use their last day. */
  monthDay: number | null;
  startsOn: string;
  endsOn: string | null;
};

const DAY = 86_400_000;
const toTime = (d: string) => Date.parse(`${d}T00:00:00Z`);
const toDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Whether the rule falls on this day (ignoring the start and end). */
function fallsOn(rule: RecurrenceRule, t: number): boolean {
  const date = new Date(t);
  if (rule.frequency === "weekly") return rule.weekdays.includes(date.getUTCDay() || 7);
  if (!rule.monthDay) return false;
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  return date.getUTCDate() === Math.min(rule.monthDay, last);
}

/** The days between from and to (both included) the rule falls on, within its start and end. */
export function occurrenceDays(rule: RecurrenceRule, from: string, to: string): string[] {
  const start = Math.max(toTime(from), toTime(rule.startsOn));
  const end = Math.min(toTime(to), rule.endsOn ? toTime(rule.endsOn) : Infinity);
  const days: string[] = [];
  // shortcut: scans day by day, fine for the year or so a preview looks at.
  for (let t = start; t <= end; t += DAY) if (fallsOn(rule, t)) days.push(toDay(t));
  return days;
}

/** The next few days from today, looking at most a year ahead. */
export function nextOccurrences(rule: RecurrenceRule, today: string, count = 3): string[] {
  return occurrenceDays(rule, today, toDay(toTime(today) + 366 * DAY)).slice(0, count);
}

const WEEKDAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

/** "Every Mon and Thu", "Every day", "Monthly on the 31st". */
export function ruleLabel(rule: Pick<RecurrenceRule, "frequency" | "weekdays" | "monthDay">): string {
  if (rule.frequency === "monthly") return rule.monthDay ? `Monthly on the ${ordinal(rule.monthDay)}` : "Monthly";
  const days = [...rule.weekdays].sort((a, b) => a - b);
  if (days.length === 7) return "Every day";
  if (days.join() === "1,2,3,4,5") return "Every weekday";
  const names = days.map((d) => WEEKDAY[d - 1]);
  return `Every ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]}`;
}
