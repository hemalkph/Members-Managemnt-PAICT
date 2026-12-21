// Pure analytics, leaderboard ranking, team progress summary, and formula-safe CSV export
// for collected G.C.E. A/L results.

import {
  CHECK_STATUS_META,
  isResultRecorded,
  NIC_STATUS_META,
  SHY_META,
  type AlCheckStatus,
  type AlShyBucket,
  type AlStudent,
  type AlTeamMember,
} from "@/lib/al-results/types";

export type GradeBucketStat = {
  grade: string;
  count: number;
  pct: number;
};

export type GroupResultStat = {
  label: string;
  total: number;
  collected: number;
  ictA: number;
  ictPass: number;
  ictARate: number;
  bestIslandRank: number | null;
  bestDistrictRank: number | null;
};

export type TeamProgressStat = {
  memberId: string;
  memberName: string;
  assigned: number;
  found: number;
  inProgress: number;
  pending: number;
  other: number;
  checkedByCount: number;
  completionPct: number;
};

export type CollectionDayStat = {
  /** Sri Lanka calendar date, YYYY-MM-DD. */
  date: string;
  /** Results recorded that day. */
  count: number;
  /** Results recorded up to the end of that day. */
  total: number;
};

export type StatusCountStat = { status: AlCheckStatus; count: number };

export type AlAnalyticsSummary = {
  totalStudents: number;
  collectedCount: number;
  completionPct: number;
  ictRecordedCount: number;
  ictACount: number;
  ictBCount: number;
  ictCCount: number;
  ictSCount: number;
  ictFCount: number;
  ictAbCount: number;
  ictARate: number;
  ictPassRate: number;
  threeACount: number;
  islandTop100Count: number;
  districtTop10Count: number;
  ictGrades: GradeBucketStat[];
  byStream: GroupResultStat[];
  byShy: GroupResultStat[];
  byDistrict: GroupResultStat[];
  topPerformers: AlStudent[];
  teamProgress: TeamProgressStat[];
  collectionByDay: CollectionDayStat[];
  collectedLast7Days: number;
  statusCounts: StatusCountStat[];
};

const TREND_DAYS = 30;
const STATUS_ORDER: AlCheckStatus[] = [
  "found",
  "in_progress",
  "called",
  "no_answer",
  "need_index",
  "not_found",
  "wrong_number",
  "skipped",
  "pending",
];

// Sri Lanka keeps +05:30 all year, so plain arithmetic gives its date; toLocaleDateString was ~10 µs a call.
const COLOMBO_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const colomboDate = (d: Date) => {
  const t = d.getTime();
  return Number.isNaN(t) ? "" : new Date(t + COLOMBO_OFFSET_MS).toISOString().slice(0, 10);
};

/** Results recorded per day over the last 30 days, with a running total that includes older results. */
function collectionTrend(collected: AlStudent[], now: Date): { days: CollectionDayStat[]; last7: number } {
  const perDay = new Map<string, number>();
  for (const s of collected) {
    const at = s.checkedAt ?? s.updatedAt;
    if (!at) continue;
    const day = colomboDate(new Date(at));
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  const dates = Array.from({ length: TREND_DAYS }, (_, i) =>
    colomboDate(new Date(now.getTime() - (TREND_DAYS - 1 - i) * 86_400_000)),
  );
  let total = [...perDay].filter(([day]) => day < dates[0]).reduce((n, [, c]) => n + c, 0);
  const days = dates.map((date) => {
    const count = perDay.get(date) ?? 0;
    total += count;
    return { date, count, total };
  });
  const last7 = days.slice(-7).reduce((n, d) => n + d.count, 0);
  return { days, last7 };
}

const ICT_PASS_GRADES = new Set(["A", "B", "C", "S"]);

function pct(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
}

function isThreeA(s: AlStudent): boolean {
  const core = s.subjects.filter((x) => x.grade.trim());
  if (core.length >= 3) {
    return core.slice(0, 3).every((x) => x.grade.trim().toUpperCase() === "A");
  }
  return /^3A\b/i.test(s.resultSummary.trim());
}

export function computeAlAnalytics(students: AlStudent[], team: AlTeamMember[], now = new Date()): AlAnalyticsSummary {
  const totalStudents = students.length;
  const collected = students.filter(isResultRecorded);
  const collectedCount = collected.length;

  const ictCounts: Record<string, number> = { A: 0, B: 0, C: 0, S: 0, F: 0, AB: 0 };
  let ictRecordedCount = 0;
  let ictPassCount = 0;
  let threeACount = 0;
  let islandTop100Count = 0;
  let districtTop10Count = 0;

  for (const s of collected) {
    const g = s.ictGrade.trim().toUpperCase();
    if (g) {
      ictRecordedCount++;
      if (g in ictCounts) ictCounts[g]++;
      if (ICT_PASS_GRADES.has(g)) ictPassCount++;
    }
    if (isThreeA(s)) threeACount++;
    if (s.islandRank !== null && s.islandRank <= 100) islandTop100Count++;
    if (s.districtRank !== null && s.districtRank <= 10) districtTop10Count++;
  }

  const ictGrades: GradeBucketStat[] = ["A", "B", "C", "S", "F", "AB"].map((grade) => ({
    grade,
    count: ictCounts[grade] ?? 0,
    pct: pct(ictCounts[grade] ?? 0, ictRecordedCount),
  }));

  const groupBy = (
    list: AlStudent[],
    keyFn: (s: AlStudent) => string,
    sortFn?: (a: GroupResultStat, b: GroupResultStat) => number,
  ): GroupResultStat[] => {
    const map = new Map<string, GroupResultStat>();
    for (const s of list) {
      const label = keyFn(s) || "Unspecified";
      const cur = map.get(label) ?? {
        label,
        total: 0,
        collected: 0,
        ictA: 0,
        ictPass: 0,
        ictARate: 0,
        bestIslandRank: null,
        bestDistrictRank: null,
      };
      cur.total++;
      if (isResultRecorded(s)) {
        cur.collected++;
        const g = s.ictGrade.trim().toUpperCase();
        if (g === "A") cur.ictA++;
        if (ICT_PASS_GRADES.has(g)) cur.ictPass++;
        if (s.islandRank !== null && (cur.bestIslandRank === null || s.islandRank < cur.bestIslandRank)) {
          cur.bestIslandRank = s.islandRank;
        }
        if (s.districtRank !== null && (cur.bestDistrictRank === null || s.districtRank < cur.bestDistrictRank)) {
          cur.bestDistrictRank = s.districtRank;
        }
      }
      map.set(label, cur);
    }
    const rows = [...map.values()].map((r) => ({ ...r, ictARate: pct(r.ictA, r.collected) }));
    return rows.sort(sortFn ?? ((a, b) => b.collected - a.collected || b.ictA - a.ictA || b.total - a.total));
  };

  const byStream = groupBy(collected, (s) => s.stream.trim() || "Unspecified");

  const shyOrderMap = new Map<string, number>(
    (Object.keys(SHY_META) as AlShyBucket[]).map((k) => [SHY_META[k].label, SHY_META[k].order]),
  );
  const byShy = groupBy(
    students,
    (s) => SHY_META[s.shyBucket]?.label ?? "Unknown",
    (a, b) => (shyOrderMap.get(a.label) ?? 99) - (shyOrderMap.get(b.label) ?? 99),
  );

  const byDistrict = groupBy(students, (s) => s.district.trim() || "Unspecified").slice(0, 25);

  // Top performers: Island rank ascending, then District rank ascending, then Z-score descending, then ICT grade.
  const gradeScore = (g: string) => ({ A: 5, B: 4, C: 3, S: 2, F: 1 }[g.toUpperCase()] ?? 0);
  const topPerformers = [...collected]
    .sort((a, b) => {
      if (a.islandRank !== null && b.islandRank !== null && a.islandRank !== b.islandRank) {
        return a.islandRank - b.islandRank;
      }
      if (a.islandRank !== null && b.islandRank === null) return -1;
      if (a.islandRank === null && b.islandRank !== null) return 1;
      if (a.zScore !== null && b.zScore !== null && a.zScore !== b.zScore) {
        return b.zScore - a.zScore;
      }
      if (a.zScore !== null && b.zScore === null) return -1;
      if (a.zScore === null && b.zScore !== null) return 1;
      if (a.districtRank !== null && b.districtRank !== null && a.districtRank !== b.districtRank) {
        return a.districtRank - b.districtRank;
      }
      const gd = gradeScore(b.ictGrade) - gradeScore(a.ictGrade);
      if (gd !== 0) return gd;
      return a.fullName.localeCompare(b.fullName);
    })
    .slice(0, 100);

  // Team progress across all assigned/checking members.
  const nameById = new Map(team.map((m) => [m.id, m.fullName]));
  const teamMap = new Map<string, TeamProgressStat>();
  const ensureMember = (id: string) => {
    let row = teamMap.get(id);
    if (!row) {
      row = {
        memberId: id,
        memberName: nameById.get(id) ?? "Team member",
        assigned: 0,
        found: 0,
        inProgress: 0,
        pending: 0,
        other: 0,
        checkedByCount: 0,
        completionPct: 0,
      };
      teamMap.set(id, row);
    }
    return row;
  };

  for (const m of team) ensureMember(m.id);

  for (const s of students) {
    if (s.assignedTo) {
      const stat = ensureMember(s.assignedTo);
      stat.assigned++;
      if (s.checkStatus === "found") stat.found++;
      else if (s.checkStatus === "in_progress") stat.inProgress++;
      else if (s.checkStatus === "pending") stat.pending++;
      else stat.other++;
    }
    if (s.checkedBy && isResultRecorded(s)) {
      ensureMember(s.checkedBy).checkedByCount++;
    }
  }

  const teamProgress = [...teamMap.values()]
    .map((m) => ({
      ...m,
      completionPct: pct(m.found + m.other, m.assigned),
    }))
    .sort((a, b) => b.checkedByCount - a.checkedByCount || b.assigned - a.assigned || a.memberName.localeCompare(b.memberName));

  const trend = collectionTrend(collected, now);
  const statusTally = new Map<AlCheckStatus, number>();
  for (const s of students) statusTally.set(s.checkStatus, (statusTally.get(s.checkStatus) ?? 0) + 1);

  return {
    totalStudents,
    collectedCount,
    completionPct: pct(collectedCount, totalStudents),
    ictRecordedCount,
    ictACount: ictCounts.A,
    ictBCount: ictCounts.B,
    ictCCount: ictCounts.C,
    ictSCount: ictCounts.S,
    ictFCount: ictCounts.F,
    ictAbCount: ictCounts.AB,
    ictARate: pct(ictCounts.A, ictRecordedCount),
    ictPassRate: pct(ictPassCount, ictRecordedCount),
    threeACount,
    islandTop100Count,
    districtTop10Count,
    ictGrades,
    byStream,
    byShy,
    byDistrict,
    topPerformers,
    teamProgress,
    collectionByDay: trend.days,
    collectedLast7Days: trend.last7,
    statusCounts: STATUS_ORDER.map((status) => ({ status, count: statusTally.get(status) ?? 0 })),
  };
}

/** Formula-injection-safe CSV cell serializer. */
function csvCell(value: unknown): string {
  let str = value === null || value === undefined ? "" : String(value);
  // Plain numbers such as a negative Z-score are safe; only text can start a formula.
  if (/^[=+\-@\t\r]/.test(str) && !/^-?\d+(\.\d+)?$/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Export filtered or full A/L students + structured results to UTF-8 BOM CSV for Excel. */
export function alStudentsToCsv(students: AlStudent[], memberNames: Map<string, string>): string {
  const headers = [
    "Student Name",
    "DoE Official Name",
    "Shy",
    "NIC",
    "NIC Status",
    "DoE Exam Index",
    "Stream",
    "ICT Grade",
    "Result Summary",
    "Subject 1",
    "Grade 1",
    "Subject 2",
    "Grade 2",
    "Subject 3",
    "Grade 3",
    "General English",
    "Common General Test",
    "Z-Score",
    "District Rank",
    "Island Rank",
    "Status",
    "Verified",
    "Result Source",
    "Assigned To",
    "District",
    "School",
    "Institute",
    "Mobile",
    "WhatsApp",
    "Email",
    "Enrollments",
    "Live Sessions",
    "Recordings",
    "Study Hours",
    "Merged Accounts",
    "Notes",
  ];

  const lines = [headers.map(csvCell).join(",")];

  for (const s of students) {
    const s1 = s.subjects[0];
    const s2 = s.subjects[1];
    const s3 = s.subjects[2];
    const row = [
      s.fullName,
      s.doeName,
      SHY_META[s.shyBucket]?.label ?? s.shyBucket,
      s.nic,
      NIC_STATUS_META[s.nicStatus]?.label ?? s.nicStatus,
      s.examIndexNumber,
      s.stream,
      s.ictGrade,
      s.resultSummary,
      s1?.name ?? "",
      s1?.grade ?? "",
      s2?.name ?? "",
      s2?.grade ?? "",
      s3?.name ?? "",
      s3?.grade ?? "",
      s.generalEnglishGrade,
      s.commonGeneralTest,
      s.zScore !== null ? s.zScore.toFixed(4) : "",
      s.districtRank ?? "",
      s.islandRank ?? "",
      CHECK_STATUS_META[s.checkStatus]?.label ?? s.checkStatus,
      s.resultVerified ? "Yes" : "No",
      s.resultSource ?? "",
      s.assignedTo ? (memberNames.get(s.assignedTo) ?? "") : "",
      s.district,
      s.school,
      s.institute,
      s.mobile,
      s.whatsapp,
      s.email,
      s.enrollments,
      s.liveSessions,
      s.recordingsWatched,
      s.studyHours,
      s.mergedCount,
      s.followupNotes,
    ];
    lines.push(row.map(csvCell).join(","));
  }

  return `\uFEFF${lines.join("\r\n")}`;
}

/** Results this member recorded today (Sri Lanka date). */
export function alFoundToday(students: AlStudent[], memberId: string, now = new Date()): number {
  const today = colomboDate(now);
  let n = 0;
  for (const s of students) {
    if (s.checkedBy === memberId && s.checkedAt && colomboDate(new Date(s.checkedAt)) === today) n += 1;
  }
  return n;
}
