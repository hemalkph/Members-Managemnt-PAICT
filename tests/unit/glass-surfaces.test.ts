import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (f: string) => readFileSync(f, "utf8");

// The floating layer, and the glass each surface uses.
const surfaces: [string, string][] = [
  ["app/(app)/layout.tsx", "glass-bar"],
  ["components/ui/sheet.tsx", "glass-panel"],
  ["components/ui/dialog.tsx", "glass-panel"],
  ["components/ui/popover.tsx", "glass-panel"],
  ["components/ui/dropdown-menu.tsx", "glass-panel"],
  ["components/ui/select.tsx", "glass-panel"],
  ["components/ui/tooltip.tsx", "glass-panel"],
  ["components/ui/chart.tsx", "glass-panel"],
  ["components/ui/sonner.tsx", "glass-pill"],
  ["components/fx/dock.tsx", "glassClass(\"pill\")"],
  ["components/fx/sliding-tabs.tsx", "glass-pill"],
  ["components/app-sidebar.tsx", "glass-pill"],
  ["components/admin/review-table.tsx", "glass-bar"],
  ["components/class-desk/inspector.tsx", "glass-panel"],
  ["components/animate-ui/components/radix/dialog.tsx", "glass-panel"],
  ["components/animate-ui/components/radix/popover.tsx", "glass-panel"],
  ["components/animate-ui/components/radix/drawer.tsx", "glass-panel"],
  ["components/ui/context-menu.tsx", "glass-panel"],
  ["components/student-details/workspace.tsx", "glass-bar"],
  ["components/marks/top-bar.tsx", "glass-bar"],
  ["components/21st/selection-dock.tsx", "glass-pill"],
];

describe("glass on the floating layer", () => {
  it.each(surfaces)("%s uses %s", (file, cls) => {
    expect(read(file)).toContain(cls);
  });

  // Glass on rows and cards that scroll would make phones stutter.
  it.each(["components/admin/review-table.tsx", "components/student-details/workspace.tsx"])("%s rows stay solid", (file) => {
    const rows = read(file).split("\n").filter((l) => l.includes("TableRow"));
    for (const l of rows) expect(l).not.toMatch(/glass-|backdrop-blur/);
  });

  it.each(["components/admin/review-cards.tsx", "components/ui/table.tsx", "components/ui/card.tsx", "components/student-details/cohort-strip.tsx", "components/marks/grid-row.tsx", "components/reactbits/swipe-row.tsx"])(
    "%s stays solid",
    (file) => {
      expect(read(file)).not.toMatch(/glass-|backdrop-blur/);
    },
  );
});
