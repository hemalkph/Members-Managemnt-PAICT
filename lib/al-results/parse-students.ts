// Pure parser, deduplicator, real-NIC recoverer, and shy classifier for LMS Students exports
// (Results.xlsx or .csv). Reuses the app's zero-dependency parseXlsx / parseCsv / parseNic / phone helpers.

import { parseXlsx } from "@/lib/fees/xlsx";
import { normalizeWaPhone } from "@/lib/fees/phone";
import { parseNic } from "@/lib/members/nic";
import { parseCsv } from "@/lib/students/csv";
import type { AlNicStatus, AlShyBucket } from "@/lib/al-results/types";

export type RawLmsStudentRow = {
  fullName: string;
  examYearRaw: string;
  email: string;
  emailNorm: string;
  nicRaw: string;
  nicNorm: string;
  mobileRaw: string;
  mobileNorm: string | null;
  whatsappRaw: string;
  whatsappNorm: string | null;
  dobRaw: string;
  gender: string;
  district: string;
  school: string;
  institute: string;
  address: string;
  lmsStudentIndex: string;
  joinedDate: string;
  enrollments: number;
  liveSessions: number;
  recordingsWatched: number;
  studyHours: number;
  papersWritten: number;
};

export type ImportableAlStudent = {
  student_key: string;
  full_name: string;
  email: string;
  alternate_emails: string[];
  nic: string;
  nic_status: AlNicStatus;
  alternate_nics: string[];
  mobile: string;
  mobile_norm: string | null;
  whatsapp: string;
  whatsapp_norm: string | null;
  date_of_birth: string | null;
  gender: string;
  district: string;
  school: string;
  institute: string;
  address: string;
  lms_student_index: string;
  joined_date: string;
  shy_bucket: AlShyBucket;
  birth_year: number | null;
  enrollments: number;
  live_sessions: number;
  recordings_watched: number;
  study_hours: number;
  papers_written: number;
  merged_count: number;
  source_exam_year: string;
};

export type ExamYearCount = {
  label: string;
  rawValue: string;
  count: number;
  enrolledCount: number;
};

export type ParsedStudentsWorkbook = {
  fileName: string;
  sheetName: string | null;
  totalRows: number;
  examYearCounts: ExamYearCount[];
  rawRows: RawLmsStudentRow[];
  warnings: string[];
};

export type DeduplicatedImportPreview = {
  examYear: number;
  selectedYearFilter: string[];
  rawRowCount: number;
  uniqueCount: number;
  duplicatesMerged: number;
  recoveredNicsCount: number;
  validNicCount: number;
  parentNicCount: number;
  missingOrInvalidNicCount: number;
  qualityCount: number;
  enrolledCount: number;
  mergedSampleNames: string[];
  students: ImportableAlStudent[];
};

function cleanStr(v: string | undefined | null): string {
  return (v ?? "").replace(/\s+/g, " ").trim();
}

function toInt(v: string | undefined | null): number {
  const n = Number((v ?? "").replace(/,/g, "").trim());
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

export function normalizeNicRaw(raw: string | undefined | null): string {
  return (raw ?? "").trim().toUpperCase().replace(/[\s-]+/g, "");
}

/**
 * Parse LMS DOB strings like "29/07/2007, 05:30:00", "29/07/2007", or "2007-07-29".
 * Rejects impossible / bogus birth years (e.g. 1722 or 2026) relative to the exam year.
 */
export function parseStudentDob(raw: string | undefined | null, examYear: number): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;

  let y: number;
  let m: number;
  let d: number;

  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  const ymd = s.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})/);
  if (dmy) {
    d = parseInt(dmy[1], 10);
    m = parseInt(dmy[2], 10);
    y = parseInt(dmy[3], 10);
  } else if (ymd) {
    y = parseInt(ymd[1], 10);
    m = parseInt(ymd[2], 10);
    d = parseInt(ymd[3], 10);
  } else {
    return null;
  }

  // Reject bogus years like 1722 or future/today dates like 2026.
  if (y < 1950 || y > examYear - 14) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * Classify a NIC string for an A/L exam year.
 * - "valid": parses via Sri Lankan NIC rules AND birth year is within plausible student age (> examYear - 26).
 * - "parent_nic": valid Sri Lankan NIC whose birth year <= examYear - 26 (e.g. <= 2000 for 2026 A/L).
 * - "invalid": non-empty string that does not parse as a valid Sri Lankan NIC.
 * - "missing": empty.
 */
export function classifyStudentNic(
  nicRaw: string | undefined | null,
  examYear: number,
): { status: AlNicStatus; clean: string; dobFromNic: string | null; birthYear: number | null; gender: "male" | "female" | null } {
  const clean = normalizeNicRaw(nicRaw);
  if (!clean) return { status: "missing", clean: "", dobFromNic: null, birthYear: null, gender: null };

  const parsed = parseNic(clean);
  if (!parsed) return { status: "invalid", clean, dobFromNic: null, birthYear: null, gender: null };

  const birthYear = parseInt(parsed.dateOfBirth.slice(0, 4), 10);
  if (birthYear < 1940 || birthYear > examYear - 14) {
    return { status: "invalid", clean, dobFromNic: null, birthYear: null, gender: null };
  }
  if (birthYear <= examYear - 26) {
    return { status: "parent_nic", clean, dobFromNic: parsed.dateOfBirth, birthYear, gender: parsed.gender };
  }
  return { status: "valid", clean, dobFromNic: parsed.dateOfBirth, birthYear, gender: parsed.gender };
}

/**
 * Estimate Sri Lankan A/L shy (attempt) from YYYY-MM-DD birth date.
 * School intake runs Feb -> Jan: e.g. for 2026 A/L, 1st shy = 2007 intake (Feb 2007 .. Jan 2008).
 * Fixes the build_2026AL.py bug where non-January DOBs accidentally returned doy=31 (shifting everyone back 1 shy).
 */
export function computeShyBucket(isoDob: string | null, examYear: number): { shy: AlShyBucket; birthYear: number | null } {
  if (!isoDob) return { shy: "unknown", birthYear: null };
  const m = isoDob.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return { shy: "unknown", birthYear: null };
  const year = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  if (year < 1940 || year > examYear - 14) return { shy: "unknown", birthYear: null };

  // January births belong to the previous calendar year's school intake.
  const intake = month === 1 ? year - 1 : year;
  const firstShyIntake = examYear - 19; // 2007 for 2026 A/L
  const attempt = firstShyIntake - intake + 1;

  if (attempt === 1) return { shy: "1st", birthYear: year };
  if (attempt === 2) return { shy: "2nd", birthYear: year };
  if (attempt === 3) return { shy: "3rd", birthYear: year };
  if (attempt > 3) return { shy: "older", birthYear: year };
  return { shy: "early", birthYear: year };
}

/** Tokenize a student's name for compatibility matching (prevents merging siblings who share a phone). */
function nameTokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\u0D80-\u0DFF]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

export function areStudentNamesCompatible(a: string, b: string): boolean {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (ta.length === 0 || tb.length === 0) return true;

  const setB = new Set(tb);
  for (const t of ta) {
    if (setB.has(t)) return true;
  }
  // Prefix / minor spelling match on tokens >= 4 chars (e.g. "Sithum" vs "Sithumi", "Nethmina" vs "Nethmin")
  for (const x of ta) {
    if (x.length < 4) continue;
    for (const y of tb) {
      if (y.length < 4) continue;
      if (x.startsWith(y.slice(0, 4)) || y.startsWith(x.slice(0, 4))) return true;
    }
  }
  return false;
}

const HEADER_ALIASES: Record<keyof Omit<RawLmsStudentRow, "emailNorm" | "nicNorm" | "mobileNorm" | "whatsappNorm">, string[]> = {
  fullName: ["student name", "full name", "name"],
  // Class enrolment exports carry both; the class's year is the batch the student sat with.
  examYearRaw: ["class exam year", "exam year", "batch", "a/l year", "al year"],
  email: ["email", "gmail", "e-mail"],
  nicRaw: ["nic", "nic number", "national identity card"],
  mobileRaw: ["mobile", "mobile number", "phone", "phone number"],
  whatsappRaw: ["whatsapp", "whatsapp number", "wa"],
  dobRaw: ["date of birth", "dob", "birth date"],
  gender: ["gender", "sex"],
  district: ["district"],
  school: ["school"],
  institute: ["institute", "centre", "center"],
  address: ["address", "postal address"],
  lmsStudentIndex: ["student index", "lms index", "index", "index no"],
  joinedDate: ["joined date", "created at", "registered date"],
  enrollments: ["enrollments", "enrolments"],
  liveSessions: ["live sessions joined", "live sessions", "live"],
  recordingsWatched: ["recordings watched", "recordings"],
  studyHours: ["study hours", "hours"],
  papersWritten: ["papers written", "papers"],
};

function findHeaderRow(rows: string[][]): { rowIndex: number; colMap: Record<string, number> } | null {
  const maxScan = Math.min(rows.length, 15);
  for (let i = 0; i < maxScan; i++) {
    const normalized = rows[i].map((c) => cleanStr(c).toLowerCase());
    const colMap: Record<string, number> = {};
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      // Aliases are in priority order, so the first alias with a column wins.
      for (const alias of aliases) {
        const idx = normalized.indexOf(alias);
        if (idx >= 0) {
          colMap[field] = idx;
          break;
        }
      }
    }
    // Must at least have Student name and one of Email / NIC / Mobile / Exam year.
    if (
      colMap.fullName !== undefined &&
      (colMap.email !== undefined || colMap.nicRaw !== undefined || colMap.mobileRaw !== undefined || colMap.examYearRaw !== undefined)
    ) {
      return { rowIndex: i, colMap };
    }
  }
  return null;
}

/** Parse a Results.xlsx or .csv ArrayBuffer into raw LMS student rows + detected exam years. */
export async function parseStudentsWorkbook(fileName: string, buffer: ArrayBuffer): Promise<ParsedStudentsWorkbook> {
  const isCsv = /\.csv$/i.test(fileName);
  let targetSheetName: string | null = null;
  let targetRows: string[][] = [];
  let headerInfo: { rowIndex: number; colMap: Record<string, number> } | null = null;

  if (isCsv) {
    const text = new TextDecoder("utf-8").decode(buffer).replace(/^\uFEFF/, "");
    targetRows = parseCsv(text);
    headerInfo = findHeaderRow(targetRows);
  } else {
    const sheets = await parseXlsx(buffer);
    for (const sheet of sheets) {
      const found = findHeaderRow(sheet.rows);
      if (found) {
        targetSheetName = sheet.name;
        targetRows = sheet.rows;
        headerInfo = found;
        break;
      }
    }
  }

  if (!headerInfo) {
    throw new Error(
      'Could not find a "Student name" header row. Please upload the LMS Students export (Results.xlsx or .csv).',
    );
  }

  const { rowIndex, colMap } = headerInfo;
  const get = (row: string[], field: string) => {
    const idx = colMap[field];
    return idx !== undefined ? cleanStr(row[idx]) : "";
  };

  const rawRows: RawLmsStudentRow[] = [];
  const warnings: string[] = [];

  for (let i = rowIndex + 1; i < targetRows.length; i++) {
    const row = targetRows[i];
    const firstCell = cleanStr(row[0]).toLowerCase();
    // Stop at LMS "Item, Value" summary footer (e.g. Report: Students / Rows: 7036).
    if (firstCell === "item" && cleanStr(row[1]).toLowerCase() === "value") break;
    if (firstCell === "report" && cleanStr(row[1]).toLowerCase() === "students") break;

    const fullName = get(row, "fullName");
    if (!fullName) continue;

    const email = get(row, "email");
    const nicRaw = get(row, "nicRaw");
    const mobileRaw = get(row, "mobileRaw");
    const whatsappRaw = get(row, "whatsappRaw");

    rawRows.push({
      fullName,
      examYearRaw: get(row, "examYearRaw"),
      email,
      emailNorm: email.toLowerCase(),
      nicRaw,
      nicNorm: normalizeNicRaw(nicRaw),
      mobileRaw,
      mobileNorm: normalizeWaPhone(mobileRaw),
      whatsappRaw,
      whatsappNorm: normalizeWaPhone(whatsappRaw),
      dobRaw: get(row, "dobRaw"),
      gender: get(row, "gender"),
      district: get(row, "district"),
      school: get(row, "school"),
      institute: get(row, "institute"),
      address: get(row, "address"),
      lmsStudentIndex: get(row, "lmsStudentIndex"),
      joinedDate: get(row, "joinedDate").slice(0, 10),
      enrollments: toInt(get(row, "enrollments")),
      liveSessions: toInt(get(row, "liveSessions")),
      recordingsWatched: toInt(get(row, "recordingsWatched")),
      studyHours: toInt(get(row, "studyHours")),
      papersWritten: toInt(get(row, "papersWritten")),
    });
  }

  if (rawRows.length === 0) {
    throw new Error("No student rows were found in this file.");
  }

  // Summarize exam years available in the file.
  const yearMap = new Map<string, { rawValue: string; label: string; count: number; enrolledCount: number }>();
  for (const r of rawRows) {
    const rawValue = r.examYearRaw;
    const label = rawValue || "Unspecified";
    const cur = yearMap.get(rawValue) ?? { rawValue, label, count: 0, enrolledCount: 0 };
    cur.count++;
    if (r.enrollments > 0) cur.enrolledCount++;
    yearMap.set(rawValue, cur);
  }
  const examYearCounts = [...yearMap.values()].sort((a, b) => b.count - a.count);

  if (colMap.nicRaw === undefined) {
    warnings.push("No NIC column detected — students can still be imported and checked via Index Number or self-submission.");
  }

  return {
    fileName,
    sheetName: targetSheetName,
    totalRows: rawRows.length,
    examYearCounts,
    rawRows,
    warnings,
  };
}

/** Pick default raw exam-year values matching a campaign's numeric year (e.g. 2026 -> ["2026 A/L", "2026"]). */
export function defaultExamYearValues(counts: ExamYearCount[], examYear: number): string[] {
  const yearStr = String(examYear);
  const matches = counts
    .filter((c) => c.rawValue === yearStr || c.rawValue.toUpperCase() === `${yearStr} A/L` || c.rawValue.includes(yearStr))
    .map((c) => c.rawValue);
  if (matches.length > 0) return matches;
  return counts.map((c) => c.rawValue);
}

/**
 * Filter to selected exam years, recover missing/parent NICs from other rows in the full workbook,
 * deduplicate multi-account students via Union-Find, and compute shy & NIC health.
 */
export function buildDeduplicatedStudents(
  workbook: ParsedStudentsWorkbook,
  examYear: number,
  selectedYearRawValues: string[],
): DeduplicatedImportPreview {
  const selectedSet = new Set(selectedYearRawValues);

  // Build cross-year valid-NIC lookup from ALL rows in Results.xlsx (phone -> [{name, nic}] & email -> nic)
  // so a 2026 student who enrolled with a parent NIC on one account can automatically inherit
  // their real student NIC from another LMS account in the same workbook!
  const crossYearNicByPhone = new Map<string, { name: string; nic: string }[]>();
  const crossYearNicByEmail = new Map<string, string>();

  for (const r of workbook.rawRows) {
    const nicCheck = classifyStudentNic(r.nicRaw, examYear);
    if (nicCheck.status !== "valid") continue;
    if (r.emailNorm) crossYearNicByEmail.set(r.emailNorm, nicCheck.clean);
    for (const ph of [r.whatsappNorm, r.mobileNorm]) {
      if (!ph) continue;
      const list = crossYearNicByPhone.get(ph) ?? [];
      list.push({ name: r.fullName, nic: nicCheck.clean });
      crossYearNicByPhone.set(ph, list);
    }
  }

  const targetRows = workbook.rawRows.filter((r) => selectedSet.has(r.examYearRaw));

  // Union-Find deduplication across targetRows.
  const n = targetRows.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const byNic = new Map<string, number>();
  const byEmail = new Map<string, number>();
  const byPhone = new Map<string, number[]>();
  const byLmsIndex = new Map<string, number[]>();

  for (let i = 0; i < n; i++) {
    const r = targetRows[i];
    const nicInfo = classifyStudentNic(r.nicRaw, examYear);
    if (nicInfo.status === "valid" || nicInfo.status === "parent_nic") {
      // Only auto-merge by parent_nic when names are also compatible (prevents merging two siblings using dad's NIC!).
      const prev = byNic.get(nicInfo.clean);
      if (prev !== undefined) {
        if (nicInfo.status === "valid" || areStudentNamesCompatible(targetRows[prev].fullName, r.fullName)) {
          union(prev, i);
        }
      } else {
        byNic.set(nicInfo.clean, i);
      }
    }

    if (r.emailNorm) {
      const prev = byEmail.get(r.emailNorm);
      if (prev !== undefined) union(prev, i);
      else byEmail.set(r.emailNorm, i);
    }

    for (const ph of new Set([r.whatsappNorm, r.mobileNorm].filter((x): x is string => Boolean(x)))) {
      const list = byPhone.get(ph);
      if (list) {
        for (const prevIdx of list) {
          if (areStudentNamesCompatible(targetRows[prevIdx].fullName, r.fullName)) {
            union(prevIdx, i);
            break;
          }
        }
        list.push(i);
      } else {
        byPhone.set(ph, [i]);
      }
    }

    if (r.lmsStudentIndex) {
      const idxKey = r.lmsStudentIndex.toLowerCase();
      const list = byLmsIndex.get(idxKey);
      if (list) {
        for (const prevIdx of list) {
          if (areStudentNamesCompatible(targetRows[prevIdx].fullName, r.fullName)) {
            union(prevIdx, i);
            break;
          }
        }
        list.push(i);
      } else {
        byLmsIndex.set(idxKey, [i]);
      }
    }
  }

  // Group indices by root.
  const groups = new Map<number, RawLmsStudentRow[]>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    const list = groups.get(root) ?? [];
    list.push(targetRows[i]);
    groups.set(root, list);
  }

  const students: ImportableAlStudent[] = [];
  const usedKeys = new Set<string>();
  const mergedSampleNames: string[] = [];
  let duplicatesMerged = 0;
  let recoveredNicsCount = 0;
  let validNicCount = 0;
  let parentNicCount = 0;
  let missingOrInvalidNicCount = 0;
  let qualityCount = 0;
  let enrolledCount = 0;

  const nicRank = (s: AlNicStatus) => (s === "valid" ? 3 : s === "parent_nic" ? 2 : s === "invalid" ? 1 : 0);

  for (const rows of groups.values()) {
    // Sort most active row first so its name/email/contact take priority.
    const sorted = [...rows].sort((a, b) => {
      const scoreA = a.enrollments * 10_000 + a.liveSessions * 100 + a.recordingsWatched * 10 + a.studyHours;
      const scoreB = b.enrollments * 10_000 + b.liveSessions * 100 + b.recordingsWatched * 10 + b.studyHours;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return b.fullName.length - a.fullName.length;
    });

    if (sorted.length > 1) {
      duplicatesMerged += sorted.length - 1;
      if (mergedSampleNames.length < 25) mergedSampleNames.push(sorted[0].fullName);
    }

    // Choose best NIC inside the group.
    let bestNic = { status: "missing" as AlNicStatus, clean: "", dobFromNic: null as string | null, birthYear: null as number | null, gender: null as "male" | "female" | null };
    const allNics = new Set<string>();
    for (const r of sorted) {
      const c = classifyStudentNic(r.nicRaw, examYear);
      if (c.clean) allNics.add(c.clean);
      if (nicRank(c.status) > nicRank(bestNic.status)) bestNic = c;
    }

    // Cross-year real-NIC recovery if this student still doesn't have a valid student-age NIC!
    if (bestNic.status !== "valid") {
      let recovered: string | null = null;
      for (const r of sorted) {
        if (r.emailNorm && crossYearNicByEmail.has(r.emailNorm)) {
          recovered = crossYearNicByEmail.get(r.emailNorm)!;
          break;
        }
        for (const ph of [r.whatsappNorm, r.mobileNorm]) {
          if (!ph) continue;
          const candidates = crossYearNicByPhone.get(ph) ?? [];
          const hit = candidates.find((cand) => areStudentNamesCompatible(cand.name, r.fullName));
          if (hit) {
            recovered = hit.nic;
            break;
          }
        }
        if (recovered) break;
      }
      if (recovered) {
        if (bestNic.clean) allNics.add(bestNic.clean);
        bestNic = classifyStudentNic(recovered, examYear);
        allNics.add(recovered);
        recoveredNicsCount++;
      }
    }

    allNics.delete(bestNic.clean);

    // Best DOB (prefer cleaned student DOB; if NIC is valid student NIC, NIC DOB is authoritative).
    let cleanedDob: string | null = null;
    for (const r of sorted) {
      const parsedDob = parseStudentDob(r.dobRaw, examYear);
      if (parsedDob) {
        cleanedDob = parsedDob;
        break;
      }
    }
    const effectiveDob = bestNic.status === "valid" ? (bestNic.dobFromNic ?? cleanedDob) : (cleanedDob ?? bestNic.dobFromNic);
    const { shy, birthYear } = computeShyBucket(effectiveDob, examYear);

    // Pick best non-empty fields across merged rows.
    const pickFirst = (getter: (r: RawLmsStudentRow) => string) => {
      for (const r of sorted) {
        const v = getter(r);
        if (v) return v;
      }
      return "";
    };

    const primaryName = sorted.reduce((best, r) => (r.fullName.length > best.length ? r.fullName : best), sorted[0].fullName);
    const primaryEmail = pickFirst((r) => r.emailNorm);
    const altEmails = [...new Set(sorted.map((r) => r.emailNorm).filter((e) => e && e !== primaryEmail))];

    const mobile = pickFirst((r) => r.mobileRaw);
    const mobileNorm = sorted.find((r) => r.mobileNorm)?.mobileNorm ?? null;
    const whatsapp = pickFirst((r) => r.whatsappRaw);
    const whatsappNorm = sorted.find((r) => r.whatsappNorm)?.whatsappNorm ?? null;
    const gender = pickFirst((r) => r.gender) || (bestNic.status === "valid" && bestNic.gender ? (bestNic.gender === "female" ? "Female" : "Male") : "");

    // Sum engagement across merged accounts so duplicates don't split a student's real activity.
    const enrollments = sorted.reduce((sum, r) => sum + r.enrollments, 0);
    const liveSessions = sorted.reduce((sum, r) => sum + r.liveSessions, 0);
    const recordingsWatched = sorted.reduce((sum, r) => sum + r.recordingsWatched, 0);
    const studyHours = sorted.reduce((sum, r) => sum + r.studyHours, 0);
    const papersWritten = sorted.reduce((sum, r) => sum + r.papersWritten, 0);

    // Build deterministic unique student_key.
    let baseKey = "";
    if (bestNic.status === "valid") baseKey = `nic:${bestNic.clean}`;
    else if (whatsappNorm) baseKey = `wa:${whatsappNorm}:${nameTokens(primaryName)[0] ?? "s"}`;
    else if (mobileNorm) baseKey = `mob:${mobileNorm}:${nameTokens(primaryName)[0] ?? "s"}`;
    else if (primaryEmail) baseKey = `email:${primaryEmail}`;
    else baseKey = `name:${primaryName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

    let studentKey = baseKey.slice(0, 210);
    let suffix = 2;
    while (usedKeys.has(studentKey)) {
      studentKey = `${baseKey.slice(0, 200)}#${suffix++}`;
    }
    usedKeys.add(studentKey);

    if (bestNic.status === "valid") validNicCount++;
    else if (bestNic.status === "parent_nic") parentNicCount++;
    else missingOrInvalidNicCount++;

    if (enrollments > 0) enrolledCount++;
    if (enrollments > 0 && liveSessions + recordingsWatched + studyHours > 0) qualityCount++;

    students.push({
      student_key: studentKey,
      full_name: primaryName.slice(0, 180),
      email: primaryEmail.slice(0, 200),
      alternate_emails: altEmails.slice(0, 10),
      nic: bestNic.clean.slice(0, 40),
      nic_status: bestNic.status,
      alternate_nics: [...allNics].slice(0, 10),
      mobile: mobile.slice(0, 40),
      mobile_norm: mobileNorm,
      whatsapp: whatsapp.slice(0, 40),
      whatsapp_norm: whatsappNorm,
      date_of_birth: cleanedDob ?? (bestNic.status === "valid" ? bestNic.dobFromNic : null),
      gender: gender.slice(0, 30),
      district: pickFirst((r) => r.district).slice(0, 80),
      school: pickFirst((r) => r.school).slice(0, 200),
      institute: pickFirst((r) => r.institute).slice(0, 100),
      address: pickFirst((r) => r.address).slice(0, 500),
      lms_student_index: pickFirst((r) => r.lmsStudentIndex).slice(0, 40),
      joined_date: pickFirst((r) => r.joinedDate).slice(0, 40),
      shy_bucket: shy,
      birth_year: birthYear,
      enrollments,
      live_sessions: liveSessions,
      recordings_watched: recordingsWatched,
      study_hours: studyHours,
      papers_written: papersWritten,
      merged_count: sorted.length,
      source_exam_year: pickFirst((r) => r.examYearRaw).slice(0, 40),
    });
  }

  // Default stable sort: active quality students with valid NIC first, then by name.
  students.sort((a, b) => {
    const aQual = a.enrollments > 0 && a.live_sessions + a.recordings_watched + a.study_hours > 0 ? 1 : 0;
    const bQual = b.enrollments > 0 && b.live_sessions + b.recordings_watched + b.study_hours > 0 ? 1 : 0;
    if (bQual !== aQual) return bQual - aQual;
    if (b.enrollments !== a.enrollments) return b.enrollments - a.enrollments;
    return a.full_name.localeCompare(b.full_name);
  });

  return {
    examYear,
    selectedYearFilter: selectedYearRawValues,
    rawRowCount: targetRows.length,
    uniqueCount: students.length,
    duplicatesMerged,
    recoveredNicsCount,
    validNicCount,
    parentNicCount,
    missingOrInvalidNicCount,
    qualityCount,
    enrolledCount,
    mergedSampleNames,
    students,
  };
}
