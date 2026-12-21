import { colomboDate, type AlAnalyticsSummary, type GroupResultStat } from "@/lib/al-results/analytics";
import type { AlStudentFilters } from "@/lib/al-results/filters";
import { isResultRecorded, type AlStudent, type AlTeamMember } from "@/lib/al-results/types";

/** Someone with the batch open right now (from the live channel). */
export type AlOnline = { userId: string; name: string; working: boolean; since: string };

export type AlMemberLive = {
  memberId: string;
  name: string;
  isHelper: boolean;
  online: boolean;
  /** A student is open in their drawer right now. */
  working: boolean;
  claimedNow: number;
  foundToday: number;
  foundLastHour: number;
  lastFoundAt: string | null;
  /** Online with no result for 20 minutes or more; null otherwise. */
  quietMinutes: number | null;
  assigned: number;
  completionPct: number;
};

const QUIET_AFTER_MINUTES = 20;
const HOUR = 60 * 60 * 1000;
// Sri Lanka has one offset all year (+05:30).
const COLOMBO_OFFSET = 5.5 * HOUR;

/** One row per team member (and anyone else online), busiest first. One pass over the students. */
export function alTeamLive(students: AlStudent[], team: AlTeamMember[], online: AlOnline[], now: Date): AlMemberLive[] {
  const today = colomboDate(now);
  const hourAgo = now.getTime() - HOUR;
  const rows = new Map<string, AlMemberLive>();
  const blank = (memberId: string, name: string, isHelper: boolean): AlMemberLive => ({
    memberId,
    name,
    isHelper,
    online: false,
    working: false,
    claimedNow: 0,
    foundToday: 0,
    foundLastHour: 0,
    lastFoundAt: null,
    quietMinutes: null,
    assigned: 0,
    completionPct: 0,
  });
  for (const m of team) rows.set(m.id, blank(m.id, m.fullName, m.isHelper));

  const recorded = new Map<string, number>();
  const lastToday = new Map<string, number>();
  for (const s of students) {
    if (s.assignedTo) {
      const r = rows.get(s.assignedTo);
      if (r) {
        r.assigned += 1;
        if (s.checkStatus === "in_progress") r.claimedNow += 1;
        if (isResultRecorded(s)) recorded.set(s.assignedTo, (recorded.get(s.assignedTo) ?? 0) + 1);
      }
    }
    if (s.checkedBy && s.checkedAt) {
      const r = rows.get(s.checkedBy);
      if (!r) continue;
      const t = Date.parse(s.checkedAt);
      if (!r.lastFoundAt || t > Date.parse(r.lastFoundAt)) r.lastFoundAt = s.checkedAt;
      if (colomboDate(new Date(t)) === today) {
        r.foundToday += 1;
        lastToday.set(s.checkedBy, Math.max(lastToday.get(s.checkedBy) ?? 0, t));
      }
      if (t >= hourAgo) r.foundLastHour += 1;
    }
  }

  for (const o of online) {
    const r = rows.get(o.userId) ?? blank(o.userId, o.name, false);
    rows.set(o.userId, r);
    r.online = true;
    r.working = o.working;
    const since = Math.max(lastToday.get(o.userId) ?? 0, Date.parse(o.since) || 0);
    const minutes = Math.floor((now.getTime() - since) / 60000);
    r.quietMinutes = minutes >= QUIET_AFTER_MINUTES ? minutes : null;
  }

  for (const r of rows.values()) {
    r.completionPct = r.assigned > 0 ? Math.round(((recorded.get(r.memberId) ?? 0) / r.assigned) * 100) : 0;
  }

  return [...rows.values()].sort(
    (a, b) =>
      Number(b.working) - Number(a.working) ||
      Number(b.online) - Number(a.online) ||
      b.foundToday - a.foundToday ||
      a.name.localeCompare(b.name),
  );
}

export type AlRecentResult = { studentId: string; studentName: string; memberId: string; ictGrade: string; at: string };

/** The newest results saved, newest first. */
export function alRecentResults(students: AlStudent[], limit: number): AlRecentResult[] {
  return students
    .filter((s) => s.checkedAt && s.checkedBy)
    .sort((a, b) => Date.parse(b.checkedAt!) - Date.parse(a.checkedAt!))
    .slice(0, limit)
    .map((s) => ({ studentId: s.id, studentName: s.fullName, memberId: s.checkedBy!, ictGrade: s.ictGrade, at: s.checkedAt! }));
}

/** Results saved in each of the last 12 hours (Sri Lanka time), oldest first, ending with this hour. */
export function alResultsByHour(students: AlStudent[], now: Date): { hour: string; count: number }[] {
  const thisHour = Math.floor((now.getTime() + COLOMBO_OFFSET) / HOUR) * HOUR - COLOMBO_OFFSET;
  const first = thisHour - 11 * HOUR;
  const counts = new Array<number>(12).fill(0);
  for (const s of students) {
    if (!s.checkedAt) continue;
    const i = Math.floor((Date.parse(s.checkedAt) - first) / HOUR);
    if (i >= 0 && i < 12) counts[i] += 1;
  }
  return counts.map((count, i) => {
    const h = new Date(first + i * HOUR + COLOMBO_OFFSET).getUTCHours();
    return { hour: `${String(h).padStart(2, "0")}:00`, count };
  });
}

export const STREAM_GRADES = ["A", "B", "C", "S", "F"] as const;
export type AlStreamGrades = { stream: string; total: number; counts: Record<(typeof STREAM_GRADES)[number], number> };

/** ICT grades A to F in each stream, biggest stream first. Students without one of those grades are left out. */
export function alStreamGrades(students: AlStudent[]): AlStreamGrades[] {
  const rows = new Map<string, AlStreamGrades>();
  for (const s of students) {
    if (!(STREAM_GRADES as readonly string[]).includes(s.ictGrade)) continue;
    const stream = s.stream.trim() || "Not given";
    let r = rows.get(stream);
    if (!r) {
      r = { stream, total: 0, counts: { A: 0, B: 0, C: 0, S: 0, F: 0 } };
      rows.set(stream, r);
    }
    r.total += 1;
    r.counts[s.ictGrade as (typeof STREAM_GRADES)[number]] += 1;
  }
  return [...rows.values()].sort((a, b) => b.total - a.total || a.stream.localeCompare(b.stream));
}

export type AlFinding = { text: string; base: string; filter: Partial<AlStudentFilters> };

const FINDINGS_MIN_RESULTS = 30;
const GROUP_MIN_RESULTS = 10;

/** Up to three plain facts from the numbers; none while there are too few results to say anything. */
export function alFindings(
  a: Pick<AlAnalyticsSummary, "ictRecordedCount" | "ictARate" | "islandTop100Count" | "byDistrict" | "byStream">,
): AlFinding[] {
  if (a.ictRecordedCount < FINDINGS_MIN_RESULTS) return [];
  const best = (rows: GroupResultStat[]) =>
    rows
      .filter((r) => r.collected >= GROUP_MIN_RESULTS && r.ictARate > a.ictARate)
      .sort((x, y) => y.ictARate - x.ictARate || y.collected - x.collected)[0];
  const out: AlFinding[] = [];
  const d = best(a.byDistrict);
  if (d) {
    out.push({
      text: `ICT A rate is ${Math.round(d.ictARate)}% in ${d.label} vs ${Math.round(a.ictARate)}% overall`,
      base: `${d.collected.toLocaleString()} results in ${d.label}`,
      filter: { district: d.label },
    });
  }
  const s = best(a.byStream);
  if (s) {
    out.push({
      text: `${s.label} has the best ICT A rate of any stream, ${Math.round(s.ictARate)}%`,
      base: `${s.collected.toLocaleString()} results in ${s.label}`,
      filter: { search: s.label },
    });
  }
  if (a.islandTop100Count > 0) {
    out.push({
      text: `${a.islandTop100Count.toLocaleString()} ${a.islandTop100Count === 1 ? "student is" : "students are"} in the island top 100`,
      base: `Of ${a.ictRecordedCount.toLocaleString()} ICT results`,
      filter: { status: "recorded" },
    });
  }
  return out.slice(0, 3);
}
