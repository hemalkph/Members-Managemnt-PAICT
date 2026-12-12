import { describe, expect, it } from "vitest";
import { tutePlaceSchema } from "@/lib/core/validation";
import type { TuteClassNeed, TuteStockRow } from "@/lib/supabase/database.types";
import {
  bayHeight,
  bayPrimaryAction,
  STOCK_VIEW_COOKIE,
  nextRackFocus,
  nextShelfSlot,
  prefCookie,
  rackShelves,
  readRackDensity,
  readRackGroup,
  readStockView,
  settleDelay,
  shelfCopies,
  shelfGrid,
  shelfNameFromKey,
  stackMetrics,
} from "@/lib/tutes/rack";

const row = (o: Partial<TuteStockRow> = {}): TuteStockRow => ({
  tute_id: "t",
  code: "T1",
  name: "Theory",
  is_active: true,
  pages: null,
  print_batch: 50,
  reorder_level: null,
  paper_id: null,
  paper_ready: false,
  on_hand: 50,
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
const cls = (id: string, name: string): TuteClassNeed => ({
  id,
  name,
  expected: 10,
  online: 0,
  uploaded: true,
  paid: null,
  pace: null,
  low: 0,
  high: 0,
  method: "none",
  given: 0,
});

const ids = (rs: { rows: TuteStockRow[] }[]) => rs.map((s) => s.rows.map((r) => r.tute_id));

describe("rackShelves", () => {
  const rows = [
    row({ tute_id: "a", status: "ok", name: "Unit 1 tute" }),
    row({ tute_id: "b", status: "out", name: "2024 paper pack" }),
    row({ tute_id: "c", status: "not_scheduled" }),
    row({ tute_id: "d", status: "low", name: "Short note 3" }),
  ];
  it("groups by status in order, storage apart", () => {
    const g = rackShelves(rows, "status");
    expect(g.shelves.map((s) => s.key)).toEqual(["urgent", "ready"]);
    expect(ids(g.shelves)).toEqual([["b", "d"], ["a"]]);
    expect(g.storage.map((r) => r.tute_id)).toEqual(["c"]);
  });
  it("groups by type", () =>
    expect(rackShelves(rows, "type").shelves.map((s) => [s.key, s.title])).toEqual([
      ["paper", "Paper packs"],
      ["tute", "Tutes"],
      ["note", "Short notes"],
    ]));
  it("puts each booklet on one class shelf", () => {
    const g = rackShelves(
      [
        row({ tute_id: "x", status: "ok", classes: [cls("2", "Theory 10")] }),
        row({ tute_id: "y", status: "ok", classes: [cls("1", "Theory 9")] }),
        row({ tute_id: "z", status: "ok", classes: [cls("1", "Theory 9"), cls("2", "Theory 10")] }),
        row({ tute_id: "w", status: "low", classes: [] }),
      ],
      "class",
    );
    expect(g.shelves.map((s) => s.title)).toEqual(["Theory 9", "Theory 10", "Several classes", "No class this month"]);
    expect(ids(g.shelves)).toEqual([["y"], ["x"], ["z"], ["w"]]);
  });
});

describe("shelfGrid", () => {
  const g = rackShelves(
    [row({ tute_id: "a", status: "ok" }), row({ tute_id: "c", status: "not_scheduled" })],
    "status",
  );
  it("adds storage only when shown", () => {
    expect(shelfGrid(g.shelves, g.storage, false)).toEqual([["a"]]);
    expect(shelfGrid(g.shelves, g.storage, true)).toEqual([["a"], ["c"]]);
  });
});

describe("stackMetrics", () => {
  const m = (on_hand: number, held = 0, in_print = 0) => stackMetrics(row({ on_hand, in_print }), held);
  it("counts layers of 25 up to 12", () => {
    expect(m(0)).toMatchObject({ kind: "empty", layers: 0 });
    expect(m(1).layers).toBe(1);
    expect(m(25).layers).toBe(1);
    expect(m(26).layers).toBe(2);
    expect(m(300).layers).toBe(12);
    expect(m(5000)).toMatchObject({ kind: "stack", layers: 12 });
  });
  it("bands only the layers that exist", () => {
    expect(m(100, 30).heldLayers).toBe(2);
    expect(m(40, 500).heldLayers).toBe(2);
    expect(m(0, 10).heldLayers).toBe(0);
  });
  it("caps the press ghost at 4", () => {
    expect(m(0, 0, 10).pressLayers).toBe(1);
    expect(m(0, 0, 1000).pressLayers).toBe(4);
  });
  it("draws no stack when not counted", () =>
    expect(stackMetrics(row({ status: "not_counted", on_hand: 80, in_print: 30 }), 0)).toEqual({
      kind: "uncounted",
      layers: 0,
      heldLayers: 0,
      pressLayers: 2,
    }));
});

describe("nextRackFocus", () => {
  const grid = [["a", "b", "c"], [], ["d"], ["e", "f"]];
  it("starts at the first bay", () => {
    expect(nextRackFocus(grid, null, "ArrowRight")).toBe("a");
    expect(nextRackFocus(grid, "gone", "ArrowDown")).toBe("a");
    expect(nextRackFocus([], null, "ArrowDown")).toBeNull();
  });
  it("moves along and across shelves", () => {
    expect(nextRackFocus(grid, "a", "ArrowRight")).toBe("b");
    expect(nextRackFocus(grid, "c", "ArrowRight")).toBe("d");
    expect(nextRackFocus(grid, "d", "ArrowLeft")).toBe("c");
  });
  it("keeps the position between shelves, clamped", () => {
    expect(nextRackFocus(grid, "c", "ArrowDown")).toBe("d");
    expect(nextRackFocus(grid, "d", "ArrowDown")).toBe("e");
    expect(nextRackFocus(grid, "f", "ArrowUp")).toBe("d");
  });
  it("stays put at the outer edges", () => {
    expect(nextRackFocus(grid, "a", "ArrowLeft")).toBe("a");
    expect(nextRackFocus(grid, "b", "ArrowUp")).toBe("b");
    expect(nextRackFocus(grid, "f", "ArrowRight")).toBe("f");
    expect(nextRackFocus(grid, "e", "ArrowDown")).toBe("e");
  });
});

describe("settleDelay", () => {
  it("staggers and stops growing after 12", () => {
    expect(settleDelay(0, 10)).toBe(0);
    expect(settleDelay(3, 10)).toBeCloseTo(0.075);
    expect(settleDelay(40, 50)).toBeCloseTo(0.3);
  });
  it("is off above 60 bays", () => expect(settleDelay(0, 61)).toBeNull());
});

describe("saved choices", () => {
  it("reads the view, else list", () => {
    expect(readStockView("rack")).toBe("rack");
    expect(readStockView(undefined)).toBe("list");
    expect(readStockView("shelves")).toBe("list");
  });
  it("reads the grouping, else status", () => {
    expect(readRackGroup("class")).toBe("class");
    expect(readRackGroup("place")).toBe("place");
    expect(readRackGroup("shelf")).toBe("status");
    expect(readRackGroup(null)).toBe("status");
  });
  it("writes a year-long cookie for the page only", () =>
    expect(prefCookie(STOCK_VIEW_COOKIE, "rack")).toBe(
      "tute-stock-view=rack; path=/admin/tutes; max-age=31536000; samesite=lax",
    ));
});

describe("bayHeight", () => {
  it("fits the tallest pile on the shelf in both comfort and compact modes", () => {
    expect(bayHeight([])).toBe(96);
    expect(bayHeight([{ layers: 0, pressLayers: 0 }])).toBe(96);
    expect(bayHeight([{ layers: 12, pressLayers: 4 }])).toBe(208);
    expect(
      bayHeight([
        { layers: 2, pressLayers: 0 },
        { layers: 0, pressLayers: 1 },
      ]),
    ).toBe(130);
    expect(bayHeight([{ layers: 12, pressLayers: 4 }], "compact")).toBe(152);
  });
});

describe("rack quick helpers", () => {
  it("reads density cookie safely", () => {
    expect(readRackDensity("compact")).toBe("compact");
    expect(readRackDensity("comfort")).toBe("comfort");
    expect(readRackDensity(undefined)).toBe("comfort");
  });

  it("extracts physical shelf name from place shelf keys", () => {
    expect(shelfNameFromKey("place:B2")).toBe("B2");
    expect(shelfNameFromKey("urgent")).toBeNull();
  });

  it("picks the next open slot on a physical shelf", () => {
    expect(nextShelfSlot([row({ tute_id: "a" }), row({ tute_id: "b" })], { a: { shelf: "A", slot: 3 } })).toBe(4);
    expect(nextShelfSlot([], {})).toBe(1);
  });

  it("picks the same primary action for rack dock and list rows", () => {
    expect(bayPrimaryAction(row({ status: "not_counted" }), false)).toBe("count");
    expect(bayPrimaryAction(row({ status: "low" }), true)).toBe("receive");
    expect(bayPrimaryAction(row({ status: "out" }), false)).toBe("order");
    expect(bayPrimaryAction(row({ status: "ok" }), false)).toBe("give");
  });
});

describe("shelfCopies", () => {
  it("adds the counted copies and leaves out shelves nobody has counted", () => {
    expect(
      shelfCopies([
        row({ on_hand: 120 }),
        row({ on_hand: 30, status: "low" }),
        row({ on_hand: 500, status: "not_counted" }),
        row({ on_hand: -4, status: "out" }),
      ]),
    ).toBe(150);
  });
});

describe("rackShelves by shelf place", () => {
  it("lays shelves out by label and bays by slot, with unplaced booklets last", () => {
    const rows = [
      row({ tute_id: "a", name: "A" }),
      row({ tute_id: "b", name: "B" }),
      row({ tute_id: "c", name: "C" }),
      row({ tute_id: "d", name: "D" }),
    ];
    const places = { a: { shelf: "B", slot: 2 }, b: { shelf: "A", slot: null }, c: { shelf: "B", slot: 1 } };
    const { shelves } = rackShelves(rows, "place", places);
    expect(shelves.map((s) => s.title)).toEqual(["Shelf A", "Shelf B", "No shelf place yet"]);
    expect(ids(shelves)).toEqual([["b"], ["c", "a"], ["d"]]);
  });

  it("sorts shelf labels as numbers where they are numbers", () => {
    const rows = [row({ tute_id: "x" }), row({ tute_id: "y" })];
    const { shelves } = rackShelves(rows, "place", { x: { shelf: "10", slot: null }, y: { shelf: "2", slot: null } });
    expect(shelves.map((s) => s.title)).toEqual(["Shelf 2", "Shelf 10"]);
  });

  it("keeps placed unscheduled booklets on their physical shelf instead of hiding them in storage", () => {
    const rows = [
      row({ tute_id: "p", status: "not_scheduled", name: "Placed" }),
      row({ tute_id: "u", status: "not_scheduled", name: "Unplaced" }),
    ];
    const { shelves, storage } = rackShelves(rows, "place", { p: { shelf: "A", slot: 1 } });
    expect(shelves.map((s) => s.title)).toEqual(["Shelf A"]);
    expect(ids(shelves)).toEqual([["p"]]);
    expect(storage.map((r) => r.tute_id)).toEqual(["u"]);
  });
});

describe("tutePlaceSchema", () => {
  const id = "4b0f3c1e-8f2a-4c7e-9a51-0d6e2f7b8c90";
  const parse = (rack_shelf: string | null, rack_slot: number | null) =>
    tutePlaceSchema.safeParse({ tute_id: id, rack_shelf, rack_slot });

  it("trims the shelf and treats a blank one as no place", () => {
    expect(parse("  B2 ", 4).data).toEqual({ tute_id: id, rack_shelf: "B2", rack_slot: 4 });
    expect(parse("   ", null).data).toEqual({ tute_id: id, rack_shelf: null, rack_slot: null });
  });

  it("rejects a long shelf, a bay out of range and a bay with no shelf", () => {
    expect(parse("x".repeat(21), null).success).toBe(false);
    expect(parse("A", 0).success).toBe(false);
    expect(parse("A", 1000).success).toBe(false);
    expect(parse("A", 2.5).success).toBe(false);
    expect(parse(null, 3).success).toBe(false);
    expect(parse("  ", 3).success).toBe(false);
  });
});
