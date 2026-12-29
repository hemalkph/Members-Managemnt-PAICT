import { describe, expect, test } from "vitest";
import {
  sameDestination,
  DEFAULT_LAYOUT,
  GRID_PRESETS,
  geometry,
  paginate,
  parseCodes,
  sheetRange,
  shorterName,
  slotCode,
  type LabelGroup,
  type PrintOptions,
  type SheetCell,
} from "@/lib/post/sheets";

const group = (tray: string, n: number, kind: LabelGroup["kind"] = "bulk"): LabelGroup => ({
  tray,
  kind,
  labels: Array.from({ length: n }, (_, i) => ({ parcelId: `${tray}${i + 1}`, tray, code: slotCode(tray, i + 1), rev: 1 })),
});

// The December example: A=149, B=2, C=24, D=14 and four specials E to H.
const december = () => [
  group("A", 149),
  group("B", 2),
  group("C", 24),
  group("D", 14),
  group("E", 1, "special"),
  group("F", 1, "special"),
  group("G", 1, "special"),
  group("H", 1, "special"),
];

const opts = (over: Partial<PrintOptions> = {}): PrintOptions => ({ mode: "shared-specials", firstSlot: 1, dividers: false, reverse: false, ...over });
const ids = (pages: SheetCell[][]) => pages.flat().flatMap((c) => (c?.type === "label" ? [c.parcelId] : []));
const all = (groups: LabelGroup[]) => groups.flatMap((g) => g.labels.map((l) => l.parcelId));

describe("paginate", () => {
  test("the December example prints 18, 15 or 13 sheets with the same 193 labels", () => {
    const g = december();
    const separate = paginate(g, DEFAULT_LAYOUT, opts({ mode: "separate" }));
    const sharedSpecials = paginate(g, DEFAULT_LAYOUT, opts());
    const mixed = paginate(g, DEFAULT_LAYOUT, opts({ mode: "mixed" }));
    expect([separate.length, sharedSpecials.length, mixed.length]).toEqual([18, 15, 13]);
    for (const pages of [separate, sharedSpecials, mixed]) {
      expect(ids(pages)).toEqual(all(g));
      expect(new Set(ids(pages)).size).toBe(193);
      expect(pages.every((p) => p.length === 16)).toBe(true);
    }
  });

  test("the shared specials page holds the four specials and 12 empty positions", () => {
    const pages = paginate(december(), DEFAULT_LAYOUT, opts());
    const last = pages.at(-1)!;
    expect(last.filter((c) => c?.type === "label").map((c) => c!.tray)).toEqual(["E", "F", "G", "H"]);
    expect(last.filter((c) => c === null)).toHaveLength(12);
  });

  test.each([0, 1, 16, 17, 38, 104, 149])("%i labels fill whole sheets in order", (n) => {
    const g = [group("A", n)];
    const pages = paginate(g, DEFAULT_LAYOUT, opts());
    expect(pages).toHaveLength(Math.ceil(n / 16));
    expect(ids(pages)).toEqual(all(g));
  });

  test.each(Object.entries(GRID_PRESETS))("%s grid uses its own cell count", (_, grid) => {
    const layout = { ...DEFAULT_LAYOUT, ...grid };
    const per = grid.cols * grid.rows;
    const pages = paginate([group("A", 38)], layout, opts());
    expect(pages).toHaveLength(Math.ceil(38 / per));
    expect(pages.every((p) => p.length === per)).toBe(true);
    expect(ids(pages)).toEqual(all([group("A", 38)]));
  });

  test("a custom grid works", () => {
    const pages = paginate([group("A", 10)], { ...DEFAULT_LAYOUT, cols: 2, rows: 3 }, opts());
    expect(pages.map((p) => p.length)).toEqual([6, 6]);
  });

  test("the first free slot applies to the first physical page only", () => {
    const pages = paginate([group("A", 20), group("B", 3)], DEFAULT_LAYOUT, opts({ mode: "separate", firstSlot: 6 }));
    expect(pages[0].slice(0, 5)).toEqual([null, null, null, null, null]);
    expect(pages[0][5]).toMatchObject({ parcelId: "A1" });
    expect(pages[1][0]).toMatchObject({ parcelId: "A12" });
    expect(pages[2][0]).toMatchObject({ parcelId: "B1" });
    expect(pages).toHaveLength(3);
  });

  test("dividers sit between groups on a shared page and never count as a parcel", () => {
    const pages = paginate(december(), DEFAULT_LAYOUT, opts({ dividers: true }));
    const last = pages.at(-1)!;
    expect(last.map((c) => (c === null ? "." : c.type === "divider" ? `|${c.tray}` : c.tray))).toEqual([
      "E", "|F", "F", "|G", "G", "|H", "H", ".", ".", ".", ".", ".", ".", ".", ".", ".",
    ]);
    expect(ids(pages)).toEqual(all(december()));
  });

  test("a divider that would take the final slot starts a fresh page and is dropped", () => {
    // 15 of A fill slots 1 to 15; a divider at 16 would leave no room for B's first label.
    const pages = paginate([group("A", 15), group("B", 2)], DEFAULT_LAYOUT, opts({ mode: "mixed", dividers: true }));
    expect(pages).toHaveLength(2);
    expect(pages[0][15]).toBeNull();
    expect(pages[1][0]).toMatchObject({ type: "label", parcelId: "B1" });
    expect(pages.flat().some((c) => c?.type === "divider")).toBe(false);
  });

  test("a divider fits when one label still follows it on the page", () => {
    const pages = paginate([group("A", 14), group("B", 2)], DEFAULT_LAYOUT, opts({ mode: "mixed", dividers: true }));
    expect(pages[0][14]).toEqual({ type: "divider", tray: "B" });
    expect(pages[0][15]).toMatchObject({ parcelId: "B1" });
    expect(pages[1][0]).toMatchObject({ parcelId: "B2" });
  });

  test("a missing special and an empty group leave no gap", () => {
    const g = [group("A", 3), group("E", 1, "special"), group("F", 0, "special"), group("G", 1, "special")];
    const pages = paginate(g, DEFAULT_LAYOUT, opts());
    expect(pages).toHaveLength(2);
    expect(pages[1].filter(Boolean).map((c) => c!.tray)).toEqual(["E", "G"]);
  });

  test("reverse print order flips the sheet order and keeps every label", () => {
    const g = december();
    const forward = paginate(g, DEFAULT_LAYOUT, opts());
    const back = paginate(g, DEFAULT_LAYOUT, opts({ reverse: true }));
    expect(back).toEqual([...forward].reverse());
  });

  test("a void and a single reprint print only what was asked", () => {
    const g = group("A", 5);
    const voided = { ...g, labels: g.labels.filter((l) => l.parcelId !== "A3") };
    expect(ids(paginate([voided], DEFAULT_LAYOUT, opts()))).toEqual(["A1", "A2", "A4", "A5"]);
    const reprint = { ...g, labels: g.labels.filter((l) => l.parcelId === "A4") };
    const pages = paginate([reprint], DEFAULT_LAYOUT, opts({ firstSlot: 9 }));
    expect(pages).toHaveLength(1);
    expect(pages[0][8]).toMatchObject({ parcelId: "A4" });
    expect(pages[0].filter(Boolean)).toHaveLength(1);
  });

  test("an invalid first slot or grid is refused", () => {
    expect(() => paginate([group("A", 1)], DEFAULT_LAYOUT, opts({ firstSlot: 0 }))).toThrow(/slot/i);
    expect(() => paginate([group("A", 1)], DEFAULT_LAYOUT, opts({ firstSlot: 17 }))).toThrow(/slot/i);
    expect(() => paginate([group("A", 1)], { ...DEFAULT_LAYOUT, cols: 0 }, opts())).toThrow(/grid/i);
  });
});

describe("geometry", () => {
  test("A4 landscape 4 × 4 with no margins gives 74.25 × 52.5 mm cells", () => {
    expect(geometry({ ...DEFAULT_LAYOUT, margin: 0, gap: 0 })).toMatchObject({ pageW: 297, pageH: 210, cellW: 74.25, cellH: 52.5 });
  });

  test("margins and gaps come off before the cells are sized", () => {
    const g = geometry({ ...DEFAULT_LAYOUT, margin: 5, gap: 2 });
    expect(g.cellW).toBeCloseTo((297 - 10 - 6) / 4);
    expect(g.cellH).toBeCloseTo((210 - 10 - 6) / 4);
  });

  test("portrait swaps the page", () => {
    expect(geometry({ ...DEFAULT_LAYOUT, orientation: "portrait", margin: 0, gap: 0, cols: 3, rows: 4 })).toMatchObject({
      pageW: 210,
      pageH: 297,
      cellW: 70,
      cellH: 74.25,
    });
  });

  test("a grid that leaves no room is refused", () => {
    expect(() => geometry({ ...DEFAULT_LAYOUT, margin: 150 })).toThrow(/room/i);
    expect(() => geometry({ ...DEFAULT_LAYOUT, cols: 4, gap: 100 })).toThrow(/room/i);
  });
});

test("slot codes pad to three digits", () => {
  expect([slotCode("A", 42), slotCode("C", 7), slotCode("B", 1234)]).toEqual(["A-042", "C-007", "B-1234"]);
});

test("a shorter name keeps the last two names and initials the rest", () => {
  expect(shorterName("Wijesinghe Mudiyanselage Kasun Perera")).toBe("W. M. Kasun Perera");
  expect(shorterName("Kasun Perera")).toBeNull();
  expect(shorterName("Amal Kasun Perera")).toBeNull();
});

describe("parseCodes", () => {
  const labels = [
    ...Array.from({ length: 20 }, (_, i) => ({ id: `a${i + 1}`, code: slotCode("A", i + 1) })),
    ...Array.from({ length: 3 }, (_, i) => ({ id: `c${i + 1}`, code: slotCode("C", i + 1) })),
  ];
  test("single codes, ranges and short forms, in label order without repeats", () => {
    expect(parseCodes("A-012, a15 to A-17, C-3, A-12", labels)).toEqual({ ids: ["a12", "a15", "a16", "a17", "c3"], unknown: [] });
    expect(parseCodes("A-18 – A-20", labels).ids).toEqual(["a18", "a19", "a20"]);
  });
  test("a code of round 2 is never the same letter in round 1", () => {
    const second = [{ id: "x1", code: "2A-001" }, { id: "x2", code: "2A-002" }];
    expect(parseCodes("2a1 to 2A-002", second)).toEqual({ ids: ["x1", "x2"], unknown: [] });
    expect(parseCodes("A-001", second).unknown).toEqual(["A-001"]);
    expect(parseCodes("2A-001", labels).unknown).toEqual(["2A-001"]);
  });
  test("unknown codes and cross-tray ranges are reported, not guessed", () => {
    expect(parseCodes("B-001, A-019 to C-002, A-99", labels)).toEqual({ ids: [], unknown: ["B-001", "A-019 to C-002", "A-99"] });
  });
});

describe("sameDestination", () => {
  const others = [
    { id: "a", code: "A-001", name: "Student 990401", address: "No 5, Sample Lane", phone1: "0710000001", phone2: null },
    { id: "b", code: "A-002", name: "Student 990402", address: "12 Test Road", phone1: "0710000002", phone2: "0710000009" },
    { id: "c", code: "A-003", name: "Student 990403", address: "Other place", phone1: null, phone2: null },
  ];
  test("matches the same address however it is spaced or punctuated, and any shared mobile", () => {
    expect(sameDestination("c", { address: "no 5 sample lane.", phone1: "", phone2: "" }, others).map((m) => m.code)).toEqual(["A-001"]);
    expect(sameDestination("c", { address: "Somewhere new", phone1: "0710000009", phone2: "" }, others).map((m) => m.code)).toEqual(["A-002"]);
  });
  test("ignores the label itself, blank values and no match", () => {
    expect(sameDestination("a", { address: "No 5, Sample Lane", phone1: "0710000001", phone2: "" }, others)).toEqual([]);
    expect(sameDestination("c", { address: " ", phone1: "", phone2: "" }, others)).toEqual([]);
  });
});

test("a sheet is named by the codes on it, pile by pile", () => {
  const nine = { ...DEFAULT_LAYOUT, cols: 3, rows: 3 };
  const [first] = paginate([group("A", 20)], nine, opts());
  expect(sheetRange(first)).toBe("A-001 to A-009");
  const mixed = paginate([group("A", 11), group("B", 20)], nine, opts({ mode: "mixed" }));
  expect(sheetRange(mixed[1])).toBe("A-010 to A-011, B-001 to B-007");
  const specials = paginate([group("C", 1, "special"), group("D", 1, "special"), group("E", 1, "special")], nine, opts());
  expect(sheetRange(specials[0])).toBe("C-001 and 2 more piles");
  expect(sheetRange([null, null])).toBe("");
});
