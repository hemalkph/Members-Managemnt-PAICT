import { describe, expect, test } from "vitest";
import { alStudentsToCsv, computeAlAnalytics } from "@/lib/al-results/analytics";
import type { AlStudent, AlTeamMember } from "@/lib/al-results/types";
import { makeStudent } from "./al-fixtures";

describe("A/L results analytics & CSV export", () => {
  const team: AlTeamMember[] = [
    { id: "m1", fullName: "Nimal", isAdmin: false },
    { id: "m2", fullName: "Kamal", isAdmin: true },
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
