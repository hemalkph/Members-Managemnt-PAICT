import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnalyticsLivePanel } from "@/components/al-results/analytics-live-panel";
import { TeamLivePanel } from "@/components/al-results/team-live-panel";
import { computeAlAnalytics } from "@/lib/al-results/analytics";
import type { AlStudent, AlTeamMember } from "@/lib/al-results/types";

const team: AlTeamMember[] = [
  { id: "m1", fullName: "Editor Example", isAdmin: false, isHelper: false },
  { id: "m2", fullName: "Helper Example", isAdmin: false, isHelper: true },
];

const student = (n: number, grade: string): AlStudent =>
  ({
    id: `s${n}`,
    campaignId: "c1",
    studentKey: `nic:${990000 + n}`,
    fullName: `Student ${n}`,
    email: "",
    alternateEmails: [],
    nic: "",
    nicStatus: "valid",
    alternateNics: [],
    mobile: "",
    mobileNorm: null,
    whatsapp: "",
    whatsappNorm: null,
    dateOfBirth: null,
    gender: "",
    district: "Kandy",
    school: "Example College",
    institute: "",
    address: "",
    lmsStudentIndex: "",
    joinedDate: "",
    shyBucket: "1st",
    birthYear: 2007,
    enrollments: 2,
    liveSessions: 1,
    recordingsWatched: 1,
    studyHours: 1,
    papersWritten: 0,
    mergedCount: 1,
    sourceExamYear: "",
    assignedTo: "m2",
    assignedAt: null,
    checkStatus: "found",
    followupNotes: "",
    lastContactedAt: null,
    resultSource: "doenets_paste",
    examIndexNumber: `99000${n}`,
    doeName: "",
    stream: "Engineering Technology",
    ictGrade: grade,
    subjects: [{ name: "INFORMATION & COMMUNICATION TECHNOLOGY", grade }],
    generalEnglishGrade: "",
    commonGeneralTest: "",
    zScore: 1.2,
    districtRank: n,
    islandRank: 10 * n,
    resultSummary: `1${grade}`,
    rawResultPaste: "",
    resultVerified: false,
    checkedBy: "m2",
    checkedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }) as unknown as AlStudent;

const students = [student(1, "A"), student(2, "B")];

describe("read-only A/L panels", () => {
  it("Analytics renders with no buttons when it has no handlers", () => {
    const html = renderToStaticMarkup(
      createElement(AnalyticsLivePanel, { analytics: computeAlAnalytics(students, team), students }),
    );
    expect(html).toContain("Results collected");
    expect(html).toContain("Student 1");
    // The Top results grade picker only changes the view, so it stays; nothing else is a button.
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    expect(buttons.filter((b) => !b.includes('role="combobox"'))).toEqual([]);
    expect(html).not.toContain("cursor-pointer");
  });

  it("Team renders names without the manage buttons", () => {
    const html = renderToStaticMarkup(
      createElement(TeamLivePanel, { students, team, online: [], connected: false, canManage: false, readOnly: true }),
    );
    expect(html).toContain("Editor Example");
    expect(html).toContain("Helper Example");
    expect(html).not.toContain("Auto-split");
    expect(html).not.toContain("<button");
  });
});
