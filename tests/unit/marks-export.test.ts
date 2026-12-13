import { describe, expect, test } from "vitest";
import { buildExport, columnsFor, EVERYONE, readColumns, setupProblem, toFile, type ExportSetup } from "@/lib/marks/export";
import { DEFAULT_GRADES, DEFAULT_PASS } from "@/lib/marks/score";
import { entryOf, type ExamConfig, type SheetRow } from "@/lib/marks/types";

const config: ExamConfig = {
  examId: "e",
  label: "RFP 07",
  year: 2027,
  parts: [
    { id: "m", name: "MCQ", max: 50, kind: "mcq" },
    { id: "s", name: "SE & Essay", max: 50, kind: "essay" },
  ],
  passPercent: DEFAULT_PASS,
  grades: DEFAULT_GRADES,
  state: "open",
};
type Mark = number | "missing" | null;
const row = (no: string | null, name: string, mcq: Mark, essay: Mark, more: Partial<SheetRow> = {}): SheetRow => {
  const base: SheetRow = {
    student: { id: name, no, name, district: "Galle", year: 2027, centreId: null, toCheck: false },
    sheetId: name,
    centreId: null,
    remarks: "",
    addedBy: null,
    entries: {},
    ...more,
  };
  for (const [partId, mark] of [["m", mcq], ["s", essay]] as const)
    if (mark !== null)
      base.entries[partId] = {
        ...entryOf(base, partId),
        status: mark === "missing" ? "missing" : "marked",
        marks: mark === "missing" ? null : mark,
        markedBy: "nadee",
        markedAt: "2026-12-12T20:00:00Z",
      };
  return base;
};
const about = {
  config,
  halls: new Map([["online", "Online"], ["hall", "Homagama"]]),
  people: new Map([["nadee", "Nadee Silva"]]),
  emails: new Map([["Anna", "anna@example.test"]]),
};
const lms = columnsFor("lms", config);
const setup = (kind: "lms" | "excel", more: Partial<ExportSetup> = {}): ExportSetup => ({
  kind,
  columns: lms,
  filters: EVERYONE,
  sort: "no",
  ...more,
});
const cols = (...keys: string[]) => keys.map((key) => ({ key, heading: key }));

describe("the LMS file", () => {
  test("is the owner's sample, byte for byte", () => {
    const rows = [row("990003", "Cara", 41, 40), row("990001", "Anna", 38, 30), row("990002", "Bella", 24, 30)];
    const table = buildExport(rows, setup("lms"), about);
    expect(toFile("lms", table)).toBe('"Index","Marks"\n"990001","68"\n"990002","54"\n"990003","81"');
  });

  test("one paper is the final mark, and a half mark stays", () => {
    const rows = [row("990001", "Anna", 30, "missing"), row("990002", "Bella", 20.5, 21.25)];
    expect(buildExport(rows, setup("lms"), about).cells).toEqual([["990001", "30"], ["990002", "41.75"]]);
  });

  test("names everyone left out, with the reason", () => {
    const rows = [
      row(null, "Zara", 20, 20),
      row("990002", "Bella", 20, null),
      row("990003", "Cara", "missing", "missing"),
      row("990004", "Dina", null, null),
      row("990005", "Ella", 0, 0),
    ];
    const table = buildExport(rows, setup("lms"), about);
    expect(table.cells).toEqual([["990005", "0"]]);
    expect(table.leftOut).toEqual([
      { id: "Bella", name: "Bella", reason: "One paper is not marked yet" },
      { id: "Cara", name: "Cara", reason: "Did not write" },
      { id: "Dina", name: "Dina", reason: "Not marked yet" },
      { id: "Zara", name: "Zara", reason: "No Student ID" },
    ]);
  });

  test("with only the MCQ mark, a student who did not write it is left out", () => {
    const columns = [{ key: "index", heading: "Index" }, { key: "part:MCQ", heading: "Marks" }];
    const table = buildExport([row("990001", "Anna", "missing", 40), row("990002", "Bella", 20, 40)], setup("lms", { columns }), about);
    expect(table.cells).toEqual([["990002", "20"]]);
    expect(table.leftOut).toEqual([{ id: "Anna", name: "Anna", reason: "No mark for MCQ" }]);
  });
});

describe("the Excel file", () => {
  const rows = [
    row("990001", "Anna", 40, 38, { centreId: "online" }),
    row("990002", "Bella", 30, "missing", { centreId: "hall", remarks: "Came late" }),
    row("990003", "Cara", 20, null),
    row("990004", "Dina", 40, 38, { centreId: "hall" }),
  ];
  test("has every column", () => {
    const all = cols(...columnsFor("excel", config, true).map((c) => c.key));
    const { cells } = buildExport(rows, setup("excel", { columns: all }), about);
    expect(Object.fromEntries(all.map((c, i) => [c.key, cells[0][i]]))).toEqual({
      index: "990001", name: "Anna", email: "anna@example.test", formEmail: "", year: "2027", district: "Galle", hall: "Online",
      "part:MCQ": "40", "part:SE & Essay": "38", final: "78", wrote: "Full paper", grade: "A", result: "Pass",
      rank: "1", hallRank: "1", status: "Done", remarks: "", markedBy: "Nadee Silva", markedOn: "2026-12-13",
    });
    const bella = Object.fromEntries(all.map((c, i) => [c.key, cells[1][i]]));
    expect(bella).toMatchObject({ "part:SE & Essay": "Did not write", final: "30", wrote: "MCQ only", grade: "F", result: "Fail", rank: "3", hallRank: "2", remarks: "Came late", email: "" });
    const cara = Object.fromEntries(all.map((c, i) => [c.key, cells[2][i]]));
    expect(cara).toMatchObject({ "part:MCQ": "20", "part:SE & Essay": "", final: "", grade: "", result: "", rank: "", status: "One paper left", hall: "" });
  });

  const names = (filters: Partial<ExportSetup["filters"]>, sort: ExportSetup["sort"] = "no") =>
    buildExport(rows, setup("excel", { columns: cols("name"), filters: { ...EVERYONE, ...filters }, sort }), about).cells.flat();
  test("filters", () => {
    expect(names({})).toEqual(["Anna", "Bella", "Cara", "Dina"]);
    expect(names({ status: "done" })).toEqual(["Anna", "Bella", "Dina"]);
    expect(names({ status: "open" })).toEqual(["Cara"]);
    expect(names({ wrote: "full" })).toEqual(["Anna", "Dina"]);
    expect(names({ wrote: "one" })).toEqual(["Bella"]);
    expect(names({ wrote: "essay" })).toEqual([]);
    expect(names({ result: "fail" })).toEqual(["Bella"]);
    expect(names({ grades: ["A", "F"], halls: ["hall"] })).toEqual(["Bella", "Dina"]);
    expect(names({ halls: [""] })).toEqual(["Cara"]);
    expect(names({ from: 30, to: 77.5 })).toEqual(["Bella"]);
  });
  test("a filter never changes the rank, and a shared rank stays shared", () => {
    const { cells } = buildExport(rows, setup("excel", { columns: cols("name", "rank"), filters: { ...EVERYONE, halls: ["hall"] }, sort: "rank" }), about);
    expect(cells).toEqual([["Dina", "1"], ["Bella", "3"]]);
  });
  test("sorts by rank with the unfinished last, and by hall with no hall last", () => {
    expect(names({}, "rank")).toEqual(["Anna", "Dina", "Bella", "Cara"]);
    expect(names({}, "hall")).toEqual(["Bella", "Dina", "Anna", "Cara"]);
  });
  test("keeps the chosen order and headings, opens Sinhala in Excel, and never runs a formula", () => {
    const odd = [row("990001", "=1+1", 10, 10), row("990002", "නදී, K", 10, 10, { remarks: "-5" })];
    const columns = [{ key: "name", heading: "Student" }, { key: "final", heading: "Out of 100" }, { key: "remarks", heading: "Remarks" }];
    expect(toFile("excel", buildExport(odd, setup("excel", { columns }), about))).toBe(
      "﻿Student,Out of 100,Remarks\r\n'=1+1,20,\r\n\"නදී, K\",20,-5\r\n",
    );
  });
});

describe("the chosen columns", () => {
  test("need different headings that are not empty", () => {
    expect(setupProblem(setup("lms"))).toBeNull();
    expect(setupProblem(setup("lms", { columns: [] }))).toBe("Choose a column");
    expect(setupProblem(setup("lms", { columns: [{ key: "index", heading: " " }] }))).toBe("Every column needs a heading");
    expect(setupProblem(setup("lms", { columns: [{ key: "index", heading: "Marks" }, { key: "final", heading: "marks " }] }))).toBe("Two columns have the heading marks");
  });
  test("an LMS file needs the Student ID and a mark", () => {
    expect(setupProblem(setup("lms", { columns: cols("index", "name") }))).toBe("An LMS file needs the Student ID and a mark");
    expect(setupProblem(setup("lms", { columns: cols("final") }))).toBe("An LMS file needs the Student ID and a mark");
    expect(setupProblem(setup("excel", { columns: cols("name") }))).toBeNull();
  });
  test("are remembered, without papers this exam does not have", () => {
    const kept = [{ key: "index", heading: "ID" }, { key: "part:Practical", heading: "P" }, { key: "index", heading: "Again" }];
    expect(readColumns(JSON.stringify(kept), "lms", config)).toEqual([{ key: "index", heading: "ID" }]);
    for (const bad of [null, "", "{", "[]", '[{"key":1}]']) expect(readColumns(bad, "lms", config)).toEqual(lms);
  });
});

describe("emails in the Excel file", () => {
  test("the LMS email and the Form emails stay apart, and an email is never written twice", () => {
    const rows = [row("990001", "Anna", 30, 30), row("990002", "Bella", 20, 20)];
    const table = buildExport(rows, setup("excel", { columns: cols("index", "email", "formEmail") }), {
      ...about,
      formEmails: new Map([
        ["Anna", ["anna@example.test", "anna.form@example.test"]],
        ["Bella", ["bella@example.test"]],
      ]),
    });
    expect(table.cells).toEqual([
      ["990001", "anna@example.test", "anna.form@example.test"],
      ["990002", "", "bella@example.test"],
    ]);
  });
});

