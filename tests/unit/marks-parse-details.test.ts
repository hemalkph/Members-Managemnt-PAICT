import { describe, expect, test } from "vitest";
import { parseDetailsFile, parseDetailsSheets } from "@/lib/marks/parse-details";

const HEADER = ["Student name", "Email", "Student index", "Exam year", "District", "Papers written"];
const sheet = (...rows: string[][]) => [{ name: "Students", rows }];

describe("the student details file", () => {
  test("reads the LMS columns", () => {
    const out = parseDetailsSheets(
      sheet(
        HEADER,
        ["Nadee Example", " Nadee@Example.test ", "990001.0", "2027 A/L", "Galle", "4"],
        ["Kasun Madeup", "k@example.test", "", "2026 A/L", "Kandy", ""],
      ),
    );
    expect(out.problems).toEqual([]);
    expect(out.rows).toEqual([
      {
        rowNo: 2,
        name: "Nadee Example",
        email: "nadee@example.test",
        studentNo: "990001",
        year: 2027,
        district: "Galle",
        papers: 4,
      },
      {
        rowNo: 3,
        name: "Kasun Madeup",
        email: "k@example.test",
        studentNo: "",
        year: 2026,
        district: "Kandy",
        papers: null,
      },
    ]);
    expect(out.years).toEqual([
      { year: 2027, count: 1, noId: 0 },
      { year: 2026, count: 1, noId: 1 },
    ]);
  });

  test("columns can be in any order, in any case, with a title row above and other sheets around", () => {
    const out = parseDetailsSheets([
      { name: "Summary", rows: [["Total", "1"]] },
      {
        name: "Export",
        rows: [
          ["RFP students"],
          ["EMAIL ADDRESS", "Exam Year", "student id", "FULL NAME"],
          ["a@example.test", "2027", "990002", "Amara Example"],
        ],
      },
    ]);
    expect(out.rows).toEqual([
      {
        rowNo: 3,
        name: "Amara Example",
        email: "a@example.test",
        studentNo: "990002",
        year: 2027,
        district: "",
        papers: null,
      },
    ]);
  });

  test("rows that cannot be used are named, and the rest still load", () => {
    const out = parseDetailsSheets(
      sheet(
        HEADER,
        ["Nadee Example", "", "990001", "2027 A/L", "", ""],
        ["", "b@example.test", "", "2027 A/L", "", ""],
        ["Kasun Madeup", "c@example.test", "", "soon", "", ""],
        ["Amara Example", "d@example.test", "", "2027 A/L", "", ""],
      ),
    );
    expect(out.problems).toEqual([
      "Nadee Example has no email",
      "b@example.test has no name",
      "Kasun Madeup has no exam year",
    ]);
    expect(out.rows.map((r) => r.email)).toEqual(["d@example.test"]);
  });

  test("a student listed once for every class is one student", () => {
    const out = parseDetailsSheets(
      sheet(
        HEADER,
        ["Nadee Example", "n@example.test", "990001", "2027 A/L", "", "4"],
        ["Kasun Madeup", "k@example.test", "990002", "2027 A/L", "Kandy", ""],
        ["NADEE  example", "N@example.test", "", "2027 A/L", "Galle", "6"],
        ["Nadee Example", "n@example.test", "990001", "2027 A/L", "Galle", ""],
      ),
    );
    expect(out.problems).toEqual([]);
    expect(out.repeats).toBe(2);
    expect(out.rows).toHaveLength(2);
    expect(out.rows[0]).toEqual({
      rowNo: 2,
      name: "Nadee Example",
      email: "n@example.test",
      studentNo: "990001",
      year: 2027,
      district: "Galle",
      papers: 6,
    });
    expect(out.years).toEqual([{ year: 2027, count: 2, noId: 0 }]);
  });

  test("repeated rows that disagree on the ID or the year are held back", () => {
    const out = parseDetailsSheets(
      sheet(
        HEADER,
        ["Nadee Example", "n@example.test", "990001", "2027 A/L", "", ""],
        ["Nadee Example", "n@example.test", "", "2027 A/L", "", ""],
        ["Nadee Example", "n@example.test", "990009", "2027 A/L", "", ""],
        ["Kasun Madeup", "k@example.test", "990002", "2026 A/L", "", ""],
        ["Kasun Madeup", "k@example.test", "990002", "2027 A/L", "", ""],
      ),
    );
    expect(out.rows).toEqual([]);
    expect(out.repeats).toBe(0);
    expect(out.problems).toEqual([
      "Nadee Example has different details on different rows, n@example.test",
      "Kasun Madeup has different details on different rows, k@example.test",
    ]);
  });

  test("the same email or ID twice in the file is held back, even far apart", () => {
    const out = parseDetailsSheets(
      sheet(
        HEADER,
        ["Nadee Example", "a@example.test", "990001", "2027", "", ""],
        ["Nadee Again", "A@example.test", "", "2027", "", ""],
        ["Kasun Madeup", "c@example.test", "990003", "2027", "", ""],
        ["Amara Example", "d@example.test", "990003", "2026", "", ""],
      ),
    );
    expect(out.rows).toEqual([]);
    expect(out.problems).toEqual([
      "Nadee Example and Nadee Again have the same email, a@example.test",
      "Kasun Madeup and Amara Example have the same student ID, 990003",
    ]);
  });

  test("one odd cell never stops the file", () => {
    const out = parseDetailsSheets(
      sheet(
        HEADER,
        ["Nadee Example", "a@example.test", "990001", "2027", "Galle", "94771234567"],
        ["x".repeat(181), "b@example.test", "", "2027", "", ""],
        ["Kasun Madeup", "c@example.test", "9".repeat(31), "2027", "", ""],
        ["Amara Example", "d@example.test", "", "2027", "y".repeat(81), ""],
      ),
    );
    expect(out.rows.map((r) => [r.name, r.papers])).toEqual([["Nadee Example", null]]);
    expect(out.problems).toEqual([
      "b@example.test has a name that is too long",
      "Kasun Madeup has an ID that is too long",
      "Amara Example has a district that is too long",
    ]);
  });

  test("knows other names for the ID column, and says when there is none", () => {
    for (const name of ["Index No", "Index No.", "Student No", "Student number", "ID no"]) {
      const out = parseDetailsSheets(sheet(["Name", "Email", name, "Year"], ["A", "a@example.test", "990001", "2027"]));
      expect(out, name).toMatchObject({ hasIds: true, rows: [{ studentNo: "990001" }] });
    }
    expect(parseDetailsSheets(sheet(["Name", "Email", "Year"], ["A", "a@example.test", "2027"])).hasIds).toBe(false);
  });

  test("says which column is missing", () => {
    expect(() => parseDetailsSheets(sheet(["Student name", "Exam year"], ["A", "2027"]))).toThrow(
      "This file has no Email column",
    );
    expect(() => parseDetailsSheets(sheet(["Email", "Exam year"], ["a@example.test", "2027"]))).toThrow(
      "This file has no Student name column",
    );
    expect(() => parseDetailsSheets(sheet(["Email", "Student name"], ["a@example.test", "A"]))).toThrow(
      "This file has no Exam year column",
    );
    expect(() => parseDetailsSheets(sheet(["Hello"]))).toThrow("This file has no Email column");
  });

  test("reads a CSV, and refuses other files", async () => {
    const csv = new TextEncoder().encode("﻿Student name,Email,Exam year\r\nනදී උදාහරණ,n@example.test,2027 A/L\r\n");
    expect((await parseDetailsFile("List.CSV", csv.buffer as ArrayBuffer)).rows[0]).toMatchObject({
      name: "නදී උදාහරණ",
      year: 2027,
    });
    await expect(parseDetailsFile("list.pdf", new ArrayBuffer(4))).rejects.toThrow(
      "Choose an Excel (.xlsx) or CSV file",
    );
  });
});
