import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { markingLeft, matchExamToPaper, type MarkedPaper } from "@/lib/marks/pay";

const ALL = { mcq: true, essay: true, full: true };
const both = (centreId: string | null, n: number, from = 0): MarkedPaper[] =>
  Array.from({ length: n }, (_, i) => [
    { sheetId: `s${centreId}${from + i}`, centreId, kind: "mcq" as const },
    { sheetId: `s${centreId}${from + i}`, centreId, kind: "essay" as const },
  ]).flat();
const one = (centreId: string | null, kind: "mcq" | "essay", id: string): MarkedPaper => ({
  sheetId: id,
  centreId,
  kind,
});

describe("what is left to log", () => {
  test("papers marked in both parts are full papers, for someone paid by the full paper", () => {
    expect(markingLeft(both("a", 3), [], ALL)).toEqual({ left: { a: { full: 3 } }, noHall: 0, logged: 0 });
    expect(markingLeft(both("a", 3), [], { ...ALL, full: false }).left).toEqual({ a: { mcq: 3, essay: 3 } });
  });

  test("one paper alone at a centre puts that whole centre in MCQ and Essay", () => {
    const marked = [...both("a", 2), one("a", "mcq", "x"), ...both("b", 1)];
    expect(markingLeft(marked, [], ALL).left).toEqual({ a: { mcq: 3, essay: 2 }, b: { full: 1 } });
  });

  test("papers without a hall are counted apart", () => {
    expect(markingLeft([...both(null, 2), one("a", "mcq", "x")], [], ALL)).toEqual({
      left: { a: { mcq: 1 } },
      noHall: 4,
      logged: 0,
    });
  });

  test("what was logged before is taken off, so nothing is paid twice", () => {
    expect(markingLeft(both("a", 5), [{ centreId: "a", part: "full", count: 3 }], ALL)).toEqual({
      left: { a: { full: 2 } },
      noHall: 0,
      logged: 6,
    });
    expect(markingLeft(both("a", 5), [{ centreId: "a", part: "mcq", count: 5 }], ALL).left).toEqual({
      a: { essay: 5 },
    });
    expect(markingLeft(both("a", 5), [{ centreId: "a", part: "full", count: 9 }], ALL).left).toEqual({});
  });
});

describe("the paper of an exam", () => {
  const papers = [
    { id: "p1", title: "RFP 07", examIds: [null, null] },
    { id: "p2", title: "RFP 08", examIds: ["e7", null] },
  ];
  test("by its exam first, then by its name, and null when it is not there yet", () => {
    expect(matchExamToPaper({ id: "e7", name: "RFP 07" }, papers)?.id).toBe("p2");
    expect(matchExamToPaper({ id: "e1", name: "rfp 7" }, papers)?.id).toBe("p1");
    expect(matchExamToPaper({ id: "e1", name: "RFP 09" }, papers)).toBeNull();
  });
  test("a paper of another exam with the same name is never used", () => {
    expect(matchExamToPaper({ id: "e1", name: "RFP 08" }, papers)).toBeNull();
  });
});
