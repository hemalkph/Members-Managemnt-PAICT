import { describe, expect, it } from "vitest";
import { computeAlAnalytics } from "@/lib/al-results/analytics";
import { AL_EVERYONE, alAllColumns, alUsualColumns, pickAlStudents } from "@/lib/al-results/export";
import { callResult, NO_CALLS } from "@/lib/al-results/calls";
import type { AlStudent, AlTeamMember } from "@/lib/al-results/types";
import { buildAlWorkbook, DEFAULT_AL_SHEETS, rankByZ, type AlSheet, type AlWorkbookSheets } from "@/lib/al-results/workbook";
import { makeStudent } from "./al-fixtures";

const NOW = new Date("2026-12-22T09:30:00Z");
const team: AlTeamMember[] = [{ id: "m1", fullName: "Member Example", isAdmin: false, isHelper: false }];
const CONTACTS = ["Mobile", "WhatsApp", "Email", "NIC"];

let n = 0;
const found = (o: Partial<AlStudent>) =>
  makeStudent({ id: `s${++n}`, fullName: `Example ${n}`, checkStatus: "found", resultSource: "doenets_paste", ...o });
const build = (students: AlStudent[], sheets: Partial<AlWorkbookSheets> = {}, columns = alUsualColumns("xlsx")) =>
  buildAlWorkbook({
    title: "2026 batch",
    examYear: 2026,
    exportedBy: "Editor Example",
    studentsLabel: "All students",
    students: pickAlStudents(students, AL_EVERYONE, "z"),
    team,
    sheets: { ...DEFAULT_AL_SHEETS, ...sheets },
    columns,
    now: NOW,
  });
const sheet = (all: AlSheet[], name: string) => all.find((s) => s.name === name)!;
const headers = (s: AlSheet) => s.columns.map((c) => c.header);

describe("rankByZ", () => {
  it("shares a rank for equal Z-scores and orders them by island rank, then name", () => {
    const list = [
      found({ fullName: "Low", zScore: 1.2 }),
      found({ fullName: "Tie B", zScore: 1.5, islandRank: 900 }),
      found({ fullName: "None", zScore: null, islandRank: 1 }),
      found({ fullName: "Top", zScore: 2.1 }),
      found({ fullName: "Tie A", zScore: 1.5, islandRank: 40 }),
    ];
    expect(rankByZ(list).map((r) => [r.rank, r.student.fullName])).toEqual([
      [1, "Top"],
      [2, "Tie A"],
      [2, "Tie B"],
      [4, "Low"],
    ]);
  });

  it("ranks negative Z-scores below positive ones", () => {
    expect(rankByZ([found({ zScore: -0.3 }), found({ zScore: 0.1 })]).map((r) => r.student.zScore)).toEqual([0.1, -0.3]);
  });
});

describe("the A/L workbook", () => {
  it("lists everyone when there are fewer than the Top size, and ties on the last place stay together", () => {
    const list = [...Array(37)].map((_, i) => found({ zScore: 2 - Math.min(i, 9) / 10 - (i > 11 ? i / 100 : 0) }));
    const all = build(list);
    expect(sheet(all, "Top 200").rows).toHaveLength(37);
    // Places 10, 11 and 12 have the same Z-score.
    expect(sheet(all, "Top 10").rows.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 10]);
  });

  it("still opens when no one has a Z-score", () => {
    const top = sheet(build([found({ ictGrade: "A" })]), "Top 10");
    expect(top.rows).toEqual([]);
    expect(top.intro).toContain("No students with a Z-score yet");
  });

  it("counts and lists ICT A, then B", () => {
    const s = sheet(
      build([
        found({ fullName: "B one", ictGrade: "B", zScore: 1.9 }),
        found({ fullName: "A none", ictGrade: "A", zScore: null }),
        found({ fullName: "A two", ictGrade: "A", zScore: 1.1 }),
        found({ fullName: "C one", ictGrade: "C", zScore: 2.5 }),
        makeStudent({ id: "waiting", ictGrade: "" }),
      ]),
      "ICT A and B",
    );
    expect(s.rows.map((r) => r.name)).toEqual(["A two", "A none", "B one"]);
    expect(s.intro).toEqual(["ICT A: 2", "ICT B: 1", "Together: 3 of 4 ICT grades (75%)"]);
  });

  it("leaves contact details out of every sheet unless asked for", () => {
    const list = [found({ ictGrade: "A", zScore: 1 }), makeStudent({ id: "waiting" })];
    const everything = { notCollected: true };
    const plain = build(list, everything);
    for (const s of plain) for (const c of CONTACTS) expect(headers(s)).not.toContain(c);
    const text = JSON.stringify(plain);
    for (const secret of ["0771234567", "one@example.com", "200709805432"]) expect(text).not.toContain(secret);

    const full = build(list, everything, alAllColumns(true));
    for (const name of ["ICT A and B", "Top 10", "All results", "Not collected yet"]) {
      expect(headers(sheet(full, name))).toEqual(expect.arrayContaining(CONTACTS));
    }
  });

  it("uses the chosen columns, headings and order on every student sheet, with Rank first on Top lists", () => {
    const columns = [
      { key: "z", heading: "Z" },
      { key: "name", heading: " Student " },
    ];
    const all = build([found({ fullName: "One", ictGrade: "A", zScore: 1 }), makeStudent({ id: "w" })], { notCollected: true }, columns);
    for (const name of ["ICT A and B", "All results", "Not collected yet"]) expect(headers(sheet(all, name))).toEqual(["Z", "Student"]);
    expect(headers(sheet(all, "Top 10"))).toEqual(["Rank", "Z", "Student"]);
    expect(sheet(all, "Top 10").rows).toEqual([{ rank: 1, z: 1, name: "One" }]);
    // The sheets that count students keep their own columns.
    expect(headers(sheet(all, "Districts"))[0]).toBe("District");
  });

  it("keeps the order it is given, but Top lists always go by Z-score", () => {
    const list = pickAlStudents(
      [found({ fullName: "B", ictGrade: "A", zScore: 2 }), found({ fullName: "A", ictGrade: "A", zScore: 1 })],
      AL_EVERYONE,
      "name",
    );
    const all = buildAlWorkbook({
      title: "2026 batch", examYear: 2026, exportedBy: "", studentsLabel: "", students: list, team,
      sheets: DEFAULT_AL_SHEETS, columns: alUsualColumns("xlsx"), now: NOW,
    });
    const order = (name: string) => sheet(all, name).rows.map((r) => r.name);
    expect(order("All results")).toEqual(["A", "B"]);
    expect(order("ICT A and B")).toEqual(["A", "B"]);
    expect(order("Top 10")).toEqual(["B", "A"]);
  });

  it("gives the same numbers as Analytics", () => {
    const list = [
      found({ ictGrade: "A", zScore: 2, district: "Galle", stream: "Commerce" }),
      found({ ictGrade: "F", zScore: 0 }),
      makeStudent({ id: "waiting" }),
    ];
    const a = computeAlAnalytics(list, team, NOW);
    const all = build(list);
    const count = (measure: string) => sheet(all, "Summary").rows.find((r) => r.measure === measure)?.count;
    expect([count("Students"), count("Results collected"), count("A"), count("F")]).toEqual([
      a.totalStudents,
      a.collectedCount,
      a.ictACount,
      a.ictFCount,
    ]);
    expect(sheet(all, "Districts").rows).toHaveLength(a.byDistrict.length);
    expect(sheet(all, "Streams").rows).toHaveLength(a.byStream.length);
    expect(sheet(all, "Team").rows).toHaveLength(a.teamProgress.length);
    // Sri Lanka time, not the computer's.
    expect(sheet(all, "Summary").intro.join(" ")).toContain("2026-12-22 15:00");
    expect(sheet(all, "Summary").tiles?.map((t) => t.value)).toEqual([
      a.totalStudents,
      a.collectedCount,
      a.ictACount,
      a.ictBCount,
    ]);
  });

  it("keeps every district, past 25", () => {
    const list = [...Array(30)].map((_, i) => found({ district: `District ${i}` }));
    expect(sheet(build(list), "Districts").rows).toHaveLength(30);
  });

  it("splits collected students from the ones still to follow up", () => {
    const all = build([found({ fullName: "Done" }), makeStudent({ id: "w", fullName: "Waiting" })], { notCollected: true });
    expect(sheet(all, "All results").rows.map((r) => r.name)).toEqual(["Done"]);
    expect(sheet(all, "Not collected yet").rows.map((r) => [r.name, r.status, r.assigned])).toEqual([
      ["Waiting", "Not checked", "Member Example"],
    ]);
  });

  it("puts the call columns on the student sheets, with tries as a number", () => {
    const all = buildAlWorkbook({
      title: "2026 batch",
      examYear: 2026,
      exportedBy: "Editor Example",
      studentsLabel: "All students",
      students: [found({ id: "called", zScore: 2 }), found({ id: "new", zScore: 1 })],
      team,
      sheets: DEFAULT_AL_SHEETS,
      columns: [{ key: "callStatus", heading: "Call" }, { key: "callAttempts", heading: "Tries" }],
      calls: new Map([["called", { ...NO_CALLS, status: "Busy or switched off", attempts: 2 }]]),
      now: NOW,
    });
    expect(headers(sheet(all, "Top 50"))).toEqual(["Rank", "Call", "Tries"]);
    expect(sheet(all, "Top 50").rows).toEqual([
      { rank: 1, callStatus: "Busy or switched off", callAttempts: 2 },
      { rank: 2, callStatus: "Not called", callAttempts: 0 },
    ]);
  });

  it("lists ranks 1 to 100 for calling, best rank first, with numbers to tap", () => {
    const list = [
      found({ id: "far", fullName: "Rank 101", districtRank: 101, islandRank: 100, zScore: 1 }),
      found({ id: "low", fullName: "First, lower Z", districtRank: 1, islandRank: 900, zScore: 1.4 }),
      found({ id: "two", fullName: "Second", districtRank: 2, islandRank: 7, zScore: 2.5 }),
      found({ id: "high", fullName: "First, higher Z", districtRank: 1, islandRank: null, zScore: 1.9, mobile: "", whatsapp: "" }),
      found({ id: "none", fullName: "No rank" }),
      makeStudent({ id: "waiting", fullName: "Not collected", districtRank: 1 }),
    ];
    expect(build(list).map((s) => s.name)).not.toContain("District rank calls");

    const calls = new Map([["two", { ...NO_CALLS, status: "Busy or switched off" }]]);
    const all = buildAlWorkbook({
      title: "2026 batch", examYear: 2026, exportedBy: "", studentsLabel: "", students: list, team,
      sheets: { ...DEFAULT_AL_SHEETS, callDistrict: true, callIsland: true }, columns: alUsualColumns("xlsx"), calls, now: NOW,
    });
    const district = sheet(all, "District rank calls");
    expect(headers(district).slice(0, 6)).toEqual(["District rank", "Name", "Mobile", "WhatsApp", "Call result", "Stream"]);
    // The rank and the name are not there twice.
    expect(new Set(headers(district)).size).toBe(headers(district).length);
    expect(district.rows.map((r) => [r.rank, r.name, r.callResult])).toEqual([
      [1, "First, higher Z", "Need to call"],
      [1, "First, lower Z", "Need to call"],
      [2, "Second", "Not answered"],
    ]);
    expect(district.rows[0].mobile).toBeNull();
    expect(district.rows[1].mobile).toMatchObject({ href: "tel:+94771234567" });
    expect(district.rows[1].whatsapp).toMatchObject({ href: expect.stringContaining("phone=94771234567") });
    expect(sheet(all, "Island rank calls").rows.map((r) => [r.rank, r.name])).toEqual([[7, "Second"], [100, "Rank 101"]]);
  });

  it("makes the call lists follow the ranks chosen for the file", () => {
    const students = [100, 101, 250, 251].map((districtRank) => found({ districtRank }));
    const make = (ranks?: Parameters<typeof buildAlWorkbook>[0]["ranks"]) =>
      sheet(
        buildAlWorkbook({
          title: "2026 batch", examYear: 2026, exportedBy: "", studentsLabel: "", students, team, ranks,
          sheets: { ...DEFAULT_AL_SHEETS, callDistrict: true }, columns: alUsualColumns("xlsx"), now: NOW,
        }),
        "District rank calls",
      );
    const wide = make({ districtRank: { from: 1, to: 250 } });
    expect([wide.title, wide.rows.length]).toEqual(["District rank 1 to 250, 2026 batch", 3]);
    for (const none of [undefined, AL_EVERYONE]) expect([make(none).title, make(none).rows.length]).toEqual(["District rank 1 to 100, 2026 batch", 1]);
  });

  it("starts each call result from the calls saved on the website", () => {
    expect(["Not called", "WhatsApp opened", "No outcome yet", "Call back later"].map(callResult)).toEqual(Array(4).fill("Need to call"));
    expect(["Answered", "No answer", "Busy or switched off"].map(callResult)).toEqual(["Answered", "Not answered", "Not answered"]);
    expect(["Wrong number", "Do not call again"].map(callResult)).toEqual(["Do not call", "Do not call"]);
  });

  it("makes only the chosen sheets, with names Excel accepts", () => {
    const none = { summary: false, ictAB: false, tops: [50 as const], streams: false, districts: false, team: false, allResults: false };
    expect(build([], none).map((s) => s.name)).toEqual(["Top 50"]);
    const names = build([], { notCollected: true }).map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^[^[\]:*?/\\]{1,31}$/);
    expect(build([]).map((s) => s.name)).not.toContain("Not collected yet");
  });
});
