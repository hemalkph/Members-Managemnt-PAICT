import { describe, expect, test } from "vitest";
import { alStudentsToCsv, computeAlAnalytics } from "@/lib/al-results/analytics";
import type { AlStudent, AlTeamMember } from "@/lib/al-results/types";
import { makeStudent } from "./al-fixtures";

describe("A/L results analytics & CSV export", () => {
  const team: AlTeamMember[] = [
    { id: "m1", fullName: "Nimal", isAdmin: false, isHelper: false },
    { id: "m2", fullName: "Kamal", isAdmin: true, isHelper: false },
  ];

  test("computes ICT stats, 3A achievers, leaderboard order, and team progress", () => {
    const students: AlStudent[] = [
      makeStudent({
        id: "s1",
        fullName: "Top Island",
        checkStatus: "found",
        stream: "Engineering Technology",
        ictGrade: "A",
        subjects: [
          { name: "ICT", grade: "A" },
          { name: "ET", grade: "A" },
          { name: "SFT", grade: "A" },
        ],
        resultSummary: "3A",
        zScore: 2.3105,
        districtRank: 2,
        islandRank: 18,
        assignedTo: "m1",
        checkedBy: "m1",
      }),
      makeStudent({
        id: "s2",
        fullName: "Second Student",
        checkStatus: "found",
        stream: "Physical Science",
        ictGrade: "B",
        subjects: [
          { name: "ICT", grade: "B" },
          { name: "Combined Maths", grade: "C" },
          { name: "Physics", grade: "S" },
        ],
        resultSummary: "1B 1C 1S",
        zScore: 1.12,
        districtRank: 95,
        islandRank: 1200,
        assignedTo: "m1",
        checkedBy: "m2",
      }),
      makeStudent({
        id: "s3",
        fullName: "Still Pending",
        checkStatus: "pending",
        assignedTo: "m2",
      }),
    ];

    const summary = computeAlAnalytics(students, team);
    expect(summary.totalStudents).toBe(3);
    expect(summary.collectedCount).toBe(2);
    expect(summary.ictACount).toBe(1);
    expect(summary.ictBCount).toBe(1);
    expect(summary.ictPassRate).toBe(100);
    expect(summary.threeACount).toBe(1);
    expect(summary.islandTop100Count).toBe(1);
    expect(summary.districtTop10Count).toBe(1);
    expect(summary.topPerformers[0].id).toBe("s1");
    expect(summary.topPerformers[1].id).toBe("s2");

    const nimal = summary.teamProgress.find((t) => t.memberId === "m1")!;
    expect(nimal.assigned).toBe(2);
    expect(nimal.found).toBe(2);
    expect(nimal.checkedByCount).toBe(1);
  });

  test("counts results collected per day, in the last 7 days, and students in each status", () => {
    const now = new Date("2026-12-07T10:00:00+05:30");
    const students: AlStudent[] = [
      makeStudent({ id: "a", checkStatus: "found", ictGrade: "A", checkedAt: "2026-10-01T09:00:00+05:30" }),
      makeStudent({ id: "b", checkStatus: "found", ictGrade: "B", checkedAt: "2026-12-05T09:00:00+05:30" }),
      makeStudent({ id: "c", checkStatus: "found", ictGrade: "C", checkedAt: "2026-12-07T08:00:00+05:30" }),
      makeStudent({ id: "d", checkStatus: "found", ictGrade: "S", checkedAt: null, updatedAt: "2026-12-07T01:00:00+05:30" }),
      makeStudent({ id: "e", checkStatus: "pending" }),
      makeStudent({ id: "f", checkStatus: "no_answer" }),
    ];
    const summary = computeAlAnalytics(students, team, now);

    expect(summary.collectionByDay).toHaveLength(30);
    expect(summary.collectionByDay.at(-1)).toEqual({ date: "2026-12-07", count: 2, total: 4 });
    expect(summary.collectionByDay.at(-3)).toEqual({ date: "2026-12-05", count: 1, total: 2 });
    // Results from before the 30-day window start the running total.
    expect(summary.collectionByDay[0]).toEqual({ date: "2026-11-08", count: 0, total: 1 });
    expect(summary.collectedLast7Days).toBe(3);

    expect(summary.statusCounts.find((x) => x.status === "found")?.count).toBe(4);
    expect(summary.statusCounts.find((x) => x.status === "pending")?.count).toBe(1);
    expect(summary.statusCounts.find((x) => x.status === "no_answer")?.count).toBe(1);
    expect(summary.statusCounts.reduce((n, x) => n + x.count, 0)).toBe(6);
    expect(summary.statusCounts[0].status).toBe("found");
  });

  test("negative Z-scores stay numbers in the CSV", () => {
    const csv = alStudentsToCsv([makeStudent({ zScore: -0.5123 })], new Map());
    expect(csv).toContain(",-0.5123,");
    expect(csv).not.toContain("'-0.5123");
  });

  test("escapes CSV formula injection prefixes cleanly", () => {
    const csv = alStudentsToCsv(
      [makeStudent({ fullName: "=HYPERLINK(\"bad\")", followupNotes: "+cmd|note" })],
      new Map([["m1", "Nimal"]]),
    );
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("'+cmd|note");
  });
});
