import { describe, expect, it } from "vitest";
import type { TuteStockRow } from "@/lib/supabase/database.types";
import {
  SHELF_GROUPS,
  countQueue,
  handOutItems,
  savedSome,
  stockAfterHandOut,
  fillRatio,
  inShelfGroup,
  shelfGroupCounts,
  tuteTodos,
} from "@/lib/tutes/desk";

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
const noop = () => {};

describe("fillRatio", () => {
  it("is full when the shelf covers this month and next", () => expect(fillRatio(row())).toBe(1));
  it("is the share of what is needed", () => expect(fillRatio(row({ on_hand: 25 }))).toBe(0.5));
  it("is empty with nothing needed and nothing on hand", () =>
    expect(fillRatio(row({ on_hand: 0, need_this: 0, need_next: 0 }))).toBe(0));
  it("is full with spare copies and nothing needed", () =>
    expect(fillRatio(row({ on_hand: 5, need_this: 0, need_next: 0 }))).toBe(1));
});

describe("shelf groups", () => {
  it("counts active rows, and a row can sit in two groups", () => {
    expect(
      shelfGroupCounts([
        row({ status: "low", in_print: 100 }),
        row({ status: "out" }),
        row({ status: "not_counted" }),
        row({ status: "low", is_active: false }),
      ]),
    ).toEqual({ out: 1, low: 1, not_counted: 1, at_press: 1, ready: 0 });
  });
  it("labels the groups in order", () =>
    expect(SHELF_GROUPS.map((g) => g.label)).toEqual(["Out", "Low", "Not counted", "At press", "Ready"]));
  it("puts ok rows in ready", () => expect(inShelfGroup(row(), "ready")).toBe(true));
});

describe("tuteTodos", () => {
  const rows = [row({ status: "not_counted" }), row({ print_now: 100 }), row({ print_now: 50 })];
  it("asks for a count and an order", () => {
    expect(tuteTodos({ rows, canEdit: true, onCount: noop, onOrder: noop }).map((i) => [i.key, i.text])).toEqual([
      ["count", "Count 1 booklet on the shelf"],
      ["order", "Order 2 booklets from the press"],
    ]);
  });
  it("gives read-only users text without actions", () => {
    expect(tuteTodos({ rows, canEdit: false, onCount: noop, onOrder: noop }).some((i) => i.action)).toBe(false);
  });
});

describe("countQueue", () => {
  const rows = [
    row({ tute_id: "a" }),
    row({ tute_id: "b", status: "not_counted" }),
    row({ tute_id: "c", status: "low" }),
    row({ tute_id: "d", status: "out" }),
    row({ tute_id: "e", status: "out", on_hand: 0 }),
    row({ tute_id: "z", status: "not_counted", is_active: false }),
  ];
  it("puts uncounted first, then out, low and the rest", () =>
    expect(countQueue(rows).map((r) => r.tute_id)).toEqual(["b", "d", "e", "c", "a"]));
  it("starts at the booklet asked for and wraps round", () =>
    expect(countQueue(rows, "c").map((r) => r.tute_id)).toEqual(["c", "a", "b", "d", "e"]));
  it("starts at an archived booklet when that is the one asked for", () =>
    expect(countQueue(rows, "z")[0].tute_id).toBe("z"));
  it("leaves other archived booklets out", () =>
    expect(countQueue(rows, "c").map((r) => r.tute_id)).not.toContain("z"));
});

describe("savedSome", () => {
  it("spots a hand-out that saved part of the list", () => {
    expect(savedSome("2 tutes saved, then: duplicate key")).toBe(true);
    expect(savedSome("1 tute saved, then: timeout")).toBe(true);
    expect(savedSome("Not allowed")).toBe(false);
  });
});

describe("stockAfterHandOut", () => {
  it("shows what is left and flags a booklet that runs short", () =>
    expect(
      stockAfterHandOut(
        [row({ tute_id: "a", on_hand: 50 }), row({ tute_id: "b", on_hand: 5 })],
        [
          { tute_id: "a", qty: 40 },
          { tute_id: "b", qty: 6 },
        ],
      ),
    ).toEqual([
      { tute_id: "a", left: 10, short: false },
      { tute_id: "b", left: -1, short: true },
    ]));
});

describe("handOutItems", () => {
  it("keeps the copies typed, skips blanks and zeros, and flags anything that is not a number", () =>
    expect(handOutItems({ a: "12", b: "", c: "0", d: "5o", e: " 1,000 " }, ["a", "b", "c", "d", "e"])).toEqual({
      items: [
        { tute_id: "a", qty: 12 },
        { tute_id: "e", qty: 1000 },
      ],
      invalid: ["d"],
    }));
});
