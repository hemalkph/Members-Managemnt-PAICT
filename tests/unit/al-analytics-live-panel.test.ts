import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { AnalyticsLivePanel } from "@/components/al-results/analytics-live-panel";
import { computeAlAnalytics } from "@/lib/al-results/analytics";
import { alFindings, alResultsByHour, alStreamGrades } from "@/lib/al-results/live-stats";
import type { AlTeamMember } from "@/lib/al-results/types";
import { makeStudent } from "./al-fixtures";

const team: AlTeamMember[] = [{ id: "m1", fullName: "Nimal Example", isAdmin: false, isHelper: false }];
const GRADES = ["A", "B", "C", "S", "F"];
const STREAMS = ["Physical Science", "Commerce", "Technology"];
const DISTRICTS = ["Colombo", "Galle", "Kandy", "Matara"];

const big = Array.from({ length: 3000 }, (_, i) =>
  makeStudent({
    id: `s${i}`,
    fullName: `Student ${990001 + i}`,
    stream: STREAMS[i % 3],
    district: DISTRICTS[i % 4],
    ictGrade: i % 2 === 0 ? GRADES[i % 5] : "",
    checkStatus: i % 2 === 0 ? "found" : "pending",
    checkedBy: i % 2 === 0 ? "m1" : null,
    checkedAt: i % 2 === 0 ? new Date(Date.now() - (i % 600) * 60_000).toISOString() : null,
  }),
);

describe("AnalyticsLivePanel", () => {
  test("draws the stream grid, districts and top results from made-up students", () => {
    const analytics = computeAlAnalytics(big, team);
    const html = renderToString(
      createElement(AnalyticsLivePanel, { analytics, students: big, onSelectStudent: () => {}, onShowStudents: () => {} }),
    );
    expect(html).toContain("Grades by stream");
    expect(html).toContain("Physical Science");
    expect(html).toContain("Districts");
    expect(html).toContain("Last 12 hours");
  });

  test("the numbers for 3,000 students take well under a frame", () => {
    const run = () => {
      const start = performance.now();
      alFindings(computeAlAnalytics(big, team));
      alStreamGrades(big);
      alResultsByHour(big, new Date());
      return performance.now() - start;
    };
    run(); // warm up, as on a page that is already open
    expect(Math.min(...Array.from({ length: 5 }, run))).toBeLessThan(16);
  });
});
