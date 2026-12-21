import { describe, expect, test } from "vitest";
import { colomboDate, type GroupResultStat } from "@/lib/al-results/analytics";
import { alFindings, alRecentResults, alResultsByHour, alStreamGrades, alTeamLive } from "@/lib/al-results/live-stats";
import type { AlTeamMember } from "@/lib/al-results/types";
import { makeStudent } from "./al-fixtures";

// 10:00 in Sri Lanka.
const NOW = new Date("2027-08-10T10:00:00+05:30");
const at = (hhmm: string, day = "2027-08-10") => new Date(`${day}T${hhmm}:00+05:30`).toISOString();

const team: AlTeamMember[] = [
  { id: "m1", fullName: "Nimal Example", isAdmin: false, isHelper: false },
  { id: "h1", fullName: "Amaya Example", isAdmin: false, isHelper: true },
  { id: "m2", fullName: "Kasun Example", isAdmin: true, isHelper: false },
];

const students = [
  makeStudent({ id: "a", assignedTo: "h1", checkStatus: "found", ictGrade: "A", checkedBy: "h1", checkedAt: at("09:35") }),
  makeStudent({ id: "b", assignedTo: "h1", checkStatus: "found", ictGrade: "B", checkedBy: "h1", checkedAt: at("09:10") }),
  makeStudent({ id: "c", assignedTo: "h1", checkStatus: "in_progress", ictGrade: "" }),
  makeStudent({ id: "d", assignedTo: "h1", checkStatus: "pending", ictGrade: "" }),
  // Last night, 23:30: not today.
  makeStudent({ id: "e", assignedTo: "m1", checkStatus: "found", ictGrade: "C", checkedBy: "m1", checkedAt: at("23:30", "2027-08-09") }),
  makeStudent({ id: "f", assignedTo: "m1", checkStatus: "found", ictGrade: "A", checkedBy: "m1", checkedAt: at("09:58") }),
];

describe("alTeamLive", () => {
  const online = [
    { userId: "h1", name: "Amaya Example", working: false, since: at("08:00") },
    { userId: "m1", name: "Nimal Example", working: true, since: at("09:00") },
  ];
  const rows = alTeamLive(students, team, online, NOW);
  const byId = Object.fromEntries(rows.map((r) => [r.memberId, r]));

  test("counts today in Sri Lanka time only", () => {
    expect(byId.m1.foundToday).toBe(1);
    expect(byId.h1.foundToday).toBe(2);
  });

  test("counts the last hour, claimed now, assigned and completion", () => {
    expect(byId.h1.foundLastHour).toBe(2);
    expect(byId.h1.claimedNow).toBe(1);
    expect(byId.h1.assigned).toBe(4);
    expect(byId.h1.completionPct).toBe(50);
    expect(byId.h1.lastFoundAt).toBe(at("09:35"));
  });

  test("an online member quiet for 20 minutes or more shows how long", () => {
    expect(byId.h1.quietMinutes).toBe(25);
    expect(byId.m1.quietMinutes).toBeNull();
  });

  test("offline members are never quiet", () => {
    expect(byId.m2.online).toBe(false);
    expect(byId.m2.quietMinutes).toBeNull();
  });

  test("an online member with nothing today counts from when they came online", () => {
    const r = alTeamLive([], team, [{ userId: "m2", name: "Kasun Example", working: false, since: at("09:30") }], NOW);
    expect(r.find((x) => x.memberId === "m2")?.quietMinutes).toBe(30);
  });

  test("working first, then online, then most found today, then name", () => {
    expect(rows.map((r) => r.memberId)).toEqual(["m1", "h1", "m2"]);
    expect(byId.h1.isHelper).toBe(true);
  });

  test("someone online who is not on the team still shows", () => {
    const r = alTeamLive([], team, [{ userId: "v1", name: "Viewer Example", working: false, since: at("09:59") }], NOW);
    expect(r.find((x) => x.memberId === "v1")?.name).toBe("Viewer Example");
  });
});

describe("alRecentResults", () => {
  test("newest first, limited", () => {
    const r = alRecentResults(students, 2);
    expect(r.map((x) => x.studentId)).toEqual(["f", "a"]);
    expect(r[0]).toMatchObject({ memberId: "m1", ictGrade: "A", at: at("09:58") });
  });
});

describe("alResultsByHour", () => {
  test("12 hourly buckets ending with the current hour", () => {
    const hours = alResultsByHour(students, NOW);
    expect(hours).toHaveLength(12);
    expect(hours[11].hour).toBe("10:00");
    expect(hours[10].hour).toBe("09:00");
    expect(hours[0].hour).toBe("23:00");
    expect(hours[10].count).toBe(3);
    expect(hours[0].count).toBe(1);
    expect(hours.reduce((n, h) => n + h.count, 0)).toBe(4);
  });
});

describe("alStreamGrades", () => {
  test("ICT grades per stream, biggest stream first, blank stream named", () => {
    const rows = alStreamGrades([
      makeStudent({ id: "1", stream: "Physical Science", ictGrade: "A" }),
      makeStudent({ id: "2", stream: "Physical Science", ictGrade: "B" }),
      makeStudent({ id: "3", stream: "Physical Science", ictGrade: "A" }),
      makeStudent({ id: "4", stream: "Commerce", ictGrade: "F" }),
      makeStudent({ id: "5", stream: "", ictGrade: "C" }),
      makeStudent({ id: "6", stream: "Commerce", ictGrade: "" }),
      makeStudent({ id: "7", stream: "Commerce", ictGrade: "AB" }),
    ]);
    expect(rows.map((r) => r.stream)).toEqual(["Physical Science", "Commerce", "Not given"]);
    expect(rows[0]).toMatchObject({ total: 3, counts: { A: 2, B: 1, C: 0, S: 0, F: 0 } });
    expect(rows[1]).toMatchObject({ total: 1, counts: { F: 1 } });
  });
});

describe("alFindings", () => {
  const district = (label: string, collected: number, ictA: number): GroupResultStat => ({
    label,
    total: collected,
    collected,
    ictA,
    ictPass: collected,
    ictARate: Math.round((ictA / collected) * 1000) / 10,
    bestIslandRank: null,
    bestDistrictRank: null,
  });
  const base = {
    ictRecordedCount: 100,
    ictARate: 21,
    islandTop100Count: 3,
    byDistrict: [district("Colombo", 50, 17), district("Galle", 8, 8), district("Kandy", 30, 3)],
    byStream: [district("Physical Science", 60, 24), district("Commerce", 40, 2)],
  };

  test("names the district and stream well above the batch, skipping small groups", () => {
    const f = alFindings(base);
    expect(f[0]).toMatchObject({ text: "ICT A rate is 34% in Colombo vs 21% overall", filter: { district: "Colombo" } });
    expect(f[1].text).toBe("Physical Science has the best ICT A rate of any stream, 40%");
    expect(f[2].text).toBe("3 students are in the island top 100");
    expect(f).toHaveLength(3);
  });

  test("says nothing with fewer than 30 ICT results", () => {
    expect(alFindings({ ...base, ictRecordedCount: 29 })).toEqual([]);
  });

  test("leaves out a finding with nothing to say", () => {
    const f = alFindings({ ...base, islandTop100Count: 0, byDistrict: [district("Kandy", 30, 3)] });
    expect(f.map((x) => x.text)).toEqual(["Physical Science has the best ICT A rate of any stream, 40%"]);
  });
});

describe("colomboDate", () => {
  test("turns over at midnight Sri Lanka time and never throws", () => {
    expect(colomboDate(new Date("2027-08-09T18:29:59Z"))).toBe("2027-08-09");
    expect(colomboDate(new Date("2027-08-09T18:30:00Z"))).toBe("2027-08-10");
    expect(colomboDate(new Date("not a date"))).toBe("");
  });
});
