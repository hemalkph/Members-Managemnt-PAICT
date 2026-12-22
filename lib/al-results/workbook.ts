// What goes in the A/L Excel file, as plain data. workbook-xlsx.ts turns it into the file.

import { colomboDate, computeAlAnalytics, type GroupResultStat } from "@/lib/al-results/analytics";
import {
  CHECK_STATUS_META,
  formatResultSummary,
  isResultRecorded,
  type AlStudent,
  type AlTeamMember,
} from "@/lib/al-results/types";

export const AL_TOP_SIZES = [10, 50, 100, 200] as const;
export type AlTopSize = (typeof AL_TOP_SIZES)[number];

export type AlWorkbookSheets = {
  summary: boolean;
  ictAB: boolean;
  tops: AlTopSize[];
  streams: boolean;
  districts: boolean;
  team: boolean;
  allResults: boolean;
  notCollected: boolean;
};

export const DEFAULT_AL_SHEETS: AlWorkbookSheets = {
  summary: true,
  ictAB: true,
  tops: [...AL_TOP_SIZES],
  streams: true,
  districts: true,
  team: true,
  allResults: true,
  notCollected: false,
};

export type AlSheetColumn = { header: string; key: string; width: number; format?: "z" | "int" | "pct" | "grade" | "rank" };
export type AlSheetRow = Record<string, string | number | null>;
/** Sheets of one kind share a colour, so their tabs are easy to find. */
export type AlSheetTone = "blue" | "green" | "amber" | "teal" | "purple" | "gray" | "red";
export type AlSheet = {
  name: string;
  title: string;
  tone: AlSheetTone;
  /** Big numbers above the table, one per column. */
  tiles?: { label: string; value: number; tone: AlSheetTone }[];
  /** Plain lines under the title. */
  intro: string[];
  columns: AlSheetColumn[];
  rows: AlSheetRow[];
  /** The column that gets bars in its cells. */
  barKey?: string;
};

export type AlWorkbookInput = {
  title: string;
  examYear: number;
  exportedBy: string;
  /** Which students are in the file, in words. */
  studentsLabel: string;
  students: AlStudent[];
  team: AlTeamMember[];
  sheets: AlWorkbookSheets;
  /** Phone numbers, email and NIC. The caller allows it for A/L editors only. */
  contacts: boolean;
  now: Date;
};

const grade = (s: AlStudent) => s.ictGrade.trim().toUpperCase();

/** Highest Z-score first and none last, then the better island rank, then name, so every export has one order. */
function byZ(a: AlStudent, b: AlStudent): number {
  return (
    (b.zScore ?? -Infinity) - (a.zScore ?? -Infinity) ||
    (a.islandRank ?? Infinity) - (b.islandRank ?? Infinity) ||
    a.fullName.localeCompare(b.fullName) ||
    a.id.localeCompare(b.id)
  );
}

/** Students with a Z-score, highest first. Equal scores share a rank: 1, 2, 2, 4. */
export function rankByZ(students: AlStudent[]): { student: AlStudent; rank: number }[] {
  const sorted = students.filter((s) => s.zScore !== null).sort(byZ);
  let rank = 0;
  return sorted.map((student, i) => {
    if (i === 0 || student.zScore !== sorted[i - 1].zScore) rank = i + 1;
    return { student, rank };
  });
}

const STUDENT_COLUMNS: AlSheetColumn[] = [
  { header: "Name", key: "name", width: 32 },
  { header: "Stream", key: "stream", width: 24 },
  { header: "ICT", key: "ict", width: 8, format: "grade" },
  { header: "Z-score", key: "z", width: 14, format: "z" },
  { header: "District rank", key: "districtRank", width: 14, format: "int" },
  { header: "Island rank", key: "islandRank", width: 13, format: "int" },
  { header: "General English", key: "english", width: 17, format: "grade" },
  { header: "Results", key: "results", width: 14 },
  { header: "District", key: "district", width: 16 },
  { header: "School", key: "school", width: 32 },
  { header: "Institute", key: "institute", width: 22 },
  { header: "Assigned to", key: "assigned", width: 22 },
  { header: "Status", key: "status", width: 18 },
];
const CONTACT_COLUMNS: AlSheetColumn[] = [
  { header: "Mobile", key: "mobile", width: 15 },
  { header: "WhatsApp", key: "whatsapp", width: 15 },
  { header: "Email", key: "email", width: 30 },
  { header: "NIC", key: "nic", width: 16 },
];

const pct = (n: number) => n / 100;

function groupSheet(name: string, title: string, header: string, groups: GroupResultStat[]): AlSheet {
  return {
    name,
    title,
    tone: "teal",
    intro: [],
    columns: [
      { header, key: "label", width: 28 },
      { header: "Students", key: "total", width: 11, format: "int" },
      { header: "Results", key: "collected", width: 14, format: "int" },
      { header: "ICT A", key: "ictA", width: 9, format: "int" },
      { header: "ICT A share", key: "ictARate", width: 13, format: "pct" },
      { header: "ICT passes", key: "ictPass", width: 12, format: "int" },
      { header: "Best island rank", key: "island", width: 17, format: "int" },
      { header: "Best district rank", key: "district", width: 18, format: "int" },
    ],
    rows: groups.map((g) => ({
      label: g.label,
      total: g.total,
      collected: g.collected,
      ictA: g.ictA,
      ictARate: pct(g.ictARate),
      ictPass: g.ictPass,
      island: g.bestIslandRank,
      district: g.bestDistrictRank,
    })),
    barKey: "collected",
  };
}

export function buildAlWorkbook(input: AlWorkbookInput): AlSheet[] {
  const { students, team, sheets, contacts, now } = input;
  const a = computeAlAnalytics(students, team, now);
  const collected = students.filter(isResultRecorded);
  const memberNames = new Map(team.map((m) => [m.id, m.fullName]));

  const columns = contacts ? [...STUDENT_COLUMNS, ...CONTACT_COLUMNS] : STUDENT_COLUMNS;
  const row = (s: AlStudent): AlSheetRow => ({
    name: s.fullName,
    stream: s.stream,
    ict: grade(s),
    z: s.zScore,
    districtRank: s.districtRank,
    islandRank: s.islandRank,
    english: s.generalEnglishGrade,
    results: s.resultSummary.trim() || formatResultSummary(s.subjects),
    district: s.district,
    school: s.school,
    institute: s.institute,
    assigned: s.assignedTo ? (memberNames.get(s.assignedTo) ?? "") : "",
    status: CHECK_STATUS_META[s.checkStatus]?.label ?? s.checkStatus,
    ...(contacts && { mobile: s.mobile, whatsapp: s.whatsapp, email: s.email, nic: s.nic }),
  });

  const titled = (what: string) => `${what}, ${input.title}`;
  const out: AlSheet[] = [];

  if (sheets.summary) {
    const share = (part: number, whole: number) => (whole > 0 ? part / whole : null);
    out.push({
      name: "Summary",
      title: `${input.title} (${input.examYear} A/L)`,
      tone: "blue",
      tiles: [
        { label: "Students", value: a.totalStudents, tone: "blue" },
        { label: "Results collected", value: a.collectedCount, tone: "teal" },
        { label: "ICT A", value: a.ictACount, tone: "green" },
        { label: "ICT B", value: a.ictBCount, tone: "purple" },
      ],
      intro: [
        `Exported ${colomboDate(now)} ${colomboTime(now)} by ${input.exportedBy}`,
        `Students in this file: ${input.studentsLabel}`,
      ],
      columns: [
        { header: "Group", key: "group", width: 20 },
        { header: "Measure", key: "measure", width: 26, format: "grade" },
        { header: "Count", key: "count", width: 20, format: "int" },
        { header: "Share", key: "share", width: 20, format: "pct" },
      ],
      rows: [
        { group: "Overview", measure: "Students", count: a.totalStudents, share: null },
        { group: "Overview", measure: "Results collected", count: a.collectedCount, share: share(a.collectedCount, a.totalStudents) },
        { group: "Overview", measure: "ICT grades recorded", count: a.ictRecordedCount, share: share(a.ictRecordedCount, a.collectedCount) },
        { group: "Overview", measure: "3A results", count: a.threeACount, share: share(a.threeACount, a.collectedCount) },
        { group: "Overview", measure: "Island top 100", count: a.islandTop100Count, share: share(a.islandTop100Count, a.collectedCount) },
        { group: "Overview", measure: "District top 10", count: a.districtTop10Count, share: share(a.districtTop10Count, a.collectedCount) },
        ...a.ictGrades.map((g) => ({
          group: "ICT grade",
          measure: g.grade,
          count: g.count,
          share: share(g.count, a.ictRecordedCount),
        })),
        ...a.statusCounts.map((s) => ({
          group: "Checking status",
          measure: CHECK_STATUS_META[s.status].label,
          count: s.count,
          share: share(s.count, a.totalStudents),
        })),
      ],
      barKey: "share",
    });
  }

  if (sheets.ictAB) {
    const both = a.ictACount + a.ictBCount;
    const share = a.ictRecordedCount > 0 ? Math.round((both / a.ictRecordedCount) * 1000) / 10 : 0;
    out.push({
      name: "ICT A and B",
      title: titled("ICT A and B students"),
      tone: "green",
      intro: [
        `ICT A: ${a.ictACount}`,
        `ICT B: ${a.ictBCount}`,
        `Together: ${both} of ${a.ictRecordedCount} ICT grades (${share}%)`,
      ],
      columns,
      rows: collected
        .filter((s) => grade(s) === "A" || grade(s) === "B")
        .sort((x, y) => grade(x).localeCompare(grade(y)) || byZ(x, y))
        .map(row),
      barKey: "z",
    });
  }

  const ranked = rankByZ(students);
  for (const size of AL_TOP_SIZES.filter((n) => sheets.tops.includes(n))) {
    // By rank, so students level on the last place all stay in.
    const top = ranked.filter((r) => r.rank <= size);
    out.push({
      name: `Top ${size}`,
      title: titled(`Top ${size} students`),
      tone: "amber",
      intro: [top.length > 0 ? "By Z-score, all streams together. Equal scores share a rank" : "No students with a Z-score yet"],
      columns: [{ header: "Rank", key: "rank", width: 8, format: "rank" }, ...columns],
      rows: top.map((r) => ({ rank: r.rank, ...row(r.student) })),
      barKey: "z",
    });
  }

  if (sheets.streams) out.push(groupSheet("Streams", titled("Streams"), "Stream", a.byStream));
  if (sheets.districts) out.push(groupSheet("Districts", titled("Districts"), "District", a.byDistrict));

  if (sheets.team) {
    out.push({
      name: "Team",
      title: titled("Team"),
      tone: "purple",
      intro: [],
      columns: [
        { header: "Member", key: "member", width: 28 },
        { header: "Results recorded", key: "recorded", width: 18, format: "int" },
        { header: "Assigned", key: "assigned", width: 11, format: "int" },
        { header: "Found", key: "found", width: 9, format: "int" },
        { header: "Checking now", key: "inProgress", width: 15, format: "int" },
        { header: "Not checked", key: "pending", width: 13, format: "int" },
        { header: "Other", key: "other", width: 9, format: "int" },
        { header: "Done", key: "done", width: 9, format: "pct" },
      ],
      rows: a.teamProgress.map((m) => ({
        member: m.memberName,
        recorded: m.checkedByCount,
        assigned: m.assigned,
        found: m.found,
        inProgress: m.inProgress,
        pending: m.pending,
        other: m.other,
        done: pct(m.completionPct),
      })),
      barKey: "recorded",
    });
  }

  if (sheets.allResults) {
    out.push({
      name: "All results",
      title: titled("All results"),
      tone: "gray",
      intro: [],
      columns,
      rows: [...collected].sort(byZ).map(row),
      barKey: "z",
    });
  }
  if (sheets.notCollected) {
    const waiting = students.filter((s) => !isResultRecorded(s)).sort((x, y) => x.fullName.localeCompare(y.fullName));
    out.push({
      name: "Not collected yet",
      title: titled("Not collected yet"),
      tone: "red",
      intro: [],
      columns,
      rows: waiting.map(row),
    });
  }

  return out;
}

/** Sri Lanka clock time, HH:MM. */
function colomboTime(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Colombo", hour: "2-digit", minute: "2-digit" }).format(d);
}
