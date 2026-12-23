import { describe, expect, it } from "vitest";
import {
  AL_EVERYONE,
  alAllColumns,
  alCells,
  alFiltersInWords,
  alHasCalls,
  alHasContacts,
  alUsualColumns,
  pickAlStudents,
  readAlColumns,
  toAlCsv,
  withoutContacts,
} from "@/lib/al-results/export";
import { NO_CALLS } from "@/lib/al-results/calls";
import type { AlStudent } from "@/lib/al-results/types";
import { makeStudent } from "./al-fixtures";

const CONTACTS = ["nic", "mobile", "whatsapp", "email"];
const names = new Map([["m1", "Member Example"]]);
let n = 0;
const found = (o: Partial<AlStudent>) =>
  makeStudent({ id: `s${++n}`, fullName: `Example ${n}`, checkStatus: "found", resultSource: "doenets_paste", ...o });
const keys = (list: { key: string }[]) => list.map((c) => c.key);
const cols = (...list: string[]) => alAllColumns(true).filter((c) => list.includes(c.key));

describe("A/L export columns", () => {
  it("offers contact columns to editors only, and never starts with them", () => {
    expect(keys(alAllColumns(true))).toEqual(expect.arrayContaining(CONTACTS));
    for (const key of CONTACTS) {
      expect(keys(alAllColumns(false))).not.toContain(key);
      expect(keys(alUsualColumns("xlsx"))).not.toContain(key);
      expect(keys(alUsualColumns("csv"))).not.toContain(key);
    }
  });

  it("gives back the kept columns in their order with their new headings", () => {
    const saved = JSON.stringify([{ key: "z", heading: "Z" }, { key: "name", heading: "Student" }]);
    expect(readAlColumns(saved, "csv", false)).toEqual([{ key: "z", heading: "Z" }, { key: "name", heading: "Student" }]);
  });

  it("drops contacts from kept columns, repeats and columns it doesn't know", () => {
    const saved = JSON.stringify([
      { key: "email", heading: "Email" },
      { key: "name", heading: "Name" },
      { key: "name", heading: "Again" },
      { key: "gone", heading: "Gone" },
    ]);
    expect(readAlColumns(saved, "xlsx", false)).toEqual([{ key: "name", heading: "Name" }]);
    // Nobody's contact columns are kept for next time, editors' included.
    expect(keys(withoutContacts(alAllColumns(true)))).toEqual(keys(alAllColumns(false)));
    expect(alHasContacts([{ key: "email", heading: "Mail" }])).toBe(true);
    expect(alHasContacts(alUsualColumns("csv"))).toBe(false);
  });

  it("starts with the usual columns when nothing good is kept", () => {
    for (const saved of [null, "", "not json", "[]", "{}", "[null]"]) {
      expect(readAlColumns(saved, "xlsx", true)).toEqual(alUsualColumns("xlsx"));
    }
  });
});

describe("students in the A/L export", () => {
  const list = [
    found({ fullName: "Low", ictGrade: "B", zScore: -0.5, stream: "Commerce", district: "Galle", islandRank: 5, districtRank: 100 }),
    found({ fullName: "High", ictGrade: "A", zScore: 2, stream: "Arts", district: "Kandy", islandRank: 900, districtRank: 101 }),
    found({ fullName: "No Z", ictGrade: "A", zScore: null, stream: "Arts", district: "Colombo", islandRank: null }),
    makeStudent({ id: "w", fullName: "Waiting", ictGrade: "", district: "Badulla" }),
  ];
  const pick = (more: Partial<typeof AL_EVERYONE>, sort: Parameters<typeof pickAlStudents>[2] = "z") =>
    pickAlStudents(list, { ...AL_EVERYONE, ...more }, sort).map((s) => s.fullName);

  it("keeps everyone at first, highest Z-score first and no Z-score last", () => {
    expect(pick({})).toEqual(["High", "Low", "No Z", "Waiting"]);
  });

  it("filters by status, grades, streams, district and Z-score", () => {
    expect(pick({ status: "collected" })).toEqual(["High", "Low", "No Z"]);
    expect(pick({ status: "waiting" })).toEqual(["Waiting"]);
    expect(pick({ grades: ["A"] })).toEqual(["High", "No Z"]);
    expect(pick({ streams: ["Commerce", "Arts"], grades: ["B"] })).toEqual(["Low"]);
    expect(pick({ district: "Kandy" })).toEqual(["High"]);
    expect(pick({ z: { from: -1, to: 1 } })).toEqual(["Low"]);
    expect(pick({ z: { from: 0, to: null } })).toEqual(["High"]);
  });

  it("filters by district and island rank, both ends included and students without one left out", () => {
    expect(pick({ districtRank: { from: 1, to: 100 } })).toEqual(["Low"]);
    expect(pick({ districtRank: { from: null, to: 101 } })).toEqual(["High", "Low"]);
    expect(pick({ islandRank: { from: 6, to: null } })).toEqual(["High"]);
    expect(pick({ districtRank: { from: 1, to: 200 }, islandRank: { from: 1, to: 100 } })).toEqual(["Low"]);
  });

  it("gives everyone in the ranks, however many share one", () => {
    const many = [...Array(244)].map((_, i) => found({ fullName: `Rank ${i}`, districtRank: 1 + (i % 100), zScore: i / 100 }));
    const picked = pickAlStudents([...many, found({ districtRank: 101 })], { ...AL_EVERYONE, districtRank: { from: 1, to: 100 } }, "districtRank");
    expect(picked).toHaveLength(244);
    expect(picked.slice(0, 4).map((s) => [s.districtRank, s.fullName])).toEqual([[1, "Rank 200"], [1, "Rank 100"], [1, "Rank 0"], [2, "Rank 201"]]);
  });

  it("orders by island rank, name or district", () => {
    expect(pick({}, "island")).toEqual(["Low", "High", "No Z", "Waiting"]);
    expect(pick({}, "name")).toEqual(["High", "Low", "No Z", "Waiting"]);
    expect(pick({}, "districtRank")).toEqual(["Low", "High", "No Z", "Waiting"]);
    expect(pick({}, "district")).toEqual(["Waiting", "No Z", "Low", "High"]);
    // Inside a district the best rank comes first.
    const galle = [found({ fullName: "A", district: "Galle", districtRank: 9 }), found({ fullName: "B", district: "Galle", districtRank: 2 })];
    expect(pickAlStudents(galle, AL_EVERYONE, "district").map((s) => s.fullName)).toEqual(["B", "A"]);
  });
});

describe("the filters in words", () => {
  it("says which students were picked, for the Summary sheet", () => {
    expect(alFiltersInWords(AL_EVERYONE)).toBe("");
    expect(
      alFiltersInWords({ ...AL_EVERYONE, status: "collected", grades: ["A", "B"], streams: ["Commerce"], district: "Kandy", z: { from: -0.5, to: null } }),
    ).toBe("results collected, ICT A or B, Commerce, Kandy, Z-score from -0.5");
    expect(alFiltersInWords({ ...AL_EVERYONE, z: { from: 1, to: 2 }, districtRank: { from: 1, to: 100 }, islandRank: { from: null, to: 50 } })).toBe(
      "Z-score 1 to 2, district rank 1 to 100, island rank up to 50",
    );
  });
});

describe("the A/L CSV", () => {
  it("has the chosen columns, headings and order", () => {
    const csv = toAlCsv([found({ fullName: "Example One", zScore: 1.5 })], [
      { key: "z", heading: " Z " },
      { key: "name", heading: "Student" },
      { key: "assigned", heading: "Checker" },
    ], names);
    expect(csv.replace("\uFEFF", "").trim().split(/\r?\n/)).toEqual(["Z,Student,Checker", "1.5000,Example One,Member Example"]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
  });

  it("keeps formulas as text and negative Z-scores as numbers", () => {
    const csv = toAlCsv([found({ fullName: '=HYPERLINK("bad")', zScore: -0.5123, followupNotes: "+cmd|note" })], cols("name", "z", "notes"), names);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("'+cmd|note");
    expect(csv).toContain(",-0.5123,");
  });

  it("lists subjects together or one by one", () => {
    const s = found({ subjects: [{ name: "Physics", grade: "b" }, { name: "ICT", grade: "A" }] });
    expect(alCells([s], cols("subjects", "subject2", "grade2", "subject3"), names)).toEqual([["Physics B, ICT A", "ICT", "A", ""]]);
  });
});

describe("the call columns", () => {
  const CALLS = ["callStatus", "callAttempts", "lastCalled", "lastCaller", "publishOk", "photoReceived"];
  const list = [found({ id: "called" }), found({ id: "new" })];
  const calls = new Map([
    ["called", { ...NO_CALLS, status: "Answered", attempts: 2, lastCalled: "2026-12-23 10:15", lastCaller: "=Nimal", publishOk: false, photoReceived: true }],
  ]);

  it("are offered to everyone but not chosen at first, and are not contact details", () => {
    expect(keys(alAllColumns(false))).toEqual(expect.arrayContaining(CALLS));
    expect(alHasCalls(alUsualColumns("xlsx"))).toBe(false);
    expect(alHasCalls(alUsualColumns("csv"))).toBe(false);
    expect(alHasCalls(cols("callStatus"))).toBe(true);
    expect(alHasContacts(cols(...CALLS))).toBe(false);
  });

  it("say who was called and who was not", () => {
    expect(alCells(list, cols(...CALLS), names, calls)).toEqual([
      ["Answered", "2", "2026-12-23 10:15", "=Nimal", "No", "Yes"],
      ["Not called", "0", "", "", "Not asked", "No"],
    ]);
    // A caller's name is typed on the no-login page, so it must never run as a formula.
    expect(toAlCsv(list, cols("lastCaller"), names, calls)).toContain("'=Nimal");
  });

  it("stay empty until the calls are read, never a wrong Not called", () => {
    expect(alCells(list, cols(...CALLS), names)).toEqual([Array(6).fill(""), Array(6).fill("")]);
  });
});
