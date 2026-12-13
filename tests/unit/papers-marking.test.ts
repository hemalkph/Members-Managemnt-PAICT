import { describe, expect, test } from "vitest";
import { paperMarking } from "@/lib/papers/marking";
import type { Entry, ExamConfig, SheetRow } from "@/lib/marks/types";

const config: ExamConfig = {
  examId: "e",
  label: "RFP Example",
  year: 2027,
  parts: [
    { id: "m", name: "MCQ", max: 50, kind: "mcq" },
    { id: "s", name: "SE & Essay", max: 50, kind: "essay" },
  ],
  passPercent: 35,
  grades: [
    { grade: "A", min: 75 },
    { grade: "F", min: 0 },
  ],
  state: "open",
};
const centres = [
  { id: "on", name: "Online", active: true },
  { id: "sa", name: "Sasip Example", active: true },
];
const entry = (partId: string, status: Entry["status"], marks: number | null, assignedTo: string | null = null): Entry => ({
  partId,
  status,
  marks,
  version: 1,
  assignedTo,
  assignedBy: null,
  assignedAt: null,
  markedBy: null,
  markedAt: null,
});
const row = (n: number, centreId: string, entries: Entry[]): SheetRow => ({
  student: { id: `st${n}`, no: `99000${n}`, name: `Student ${n}`, district: "", year: 2027, centreId: null, toCheck: false },
  sheetId: `sh${n}`,
  centreId,
  remarks: "",
  addedBy: null,
  entries: Object.fromEntries(entries.map((e) => [e.partId, e])),
});
const rows = [
  row(1, "on", [entry("m", "marked", 45), entry("s", "marked", 40)]),
  row(2, "on", [entry("m", "waiting", null, "u1")]),
  row(3, "sa", [entry("m", "missing", null), entry("s", "marked", 10)]),
  row(4, "sa", []),
];

describe("marking of one paper", () => {
  test("counts the paper's own part, per hall in hall order, and who still has papers", () => {
    const m = paperMarking({ rows, config, centres, part: "mcq", names: new Map([["u1", "Ola Marker"]]), answers: [] });
    expect([m.part, m.total, m.done, m.missing]).toEqual(["MCQ", 4, 2, 1]);
    expect(m.halls).toEqual([
      { id: "on", name: "Online", total: 2, done: 1 },
      { id: "sa", name: "Sasip Example", total: 2, done: 1 },
    ]);
    expect(m.waiting).toEqual([{ name: "Ola Marker", count: 1 }]);
  });

  test("a full paper is done when every part is", () => {
    const m = paperMarking({ rows, config, centres, part: "full", names: new Map(), answers: [] });
    expect([m.part, m.done]).toEqual([null, 2]);
  });

  test("results use the whole exam, and online answers carry their mark", () => {
    const m = paperMarking({
      rows,
      config,
      centres,
      part: "essay",
      names: new Map(),
      answers: [{ sheetId: "sh1", partId: "s", file: "fileAAAAAAAAAAAA", sentAt: "2026-12-13T04:00:00Z", sentCount: 1 }],
    });
    expect(m.grades).toEqual([
      { grade: "A", count: 1 },
      { grade: "F", count: 1 },
    ]);
    // The one-paper student keeps 10 as their final mark.
    expect([m.complete, m.average, m.passRate]).toEqual([2, 47.5, 50]);
    expect(m.online).toEqual([{ sheetId: "sh1", partId: "s", name: "Student 1", no: "990001", sentAt: "2026-12-13T04:00:00Z", mark: "40" }]);
  });
});
