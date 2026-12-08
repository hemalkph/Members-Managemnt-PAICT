/**
 * One set of motion values for the class desk pages (Classes, Tute stock, Fee reminders).
 * Motion shows what just happened, so it stays short and never bounces.
 */

/** Ease-out: quick to start, soft to stop. */
export const EASE = [0.16, 1, 0.3, 1] as const;

/** Seconds. quick: a press or tick. move: rows, popovers, tabs. sheet: panels and count mode. */
export const DURATION = { quick: 0.12, move: 0.22, sheet: 0.3, number: 0.6, chart: 0.7 } as const;

export function tween(d: keyof typeof DURATION, delay = 0) {
  return { duration: DURATION[d], ease: EASE, delay };
}

/** The one page entrance: header, band, list, 40 ms apart, three steps at most. */
export function enterDelay(step: number): number {
  return Math.min(Math.max(step, 0), 2) * 0.04;
}

/** Above this many rows a list stops animating its layout (it drops frames on phones). */
export const LAYOUT_ROW_LIMIT = 50;

/** Above this many rows, rows off screen skip drawing (content-visibility). */
export const WINDOW_ROW_LIMIT = 150;

export function rowLayoutAllowed(rows: number): boolean {
  return rows <= LAYOUT_ROW_LIMIT;
}
