/** One way of drawing charts: muted mono axes on a faint grid, one blue thing, greys for the rest. */
export const AXIS_TICK = { fontSize: 11, fill: "var(--muted-foreground)", fontFamily: "var(--font-mono)" };
export const GRID = { vertical: false, stroke: "var(--border)", strokeOpacity: 0.6 } as const;
export const ACCENT = "var(--primary)";
export const NEUTRAL = "color-mix(in oklch, var(--muted-foreground) 35%, transparent)";
export const CAP = "color-mix(in oklch, var(--muted-foreground) 15%, transparent)";
export const TOOLTIP_CLASS = "bg-popover text-popover-foreground rounded-lg border px-3 py-2 text-xs shadow-sm";
