// Colombo has no daylight saving, so a fixed +05:30 offset is exact.

const CLOCK = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Colombo",
});

/** "08:30" in Colombo. */
export const clock = (iso: string) => CLOCK.format(new Date(iso));

/** "08:30–11:00". */
export const clockRange = (from: string, to: string) => `${clock(from)}–${clock(to)}`;

/** A Colombo day and "HH:MM" as an instant. */
export const colomboInstant = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`).toISOString();

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const SHIFT_KIND_LABEL = {
  class: "Class",
  invigilation: "Invigilation",
  marking: "Marking",
  office: "Office",
  meeting: "Meeting",
} as const;
