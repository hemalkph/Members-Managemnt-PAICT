// Calculations for the Insights tab: Z-scores, ranks, results, subjects and groups of students with a result.

import { pct } from "@/lib/al-results/analytics";
import { formatResultSummary, isResultRecorded, SHY_META, type AlShyBucket, type AlStudent } from "@/lib/al-results/types";

/** Fewer students than this get counts, never a percentage or a middle score. */
export const SMALL_GROUP = 10;
const FINDING_GROUP = 30;

export type InsightFilters = { stream: string; shy: string; district: string };
export type InsightGroup = { key: string; label: string; students: AlStudent[] };

const clean = (text: string) => text.replace(/\s+/g, " ").trim();
const grade = (text: string) => text.trim().toUpperCase();

/** Fixed order, so a stream keeps its colour whatever is filtered. "Non" is what the DoE prints for mixed subjects. */
export const INSIGHT_STREAMS = [
  "Engineering Technology",
  "Commerce",
  "Arts",
  "Bio Systems Technology",
  "Non",
  "Other",
] as const;
export type InsightStream = (typeof INSIGHT_STREAMS)[number];

export function streamOf(s: Pick<AlStudent, "stream">): InsightStream {
  const name = clean(s.stream);
  return INSIGHT_STREAMS.find((x) => x === name) ?? "Other";
}

const districtKey = (s: Pick<AlStudent, "district">) => clean(s.district).toLowerCase();

/** Students with a result who match every filter. An empty filter means everyone. */
export function insightStudents(students: AlStudent[], f: InsightFilters): AlStudent[] {
  const district = f.district.toLowerCase();
  return students.filter(
    (s) =>
      isResultRecorded(s) &&
      (!f.stream || streamOf(s) === f.stream) &&
      (!f.shy || s.shyBucket === f.shy) &&
      (!district || districtKey(s) === district),
  );
}

function groupBy(students: AlStudent[], keyOf: (s: AlStudent) => string): Map<string, AlStudent[]> {
  const map = new Map<string, AlStudent[]>();
  for (const s of students) {
    const key = keyOf(s);
    const list = map.get(key);
    if (list) list.push(s);
    else map.set(key, [s]);
  }
  return map;
}

const inOrder = (map: Map<string, AlStudent[]>, order: readonly { key: string; label: string }[]): InsightGroup[] =>
  order.flatMap(({ key, label }) => {
    const students = map.get(key);
    return students ? [{ key, label, students }] : [];
  });

export const byStream = (students: AlStudent[]) =>
  inOrder(groupBy(students, streamOf), INSIGHT_STREAMS.map((key) => ({ key, label: key === "Other" ? "Other streams" : key })));

export const byShy = (students: AlStudent[]) =>
  inOrder(
    groupBy(students, (s) => (s.shyBucket in SHY_META ? s.shyBucket : "unknown")),
    (Object.keys(SHY_META) as AlShyBucket[]).sort((a, b) => SHY_META[a].order - SHY_META[b].order).map((key) => ({ key, label: SHY_META[key].label })),
  );

export const byLiveClasses = (students: AlStudent[]) =>
  inOrder(
    groupBy(students, (s) => String(Math.min(4, Math.max(0, s.liveSessions)))),
    ["None", "1", "2", "3", "4 or more"].map((label, i) => ({ key: String(i), label })),
  );

/** Biggest first. The label is the first spelling met. */
export const byDistrict = (students: AlStudent[]): InsightGroup[] =>
  [...groupBy(students, districtKey)]
    .map(([key, list]) => ({ key, label: clean(list[0].district) || "Not given", students: list }))
    .sort((a, b) => b.students.length - a.students.length || a.label.localeCompare(b.label));

// Z-score

const zValues = (students: AlStudent[]) =>
  students.flatMap((s) => (s.zScore === null ? [] : [s.zScore])).sort((a, b) => a - b);

function quantile(sorted: number[], p: number): number {
  const at = (sorted.length - 1) * p;
  const low = Math.floor(at);
  const high = Math.ceil(at);
  return sorted[low] + (sorted[high] - sorted[low]) * (at - low);
}

export type ZSummary = { n: number; p10: number; p25: number; mid: number; p75: number; p90: number };

/** Null when nobody has a Z-score. */
export function zSummary(students: AlStudent[]): ZSummary | null {
  const z = zValues(students);
  if (z.length === 0) return null;
  return { n: z.length, p10: quantile(z, 0.1), p25: quantile(z, 0.25), mid: quantile(z, 0.5), p75: quantile(z, 0.75), p90: quantile(z, 0.9) };
}

export const Z_STEP = 0.25;
export type ZBin = { from: number; to: number; total: number; students: AlStudent[] };

/** Steps of 0.25 from the lowest score to the highest. A score on an edge goes in the upper step. */
export function zHistogram(students: AlStudent[]): ZBin[] {
  const steps = groupBy(
    students.filter((s) => s.zScore !== null),
    (s) => String(Math.floor(s.zScore! / Z_STEP)),
  );
  if (steps.size === 0) return [];
  const keys = [...steps.keys()].map(Number);
  const first = Math.min(...keys);
  return Array.from({ length: Math.max(...keys) - first + 1 }, (_, i) => {
    const step = first + i;
    const list = steps.get(String(step)) ?? [];
    return { from: step * Z_STEP, to: (step + 1) * Z_STEP, total: list.length, students: list };
  });
}

/** How many of these students scored lower than z. */
export function shareBelow(students: AlStudent[], z: number): { below: number; n: number; pct: number } | null {
  const all = zValues(students);
  if (all.length === 0) return null;
  const below = all.filter((v) => v < z).length;
  return { below, n: all.length, pct: Math.floor((below / all.length) * 100) }; // rounded down, so 100% means everyone
}

// Ranks. Island and district ranks are given inside each stream.

export type RankField = "islandRank" | "districtRank";
type Band = { label: string; to: number };

export const ISLAND_BANDS: Band[] = [
  { label: "1 to 100", to: 100 },
  { label: "101 to 500", to: 500 },
  { label: "501 to 1,000", to: 1000 },
  { label: "1,001 to 5,000", to: 5000 },
  { label: "5,001 to 10,000", to: 10000 },
  { label: "10,001 to 25,000", to: 25000 },
  { label: "Over 25,000", to: Infinity },
];
export const DISTRICT_BANDS: Band[] = [
  { label: "1 to 10", to: 10 },
  { label: "11 to 50", to: 50 },
  { label: "51 to 100", to: 100 },
  { label: "101 to 500", to: 500 },
  { label: "501 to 1,000", to: 1000 },
  { label: "Over 1,000", to: Infinity },
];

export function rankBands(students: AlStudent[], field: RankField): InsightGroup[] {
  const bands = field === "islandRank" ? ISLAND_BANDS : DISTRICT_BANDS;
  const rows = bands.map((b): InsightGroup => ({ key: b.label, label: b.label, students: [] }));
  for (const s of students) {
    const rank = s[field];
    if (rank !== null) rows[bands.findIndex((b) => rank <= b.to)].students.push(s);
  }
  return rows;
}

export const bestRanked = (students: AlStudent[], field: RankField, limit: number): AlStudent[] =>
  students
    .filter((s) => s[field] !== null)
    .sort((a, b) => a[field]! - b[field]! || (b.zScore ?? -Infinity) - (a.zScore ?? -Infinity))
    .slice(0, limit);

// Overall result

export const PASS_LEVELS = [
  { key: "3", label: "Passed all three" },
  { key: "2", label: "Passed two" },
  { key: "1", label: "Passed one" },
  { key: "0", label: "Passed none" },
  { key: "absent", label: "Absent for all" },
] as const;
export type PassLevel = (typeof PASS_LEVELS)[number]["key"];

const PASSES = new Set(["A", "B", "C", "S"]);

/** How many of the three subjects were passed (A to S). Null when three grades aren't saved. */
export function passLevel(s: Pick<AlStudent, "subjects">): PassLevel | null {
  const core = s.subjects.map((x) => grade(x.grade)).filter(Boolean).slice(0, 3);
  if (core.length < 3) return null;
  if (core.every((g) => g === "AB")) return "absent";
  return String(core.filter((g) => PASSES.has(g)).length) as PassLevel;
}

/** Who passed all three, out of the students who sat the exam. */
export function passedAll(students: AlStudent[]): { passed: number; n: number; pct: number } {
  let passed = 0;
  let n = 0;
  for (const s of students) {
    const level = passLevel(s);
    if (level === null || level === "absent") continue;
    n += 1;
    if (level === "3") passed += 1;
  }
  return { passed, n, pct: Math.round(pct(passed, n)) };
}

/** Results such as "1C 2S", most common first. */
export const resultPatterns = (students: AlStudent[]): InsightGroup[] =>
  [...groupBy(students, (s) => formatResultSummary(s.subjects))]
    .filter(([label]) => label)
    .map(([label, list]) => ({ key: label, label, students: list }))
    .sort((a, b) => b.students.length - a.students.length || a.label.localeCompare(b.label));

// Subjects

export const INSIGHT_GRADES = ["A", "B", "C", "S", "F", "AB"] as const;
export type InsightGrade = (typeof INSIGHT_GRADES)[number];
const isGrade = (g: string): g is InsightGrade => (INSIGHT_GRADES as readonly string[]).includes(g);

export type GradeRow = { key: string; label: string; total: number; byGrade: Record<InsightGrade, AlStudent[]> };

const gradeRow = (key: string, label: string): GradeRow => ({
  key,
  label,
  total: 0,
  byGrade: { A: [], B: [], C: [], S: [], F: [], AB: [] },
});

const subjectLabel = (key: string) =>
  key === "INFORMATION & COMMUNICATION TECHNOLOGY" ? "ICT" : key.toLowerCase().replace(/(^|[\s(/-])[a-z]/g, (c) => c.toUpperCase()).replace(/ (For|And|Of) /g, (w) => w.toLowerCase());

/** Grades in every subject, the most taken first. */
export function subjectGrades(students: AlStudent[]): GradeRow[] {
  const rows = new Map<string, GradeRow>();
  for (const s of students) {
    for (const x of s.subjects) {
      const g = grade(x.grade);
      const key = clean(x.name).toUpperCase();
      if (!key || !isGrade(g)) continue;
      let row = rows.get(key);
      if (!row) rows.set(key, (row = gradeRow(key, subjectLabel(key))));
      row.total += 1;
      row.byGrade[g].push(s);
    }
  }
  return [...rows.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
}

/** Everyone by one grade field: the ICT grade or General English. */
export function gradesOf(students: AlStudent[], field: "ictGrade" | "generalEnglishGrade"): GradeRow {
  const row = gradeRow(field, field === "ictGrade" ? "ICT" : "General English");
  for (const s of students) {
    const g = grade(s[field]);
    if (!isGrade(g)) continue;
    row.total += 1;
    row.byGrade[g].push(s);
  }
  return row;
}

const POINTS: Record<string, number> = { A: 5, B: 4, C: 3, S: 2, F: 1 };

/** Where ICT sits against the student's other two grades. Students absent for any of the three are left out. */
export function ictAgainstOthers(students: AlStudent[]): { best: AlStudent[]; level: AlStudent[]; weakest: AlStudent[] } {
  const out = { best: [] as AlStudent[], level: [] as AlStudent[], weakest: [] as AlStudent[] };
  for (const s of students) {
    const isIct = (name: string) => subjectLabel(clean(name).toUpperCase()) === "ICT";
    const ict = POINTS[grade(s.ictGrade)];
    const others = s.subjects.filter((x) => !isIct(x.name) && x.grade.trim()).map((x) => POINTS[grade(x.grade)]);
    if (!ict || others.length !== 2 || others.some((p) => !p)) continue;
    if (ict > Math.max(...others)) out.best.push(s);
    else if (ict < Math.min(...others)) out.weakest.push(s);
    else out.level.push(s);
  }
  return out;
}

// Findings

export type InsightFinding = { text: string; base: string; title: string; students: AlStudent[] };

/** Up to four facts in words. Only groups of 30 or more are compared. */
export function insightFindings(students: AlStudent[]): InsightFinding[] {
  const out: InsightFinding[] = [];
  const n = (value: number) => value.toLocaleString("en-US");

  const streams = byStream(students)
    .filter((g) => g.key !== "Other")
    .map((g) => ({ ...g, pass: passedAll(g.students) }))
    .filter((g) => g.pass.n >= FINDING_GROUP)
    .sort((a, b) => b.pass.passed / b.pass.n - a.pass.passed / a.pass.n);
  if (streams.length > 1) {
    const top = streams[0];
    out.push({
      text: `${top.label} has the biggest share passing all three, ${top.pass.pct}%`,
      base: `${n(top.pass.passed)} of ${n(top.pass.n)} students`,
      title: `${top.label}, passed all three`,
      students: top.students.filter((s) => passLevel(s) === "3"),
    });
  }

  const ict = ictAgainstOthers(students);
  const compared = ict.best.length + ict.level.length + ict.weakest.length;
  if (compared >= FINDING_GROUP) {
    const weak = ict.weakest.length > ict.best.length;
    const list = weak ? ict.weakest : ict.best;
    out.push({
      text: `ICT was the ${weak ? "weakest" : "best"} subject for ${Math.round(pct(list.length, compared))}% of students`,
      base: `${n(list.length)} of ${n(compared)} students`,
      title: `ICT was the ${weak ? "weakest" : "best"} subject`,
      students: list,
    });
  }

  const middles = (groups: InsightGroup[]) =>
    groups
      .map((g) => ({ ...g, z: zSummary(g.students) }))
      .filter((g) => g.z !== null && g.z.n >= FINDING_GROUP)
      .sort((a, b) => b.z!.mid - a.z!.mid);

  const shy = middles(byShy(students));
  if (shy.length > 1) {
    const last = shy[shy.length - 1];
    out.push({
      text: `${shy[0].label} has the highest middle Z-score, ${shy[0].z!.mid.toFixed(2)}`,
      base: `${last.label} is at ${last.z!.mid.toFixed(2)}`,
      title: `${shy[0].label} students`,
      students: shy[0].students,
    });
  }

  const districts = middles(byDistrict(students).filter((g) => g.key));
  if (districts.length > 1) {
    const top = districts[0];
    out.push({
      text: `${top.label} has the highest middle Z-score of the districts, ${top.z!.mid.toFixed(2)}`,
      base: `${n(top.z!.n)} students with a Z-score`,
      title: `${top.label} students`,
      students: top.students,
    });
  }
  return out;
}
