import { expect, test } from "vitest";
import { checkStats, pickSample, type Check } from "@/lib/marks/check";
import type { SheetRow } from "@/lib/marks/types";

const row = (n: number, markedBy: string | null, over: object = {}): SheetRow =>
  ({
    student: { id: `s${n}`, no: String(990001 + n), name: `Student ${n}` },
    sheetId: `sheet${n}`,
    centreId: n % 2 ? "a" : "b",
    entries: { m: { partId: "m", status: "marked", marks: 10, version: 1, markedBy, ...over } },
  }) as unknown as SheetRow;
const rows = [
  ...Array.from({ length: 20 }, (_, i) => row(i, "anna")),
  ...Array.from({ length: 3 }, (_, i) => row(20 + i, "ben")),
  row(30, "me"),
  row(31, "anna", { status: "missing", marks: null }),
];
const check = (n: number, over: Partial<Check> = {}): Check => ({
  sheetId: `sheet${n}`,
  partId: "m",
  version: 1,
  saved: 10,
  typed: 10,
  corrected: false,
  markedBy: "anna",
  ...over,
});
const by = (list: SheetRow[], who: string) => list.filter((r) => r.entries.m.markedBy === who).length;

test("a few papers of every marker, never your own and never one that is not marked", () => {
  const list = pickSample(rows, "m", 5, "me", []);
  expect([by(list, "anna"), by(list, "ben"), by(list, "me")]).toEqual([5, 3, 0]);
  expect(list.every((r) => r.entries.m.status === "marked")).toBe(true);
});

test("the same papers come back when the window is opened again, checked ones included", () => {
  const first = pickSample(rows, "m", 5, "me", []);
  const id = first.find((r) => r.entries.m.markedBy === "anna")!.sheetId!;
  expect(pickSample([...rows].reverse(), "m", 5, "me", [{ ...check(0), sheetId: id }])).toEqual(first);
});

test("asking for more keeps the first ones, and a checked paper always counts", () => {
  const first = pickSample(rows, "m", 5, "me", []);
  const more = pickSample(rows, "m", 8, "me", []);
  expect(first.every((r) => more.includes(r))).toBe(true);
  const outside = rows.find(
    (r) => r.entries.m.markedBy === "anna" && r.entries.m.status === "marked" && !first.includes(r),
  )!;
  const again = pickSample(rows, "m", 5, "me", [{ ...check(0), sheetId: outside.sheetId! }]);
  expect(again).toContain(outside);
  expect(by(again, "anna")).toBe(5);
});

test("counts the checks, and leaves out one whose mark was changed later", () => {
  const changed = rows.map((r) =>
    r.sheetId === "sheet2"
      ? row(2, "anna", { version: 4 })
      : r.sheetId === "sheet1"
        ? row(1, "anna", { version: 2, marks: 21 })
        : r,
  );
  const stats = checkStats(changed, [
    check(0),
    check(1, { version: 2, typed: 21, corrected: true }),
    check(2),
    check(3, { typed: 12 }),
    check(20, { markedBy: "ben" }),
    check(99),
  ]);
  expect(stats).toEqual({
    papers: 24,
    checked: 4,
    corrected: 1,
    kept: 1,
    byMarker: [
      { userId: "anna", checked: 3, corrected: 1 },
      { userId: "ben", checked: 1, corrected: 0 },
    ],
  });
});
