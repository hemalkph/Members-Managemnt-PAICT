export type GlassVariant = "bar" | "panel" | "pill" | "card";

// Written out in full so Tailwind finds the class names; the utilities live in globals.css.
const CLASS: Record<GlassVariant, string> = {
  bar: "glass-bar",
  panel: "glass-panel",
  pill: "glass-pill",
  card: "glass-card",
};

/** The utility class for one glass surface; `interactive` adds the hover sheen. */
export function glassClass(variant: GlassVariant, interactive = false): string {
  return interactive ? `${CLASS[variant]} glass-sheen` : CLASS[variant];
}
