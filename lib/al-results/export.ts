// The columns, students and order someone picks for an A/L export, for the Excel and the CSV file.

import { byDistrictRank, byIsland, byName, byZ } from "@/lib/al-results/order";
import { NO_CALLS, type CallSummary } from "@/lib/al-results/calls";
import { CHECK_STATUS_META, formatResultSummary, isResultRecorded, NIC_STATUS_META, SHY_META, type AlStudent } from "@/lib/al-results/types";
import { toFile, type ExportColumn } from "@/lib/marks/export";

export type AlExportKind = "xlsx" | "csv";
export type AlColumnFormat = "z" | "int" | "dec" | "grade";
type Names = ReadonlyMap<string, string>;
/** By student. Undefined until the calls are read, so their columns stay empty instead of saying "Not called". */
export type AlCalls = ReadonlyMap<string, CallSummary> | undefined;
type Known = ExportColumn & {
  label: string;
  width: number;
  format?: AlColumnFormat;
  /** Phone numbers, email and NIC: for A/L editors only. */
  contact?: true;
  /** From the calling list, which is read only when an export is opened. */
  calls?: true;
  value: (s: AlStudent, names: Names, calls?: AlCalls) => string | number | null;
};

const grade = (g: string | undefined) => (g ?? "").trim().toUpperCase();
const column = (key: string, label: string, width: number, value: Known["value"], more: Partial<Known> = {}): Known => ({
  key,
  label,
  heading: label,
  width,
  value,
  ...more,
});

const callColumn = (key: string, label: string, width: number, value: (c: CallSummary) => string | number, more: Partial<Known> = {}) =>
  column(key, label, width, (s, _, calls) => (calls ? value(calls.get(s.id) ?? NO_CALLS) : ""), { ...more, calls: true });
const yesNo = (on: boolean) => (on ? "Yes" : "No");

const COLUMNS: Known[] = [
  column("name", "Name", 32, (s) => s.fullName),
  column("stream", "Stream", 24, (s) => s.stream),
  column("ict", "ICT", 8, (s) => grade(s.ictGrade), { format: "grade" }),
  column("z", "Z-score", 14, (s) => s.zScore, { format: "z" }),
  column("districtRank", "District rank", 14, (s) => s.districtRank, { format: "int" }),
  column("islandRank", "Island rank", 13, (s) => s.islandRank, { format: "int" }),
  column("english", "General English", 17, (s) => grade(s.generalEnglishGrade), { format: "grade" }),
  column("results", "Results", 14, (s) => s.resultSummary.trim() || formatResultSummary(s.subjects)),
  column("subjects", "Subjects", 44, (s) => s.subjects.map((x) => `${x.name} ${grade(x.grade)}`.trim()).join(", ")),
  ...[0, 1, 2].flatMap((i) => [
    column(`subject${i + 1}`, `Subject ${i + 1}`, 26, (s) => s.subjects[i]?.name ?? ""),
    column(`grade${i + 1}`, `Grade ${i + 1}`, 10, (s) => grade(s.subjects[i]?.grade), { format: "grade" as const }),
  ]),
  column("district", "District", 16, (s) => s.district),
  column("school", "School", 32, (s) => s.school),
  column("institute", "Institute", 22, (s) => s.institute),
  column("assigned", "Assigned to", 22, (s, names) => (s.assignedTo ? (names.get(s.assignedTo) ?? "") : "")),
  column("status", "Status", 18, (s) => CHECK_STATUS_META[s.checkStatus]?.label ?? s.checkStatus),
  column("doeName", "DoE name", 32, (s) => s.doeName),
  column("index", "Index number", 15, (s) => s.examIndexNumber),
  column("general", "Common General Test", 21, (s) => s.commonGeneralTest),
  column("shy", "Shy", 14, (s) => SHY_META[s.shyBucket]?.label ?? s.shyBucket),
  column("verified", "Verified", 11, (s) => yesNo(s.resultVerified)),
  column("source", "Result source", 18, (s) => s.resultSource ?? ""),
  column("nicStatus", "NIC status", 14, (s) => NIC_STATUS_META[s.nicStatus]?.label ?? s.nicStatus),
  column("enrollments", "Enrollments", 13, (s) => s.enrollments, { format: "int" }),
  column("live", "Live sessions", 14, (s) => s.liveSessions, { format: "int" }),
  column("recordings", "Recordings", 12, (s) => s.recordingsWatched, { format: "int" }),
  column("hours", "Study hours", 13, (s) => s.studyHours, { format: "dec" }),
  column("merged", "Merged accounts", 17, (s) => s.mergedCount, { format: "int" }),
  column("notes", "Notes", 36, (s) => s.followupNotes),
  callColumn("callStatus", "Call status", 22, (c) => c.status),
  callColumn("callAttempts", "Call attempts", 15, (c) => c.attempts, { format: "int" }),
  callColumn("lastCalled", "Last called", 18, (c) => c.lastCalled),
  callColumn("lastCaller", "Last caller", 22, (c) => c.lastCaller),
  callColumn("publishOk", "Name and photo allowed", 25, (c) => (c.publishOk === null ? "Not asked" : yesNo(c.publishOk))),
  callColumn("photoReceived", "Photo received", 16, (c) => yesNo(c.photoReceived)),
  column("mobile", "Mobile", 15, (s) => s.mobile, { contact: true }),
  column("whatsapp", "WhatsApp", 15, (s) => s.whatsapp, { contact: true }),
  column("email", "Email", 30, (s) => s.email, { contact: true }),
  column("nic", "NIC", 16, (s) => s.nic, { contact: true }),
];
const BY_KEY = new Map(COLUMNS.map((c) => [c.key, c]));

const START = ["name", "stream", "ict", "z", "districtRank", "islandRank", "english", "results"];
const END = ["district", "school", "institute", "assigned", "status"];
const USUAL: Record<AlExportKind, string[]> = {
  xlsx: [...START, "subjects", ...END],
  csv: [...START, "subject1", "grade1", "subject2", "grade2", "subject3", "grade3", ...END],
};

export const alColumn = (key: string): Known | undefined => BY_KEY.get(key);

/** Every column this person may put in a file. */
export function alAllColumns(contacts: boolean): Known[] {
  return contacts ? COLUMNS : COLUMNS.filter((c) => !c.contact);
}

export function alUsualColumns(kind: AlExportKind): ExportColumn[] {
  return USUAL[kind].map((key) => ({ key, heading: BY_KEY.get(key)!.heading }));
}

export const alHasContacts = (columns: ExportColumn[]) => columns.some((c) => BY_KEY.get(c.key)?.contact);
export const alHasCalls = (columns: ExportColumn[]) => columns.some((c) => BY_KEY.get(c.key)?.calls);
export const withoutContacts = (columns: ExportColumn[]) => columns.filter((c) => !BY_KEY.get(c.key)?.contact);

/** The columns kept from last time, or the usual ones. Anything unknown, repeated or not allowed is dropped. */
export function readAlColumns(saved: string | null, kind: AlExportKind, contacts: boolean): ExportColumn[] {
  const known = new Set(alAllColumns(contacts).map((c) => c.key));
  try {
    const list: unknown = JSON.parse(saved ?? "");
    const columns = (Array.isArray(list) ? list : []).flatMap((c): ExportColumn[] =>
      typeof c?.heading === "string" && known.delete(c.key) ? [{ key: c.key, heading: c.heading.slice(0, 60) }] : [],
    );
    if (columns.length) return columns;
  } catch {
    // Nothing kept yet, or something else wrote there.
  }
  return alUsualColumns(kind);
}

/** Both ends count. Null is no limit. */
export type AlRange = { from: number | null; to: number | null };
export type AlRangeKey = "z" | "districtRank" | "islandRank";
const ANY: AlRange = { from: null, to: null };
export const hasLimit = (r: AlRange) => r.from !== null || r.to !== null;
/** A student without the number is never in a range. */
export const inRange = (n: number | null, r: AlRange) => n !== null && n >= (r.from ?? -Infinity) && n <= (r.to ?? Infinity);
export const rangeInWords = ({ from, to }: AlRange) =>
  from !== null && to !== null ? `${from} to ${to}` : from !== null ? `from ${from}` : `up to ${to}`;

export type AlExportFilters = Record<AlRangeKey, AlRange> & {
  status: "any" | "collected" | "waiting";
  /** Empty is every ICT grade, and students without one. */
  grades: string[];
  /** Empty is every stream, and students without one. */
  streams: string[];
  /** Null is every district. */
  district: string | null;
};
export const AL_EVERYONE: AlExportFilters = { status: "any", grades: [], streams: [], district: null, z: ANY, districtRank: ANY, islandRank: ANY };
export type AlExportSort = "z" | "districtRank" | "island" | "name" | "district";

const ORDER: Record<AlExportSort, (a: AlStudent, b: AlStudent) => number> = {
  z: byZ,
  // Every district and stream has its own rank 1, so level students go by Z-score.
  districtRank: (a, b) => byDistrictRank(a, b) || byZ(a, b),
  island: (a, b) => byIsland(a, b) || byZ(a, b),
  name: byName,
  // One district at a time, best rank first. Students without a district come last.
  district: (a, b) =>
    Number(!a.district.trim()) - Number(!b.district.trim()) || a.district.trim().localeCompare(b.district.trim()) || byDistrictRank(a, b) || byZ(a, b),
};

export function pickAlStudents(students: AlStudent[], f: AlExportFilters, sort: AlExportSort): AlStudent[] {
  return students
    .filter(
      (s) =>
        (f.status === "any" || isResultRecorded(s) === (f.status === "collected")) &&
        (f.grades.length === 0 || f.grades.includes(grade(s.ictGrade))) &&
        (f.streams.length === 0 || f.streams.includes(s.stream.trim())) &&
        (f.district === null || s.district.trim() === f.district) &&
        (!hasLimit(f.z) || inRange(s.zScore, f.z)) &&
        (!hasLimit(f.districtRank) || inRange(s.districtRank, f.districtRank)) &&
        (!hasLimit(f.islandRank) || inRange(s.islandRank, f.islandRank)),
    )
    .sort(ORDER[sort]);
}

/** What the filters keep, for the Summary sheet, since its counts are of these students only. */
export function alFiltersInWords(f: AlExportFilters): string {
  return [
    f.status === "collected" ? "results collected" : f.status === "waiting" ? "not collected yet" : "",
    f.grades.length ? `ICT ${f.grades.join(" or ")}` : "",
    f.streams.join(" or "),
    f.district ?? "",
    hasLimit(f.z) ? `Z-score ${rangeInWords(f.z)}` : "",
    hasLimit(f.districtRank) ? `district rank ${rangeInWords(f.districtRank)}` : "",
    hasLimit(f.islandRank) ? `island rank ${rangeInWords(f.islandRank)}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/** The cells as text, for the CSV and for the look at the file before it is made. */
export function alCells(students: AlStudent[], columns: ExportColumn[], names: Names, calls?: AlCalls): string[][] {
  const known = columns.flatMap((c) => BY_KEY.get(c.key) ?? []);
  return students.map((s) =>
    known.map((c) => {
      const v = c.value(s, names, calls);
      return c.format === "z" && typeof v === "number" ? v.toFixed(4) : String(v ?? "");
    }),
  );
}

export function toAlCsv(students: AlStudent[], columns: ExportColumn[], names: Names, calls?: AlCalls): string {
  return toFile("excel", { headings: columns.map((c) => c.heading.trim()), cells: alCells(students, columns, names, calls) });
}
