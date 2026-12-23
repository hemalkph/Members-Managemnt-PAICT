// What goes in the A/L Excel file, as plain data. workbook-xlsx.ts turns it into the file.

import { colomboDate, computeAlAnalytics, type GroupResultStat } from "@/lib/al-results/analytics";
import { CALL_RESULTS, callResult, NO_CALLS, type CallResult } from "@/lib/al-results/calls";
import { contactLinks, type AlContactLink } from "@/lib/al-results/contact";
import { alColumn, hasLimit, inRange, rangeInWords, type AlCalls, type AlColumnFormat, type AlRange } from "@/lib/al-results/export";
import { byZ } from "@/lib/al-results/order";
import { CHECK_STATUS_META, isResultRecorded, type AlStudent, type AlTeamMember } from "@/lib/al-results/types";
import type { ExportColumn } from "@/lib/marks/export";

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
  /** The ranks chosen for the file, or 1 to 100, with phone numbers. The caller allows these for A/L editors only. */
  callDistrict: boolean;
  callIsland: boolean;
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
  callDistrict: false,
  callIsland: false,
};
export const alHasCallSheets = (sheets: AlWorkbookSheets) => sheets.callDistrict || sheets.callIsland;

export type AlSheetColumn = {
  header: string;
  key: string;
  width: number;
  format?: AlColumnFormat | "pct" | "rank";
  /** Picked from a dropdown, each in its own colour and counted above the table. */
  choices?: { value: string; tone: AlSheetTone }[];
};
export type AlSheetRow = Record<string, string | number | AlContactLink | null>;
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
  /** In the order the lists should have. */
  students: AlStudent[];
  team: AlTeamMember[];
  sheets: AlWorkbookSheets;
  /** For the sheets that list students. The caller allows contact columns for A/L editors only. */
  columns: ExportColumn[];
  /** The ranks the students were picked by, for the call lists. */
  ranks?: Partial<Record<"districtRank" | "islandRank", AlRange>>;
  /** Needed only for a call column or a call list. */
  calls?: AlCalls;
  now: Date;
};

const grade = (s: AlStudent) => s.ictGrade.trim().toUpperCase();

/** Students with a Z-score, highest first. Equal scores share a rank: 1, 2, 2, 4. */
export function rankByZ(students: AlStudent[]): { student: AlStudent; rank: number }[] {
  const sorted = students.filter((s) => s.zScore !== null).sort(byZ);
  let rank = 0;
  return sorted.map((student, i) => {
    if (i === 0 || student.zScore !== sorted[i - 1].zScore) rank = i + 1;
    return { student, rank };
  });
}

const pct = (n: number) => n / 100;

const CALL_SHEET_RANKS: AlRange = { from: 1, to: 100 };
const RESULT_TONES: Record<CallResult, AlSheetTone> = {
  "Need to call": "amber",
  Answered: "green",
  "Not answered": "red",
  "Do not call": "gray",
};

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
  const { students, team, sheets, now } = input;
  const a = computeAlAnalytics(students, team, now);
  const collected = students.filter(isResultRecorded);
  const memberNames = new Map(team.map((m) => [m.id, m.fullName]));

  const chosen = input.columns.flatMap(({ key, heading }) => {
    const known = alColumn(key);
    return known ? [{ ...known, header: heading.trim() }] : [];
  });
  const columns: AlSheetColumn[] = chosen.map(({ header, key, width, format }) => ({ header, key, width, format }));
  const row = (s: AlStudent): AlSheetRow => Object.fromEntries(chosen.map((c) => [c.key, c.value(s, memberNames, input.calls)]));

  const titled = (what: string) => `${what}, ${input.title}`;
  const out: AlSheet[] = [];

  /** Rank 1 first. Every district and stream has its own rank 1, so level students go by Z-score. */
  const callSheet = (what: "District rank" | "Island rank", rankKey: "districtRank" | "islandRank"): AlSheet => {
    const typed = input.ranks?.[rankKey];
    const ranks = typed && hasLimit(typed) ? typed : CALL_SHEET_RANKS;
    const listed = collected
      .filter((s) => inRange(s[rankKey], ranks))
      .sort((x, y) => x[rankKey]! - y[rankKey]! || byZ(x, y));
    const own = new Set(["name", "mobile", "whatsapp", rankKey]);
    return {
      name: `${what} calls`,
      title: titled(`${what} ${rangeInWords(ranks)}`),
      tone: "purple",
      intro: [
        listed.length > 0
          ? "Tap a number to call or open WhatsApp, then choose the call result. The arrow on Call result shows one group"
          : `No student in this file has ${what.toLowerCase()} ${rangeInWords(ranks)}`,
      ],
      columns: [
        { header: what, key: "rank", width: 14, format: "rank" },
        { header: "Name", key: "name", width: 32 },
        { header: "Mobile", key: "mobile", width: 18 },
        { header: "WhatsApp", key: "whatsapp", width: 18 },
        { header: "Call result", key: "callResult", width: 17, choices: CALL_RESULTS.map((value) => ({ value, tone: RESULT_TONES[value] })) },
        ...columns.filter((c) => !own.has(c.key)),
      ],
      rows: listed.map((s) => {
        const links = contactLinks(s);
        return {
          ...row(s),
          rank: s[rankKey],
          name: s.fullName,
          mobile: links.call,
          whatsapp: links.whatsapp,
          callResult: callResult((input.calls?.get(s.id) ?? NO_CALLS).status),
        };
      }),
      barKey: "z",
    };
  };
  if (sheets.callDistrict) out.push(callSheet("District rank", "districtRank"));
  if (sheets.callIsland) out.push(callSheet("Island rank", "islandRank"));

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
        .sort((x, y) => grade(x).localeCompare(grade(y)))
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
      intro: [top.length > 0 ? "By Z-score, among the students in this file. Equal scores share a rank" : "No students with a Z-score yet"],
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
      rows: collected.map(row),
      barKey: "z",
    });
  }
  if (sheets.notCollected) {
    out.push({
      name: "Not collected yet",
      title: titled("Not collected yet"),
      tone: "red",
      intro: [],
      columns,
      rows: students.filter((s) => !isResultRecorded(s)).map(row),
    });
  }

  return out;
}

/** Sri Lanka clock time, HH:MM. */
function colomboTime(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Colombo", hour: "2-digit", minute: "2-digit" }).format(d);
}
