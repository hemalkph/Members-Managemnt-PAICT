import type { TuteStockRow } from "@/lib/supabase/database.types";
import { inferTuteKind, type TuteBookletKind } from "@/lib/tutes/helpers";

/** How the rack sorts booklets onto shelves. The list always uses "status". */
export type RackGroupBy = "status" | "type" | "class" | "place";

/** Where a booklet stands in the store room: a shelf label and, optionally, its bay on that shelf. */
export type RackPlace = { shelf: string; slot: number | null };

export type RackShelfData = { key: string; title: string; dotClass?: string; rows: TuteStockRow[] };

const STATUS_SHELVES: { key: string; title: string; dotClass: string; has: (r: TuteStockRow) => boolean }[] = [
  {
    key: "urgent",
    title: "Needs print or restock",
    dotClass: "bg-destructive",
    has: (r) => r.status === "out" || r.status === "low",
  },
  {
    key: "uncounted",
    title: "Waiting for shelf count",
    dotClass: "bg-muted-foreground/60",
    has: (r) => r.status === "not_counted",
  },
  { key: "ready", title: "Ready on shelf", dotClass: "bg-success", has: (r) => r.status === "ok" },
];

const TYPE_SHELVES: { key: TuteBookletKind; title: string }[] = [
  { key: "paper", title: "Paper packs" },
  { key: "tute", title: "Tutes" },
  { key: "note", title: "Short notes" },
  { key: "book", title: "Question books" },
];

const byTitle = (a: RackShelfData, b: RackShelfData) => a.title.localeCompare(b.title, undefined, { numeric: true });

/**
 * Sorts booklets onto shelves. Not scheduled booklets always go to `storage`, the last shelf,
 * so every grouping keeps the same collapsed storage shelf. Empty shelves are left out.
 */
export function rackShelves(
  rows: TuteStockRow[],
  groupBy: RackGroupBy,
  places: Record<string, RackPlace> = {},
): { shelves: RackShelfData[]; storage: TuteStockRow[] } {
  const placedUnscheduled = groupBy === "place" ? (r: TuteStockRow) => Boolean(places[r.tute_id]?.shelf) : () => false;
  const storage = rows.filter((r) => r.status === "not_scheduled" && !placedUnscheduled(r));
  const active = rows.filter((r) => r.status !== "not_scheduled" || placedUnscheduled(r));
  let shelves: RackShelfData[];

  if (groupBy === "status") {
    shelves = STATUS_SHELVES.map(({ key, title, dotClass, has }) => ({
      key,
      title,
      dotClass,
      rows: active.filter(has),
    }));
  } else if (groupBy === "type") {
    const kinds = active.map((r) => inferTuteKind(r.name, r.code));
    shelves = TYPE_SHELVES.map(({ key, title }) => ({ key, title, rows: active.filter((_, i) => kinds[i] === key) }));
  } else if (groupBy === "place") {
    const byShelf = new Map<string, RackShelfData>();
    const unplaced: TuteStockRow[] = [];
    for (const r of active) {
      const label = places[r.tute_id]?.shelf;
      if (!label) unplaced.push(r);
      else {
        const shelf = byShelf.get(label) ?? { key: `place:${label}`, title: `Shelf ${label}`, rows: [] };
        shelf.rows.push(r);
        byShelf.set(label, shelf);
      }
    }
    // Bays in slot order (a booklet with no bay goes after the numbered ones), then by name.
    const slot = (r: TuteStockRow) => places[r.tute_id]?.slot ?? Infinity;
    for (const shelf of byShelf.values()) {
      shelf.rows.sort((a, b) => slot(a) - slot(b) || a.name.localeCompare(b.name, undefined, { numeric: true }));
    }
    shelves = [
      ...[...byShelf.values()].sort(byTitle),
      { key: "unplaced", title: "No shelf place yet", rows: unplaced },
    ];
  } else {
    const byClass = new Map<string, RackShelfData>();
    const several: TuteStockRow[] = [];
    const none: TuteStockRow[] = [];
    for (const r of active) {
      if (r.classes.length > 1) several.push(r);
      else if (r.classes.length === 0) none.push(r);
      else {
        const c = r.classes[0];
        const shelf = byClass.get(c.id) ?? { key: `class:${c.id}`, title: c.name, rows: [] };
        shelf.rows.push(r);
        byClass.set(c.id, shelf);
      }
    }
    shelves = [
      ...[...byClass.values()].sort(byTitle),
      { key: "several", title: "Several classes", rows: several },
      { key: "none", title: "No class this month", rows: none },
    ];
  }
  return { shelves: shelves.filter((s) => s.rows.length > 0), storage };
}

/** The tute ids shelf by shelf, in the order they show; storage last when it is open. */
export function shelfGrid(shelves: RackShelfData[], storage: TuteStockRow[], showStorage: boolean): string[][] {
  const grid = shelves.map((s) => s.rows.map((r) => r.tute_id));
  if (showStorage && storage.length > 0) grid.push(storage.map((r) => r.tute_id));
  return grid;
}

export const COPIES_PER_LAYER = 25;
export const MAX_LAYERS = 12;
export const MAX_PRESS_LAYERS = 4;

const layersFor = (copies: number, cap: number) =>
  copies <= 0 ? 0 : Math.min(cap, Math.ceil(copies / COPIES_PER_LAYER));

/** How one bay's paper stack is drawn: layers on the shelf, the held band, and the press ghost above. */
export function stackMetrics(
  row: TuteStockRow,
  held: number,
): { kind: "uncounted" | "empty" | "stack"; layers: number; heldLayers: number; pressLayers: number } {
  const pressLayers = layersFor(row.in_print, MAX_PRESS_LAYERS);
  if (row.status === "not_counted") return { kind: "uncounted", layers: 0, heldLayers: 0, pressLayers };
  const layers = layersFor(row.on_hand, MAX_LAYERS);
  const heldLayers = Math.min(layers, layersFor(Math.min(held, row.on_hand), MAX_LAYERS));
  return { kind: layers === 0 ? "empty" : "stack", layers, heldLayers, pressLayers };
}

export type RackDensity = "comfort" | "compact";

/**
 * Pile area height (px) for every bay on a shelf: room for the cover, the tallest stack and the tallest press
 * ghost on that shelf, so a shelf of thin or uncounted stacks stays compact instead of showing empty space.
 */
export function bayHeight(
  metrics: Pick<ReturnType<typeof stackMetrics>, "layers" | "pressLayers">[],
  density: RackDensity = "comfort",
): number {
  const layers = Math.max(0, ...metrics.map((m) => m.layers));
  const press = Math.max(0, ...metrics.map((m) => m.pressLayers));
  const layerStep = density === "compact" ? 4 : 6;
  const coverRoom = density === "compact" ? 72 : 96;
  return coverRoom + layers * layerStep + (press > 0 ? press * layerStep + 16 : 0);
}

/** Primary action for one booklet, shared between the rack quick-action bar and the list row. */
export function bayPrimaryAction(
  row: Pick<TuteStockRow, "status">,
  hasOpenJob: boolean,
): "count" | "receive" | "order" | "give" {
  if (row.status === "not_counted") return "count";
  if (row.status === "out" || row.status === "low") return hasOpenJob ? "receive" : "order";
  if (row.status === "not_scheduled") return "count";
  return "give";
}

/** Extracts the physical shelf name from a place-grouped shelf key (`"place:A"` -> `"A"`), or null otherwise. */
export function shelfNameFromKey(key: string): string | null {
  return key.startsWith("place:") ? key.slice("place:".length) : null;
}

/** Picks the next bay slot number when dropping a booklet onto a physical shelf. */
export function nextShelfSlot(rows: Pick<TuteStockRow, "tute_id">[], places: Record<string, RackPlace>): number {
  let max = 0;
  for (const r of rows) {
    const slot = places[r.tute_id]?.slot ?? 0;
    if (slot > max) max = slot;
  }
  return max < 999 ? max + 1 : 999;
}

export type RackKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

/** Where an arrow key goes on the rack: along a shelf (carrying over at the ends) or to the shelf above or below. */
export function nextRackFocus(grid: string[][], currentId: string | null, key: RackKey): string | null {
  const shelves = grid.filter((s) => s.length > 0);
  if (shelves.length === 0) return null;
  const s = currentId ? shelves.findIndex((shelf) => shelf.includes(currentId)) : -1;
  if (s < 0) return shelves[0][0];
  const i = shelves[s].indexOf(currentId as string);
  const shelf = shelves[s];

  switch (key) {
    case "ArrowRight":
      if (i < shelf.length - 1) return shelf[i + 1];
      return s < shelves.length - 1 ? shelves[s + 1][0] : shelf[i];
    case "ArrowLeft":
      if (i > 0) return shelf[i - 1];
      return s > 0 ? shelves[s - 1][shelves[s - 1].length - 1] : shelf[i];
    case "ArrowDown":
      if (s === shelves.length - 1) return shelf[i];
      return shelves[s + 1][Math.min(i, shelves[s + 1].length - 1)];
    case "ArrowUp":
      if (s === 0) return shelf[i];
      return shelves[s - 1][Math.min(i, shelves[s - 1].length - 1)];
  }
}

/** Copies standing on a shelf: counted booklets only, since an uncounted shelf's number is not known yet. */
export function shelfCopies(rows: TuteStockRow[]): number {
  return rows.reduce((sum, r) => (r.status === "not_counted" ? sum : sum + Math.max(0, r.on_hand)), 0);
}

/**
 * Arrow keys the rack must leave alone: ones a menu or other control already handled, and ones typed in a
 * field or a switch.
 */
export function rackKeyIgnored(e: { defaultPrevented: boolean; target: EventTarget | null }): boolean {
  if (e.defaultPrevented) return true;
  const t = e.target as { closest?: (s: string) => unknown } | null;
  return Boolean(
    typeof t?.closest === "function" &&
    t.closest('input, textarea, select, [role="group"], [role="tablist"], [role="radiogroup"], [role="menu"]'),
  );
}

/** Settle delay for the bay at `index`: a short stagger that stops growing after 12, and none above 60 bays. */
export function settleDelay(index: number, total: number): number | null {
  if (total > 60) return null;
  return Math.min(index, 12) * 0.025;
}

export const STOCK_VIEW_COOKIE = "tute-stock-view";
export const RACK_GROUP_COOKIE = "tute-rack-group";
export const RACK_DENSITY_COOKIE = "tute-rack-density";
export type StockView = "list" | "rack";

export const readStockView = (raw: string | null | undefined): StockView => (raw === "rack" ? "rack" : "list");

export const readRackGroup = (raw: string | null | undefined): RackGroupBy =>
  raw === "type" || raw === "class" || raw === "place" ? raw : "status";

export const readRackDensity = (raw: string | null | undefined): RackDensity =>
  raw === "compact" ? "compact" : "comfort";

/** A `document.cookie` line that remembers a choice on the Tute stock page for a year. */
export const prefCookie = (name: string, value: string) =>
  `${name}=${value}; path=/admin/tutes; max-age=31536000; samesite=lax`;
