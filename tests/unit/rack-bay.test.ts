import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TooltipProvider } from "@/components/animate-ui/components/radix/tooltip";
import { RackBay, bayPropsEqual } from "@/components/tutes/rack/rack-bay";
import type { TuteStockRow } from "@/lib/supabase/database.types";
import { rackKeyIgnored } from "@/lib/tutes/rack";

const row = (o: Partial<TuteStockRow> = {}): TuteStockRow => ({
  tute_id: "t1",
  code: "T1",
  name: "Theory",
  is_active: true,
  pages: null,
  print_batch: 50,
  reorder_level: null,
  paper_id: null,
  paper_ready: false,
  on_hand: 120,
  in_print: 0,
  open_jobs: 0,
  need_this: 40,
  given_this: 0,
  need_next: 10,
  need_after: 0,
  safety: 0,
  loss_extra: 0,
  print_now: 0,
  lead_days: 0,
  print_by: null,
  status: "ok",
  classes: [],
  classes_next: [],
  ...o,
});
const props = (o: Partial<Parameters<typeof RackBay>[0]> = {}) => ({
  row: row(),
  held: 0,
  coverUrl: null,
  selected: false,
  delay: null,
  layoutOn: false,
  height: 120,
  onSelect: () => {},
  ...o,
});
const html = (o = {}) => renderToStaticMarkup(createElement(TooltipProvider, null, createElement(RackBay, props(o))));

describe("RackBay", () => {
  it("lifts only when motion is allowed (Tailwind 4 lifts with the translate property, not transform)", () => {
    const h = html({ selected: true });
    expect(h).toContain("motion-safe:group-hover:-translate-y-1.5");
    expect(h).not.toMatch(
      /(?<!motion-safe:)(?<!motion-safe:group-hover:)(?<!motion-safe:group-focus-visible:)-translate-y-1\.5/,
    );
  });

  it("shows keyboard focus on the bin tag, not only through the lift", () => {
    expect(html()).toContain("group-focus-visible:ring-2");
  });

  it("keeps clear of the sticky header and toolbar when scrolled into view", () => {
    expect(html()).toMatch(/scroll-mt-\[?\d/);
  });

  it("renders the same tree on the server as on a hover device, so hydration does not remount it", () => {
    // The tooltip trigger marks the button with data-state; a bare button would mean a different root.
    expect(html()).toMatch(/<button[^>]*data-state="closed"/);
  });
});

describe("bayPropsEqual", () => {
  it("skips a re-render when a refresh rebuilds an unchanged row", () => {
    const a = props();
    expect(bayPropsEqual(a, { ...a, row: { ...a.row, classes: [] } })).toBe(true);
  });
  it("re-renders when a drawn field or a prop changes", () => {
    const a = props();
    expect(bayPropsEqual(a, { ...a, row: { ...a.row, on_hand: 95 } })).toBe(false);
    expect(bayPropsEqual(a, { ...a, row: { ...a.row, print_by: "2026-12-15" } })).toBe(false);
    expect(bayPropsEqual(a, { ...a, selected: true })).toBe(false);
    expect(bayPropsEqual(a, { ...a, held: 5 })).toBe(false);
  });
});

describe("rackKeyIgnored", () => {
  const target = (inside: boolean) => ({ closest: () => (inside ? {} : null) }) as unknown as EventTarget;
  it("ignores keys a menu or another control already handled", () => {
    expect(rackKeyIgnored({ defaultPrevented: true, target: target(false) })).toBe(true);
  });
  it("ignores keys typed in a field or a switch", () => {
    expect(rackKeyIgnored({ defaultPrevented: false, target: target(true) })).toBe(true);
  });
  it("takes keys aimed at the page", () => {
    expect(rackKeyIgnored({ defaultPrevented: false, target: target(false) })).toBe(false);
    expect(rackKeyIgnored({ defaultPrevented: false, target: null })).toBe(false);
  });
});
