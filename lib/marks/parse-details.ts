// Reads the student details file from the LMS (.xlsx or .csv) in the browser.

import { parseXlsx, type XlsxSheet } from "@/lib/fees/xlsx";
import { parseCsv } from "@/lib/students/csv";

export type DetailRow = {
  /** Tells the rows apart. Not always the row Excel shows, because blank rows are skipped. */
  rowNo: number;
  name: string;
  email: string;
  studentNo: string;
  year: number;
  district: string;
  /** null when the cell is empty, so the saved count is kept. */
  papers: number | null;
};

export type DetailsFile = {
  rows: DetailRow[];
  years: { year: number; count: number; noId: number }[];
  problems: string[];
  /** Rows joined into an earlier row of the same student. */
  repeats: number;
  /** false when the file has no column for the student ID. */
  hasIds: boolean;
};

const COLUMNS = {
  email: ["email", "e mail", "email address", "e mail address", "student email"],
  name: ["student name", "name", "full name"],
  year: ["exam year", "year", "a l year"],
  no: [
    "student index",
    "student id",
    "index",
    "id",
    "index number",
    "index no",
    "student no",
    "student number",
    "id no",
    "id number",
  ],
  district: ["district"],
  papers: ["papers written", "papers"],
} as const;
type Column = keyof typeof COLUMNS;

const heading = (cell: string) =>
  cell
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();
const columnsOf = (row: string[]) => {
  const names = row.map((c) => heading(c ?? ""));
  return Object.fromEntries(
    Object.entries(COLUMNS).map(([key, options]) => [
      key,
      names.findIndex((n) => (options as readonly string[]).includes(n)),
    ]),
  ) as Record<Column, number>;
};

/** The longest each cell can be. The database has the same limits. */
const LIMITS = { name: 180, email: 200, no: 30, district: 80 } as const;
const LIMIT_NAMES = { name: "a name", email: "an email", no: "an ID", district: "a district" } as const;

/**
 * The LMS lists a student once for every class they joined. Rows with the same email become one student
 * when nothing on them disagrees. An empty cell disagrees with nothing.
 */
function joinRepeats(rows: DetailRow[]): DetailRow[] {
  const agree = (a: string, b: string) => !a || !b || a.toLowerCase() === b.toLowerCase();
  const groups = new Map<string, DetailRow[]>();
  for (const r of rows) groups.set(r.email, [...(groups.get(r.email) ?? []), r]);
  return [...groups.values()].flatMap((group) => {
    const one = { ...group[0] };
    for (const r of group.slice(1)) {
      const same =
        r.year === one.year &&
        agree(r.name, one.name) &&
        agree(r.studentNo, one.studentNo) &&
        agree(r.district, one.district);
      if (!same) return group;
      one.studentNo ||= r.studentNo;
      one.district ||= r.district;
      if (r.papers !== null) one.papers = Math.max(one.papers ?? 0, r.papers);
    }
    return [one];
  });
}

/** Rows that share a value, as "Nadee and Kasun have the same email". All of them are held back. */
function holdBackRepeats(
  rows: DetailRow[],
  value: (r: DetailRow) => string,
  what: string,
  problems: string[],
): DetailRow[] {
  const groups = new Map<string, DetailRow[]>();
  for (const r of rows) if (value(r)) groups.set(value(r), [...(groups.get(value(r)) ?? []), r]);
  const repeated = new Set<DetailRow>();
  for (const [shared, group] of groups) {
    if (group.length < 2) continue;
    group.forEach((r) => repeated.add(r));
    const names = [...new Set(group.map((r) => r.name))];
    problems.push(
      names.length === 1
        ? `${names[0]} has different details on different rows, ${shared}`
        : `${names.slice(0, -1).join(", ")} and ${names.at(-1)} have the same ${what}, ${shared}`,
    );
  }
  return rows.filter((r) => !repeated.has(r));
}

export function parseDetailsSheets(sheets: XlsxSheet[]): DetailsFile {
  // The list may not be the first sheet, and may have a title above the headings.
  let found: { rows: string[][]; at: number; col: Record<Column, number> } | null = null;
  let score = 0;
  for (const sheet of sheets) {
    for (let at = 0; at < Math.min(sheet.rows.length, 10); at++) {
      const col = columnsOf(sheet.rows[at]);
      const n = [col.email, col.name, col.year].filter((i) => i >= 0).length;
      if (n > score) [found, score] = [{ rows: sheet.rows, at, col }, n];
    }
  }
  const col = found?.col;
  if (!found || !col || col.email < 0) throw new Error("This file has no Email column");
  if (col.name < 0) throw new Error("This file has no Student name column");
  if (col.year < 0) throw new Error("This file has no Exam year column");

  const problems: string[] = [];
  let rows: DetailRow[] = [];
  found.rows.slice(found.at + 1).forEach((cells, i) => {
    const cell = (key: Column) => (col[key] >= 0 ? (cells[col[key]] ?? "").trim() : "");
    const rowNo = found.at + 2 + i;
    const name = cell("name").replace(/\s+/g, " ");
    const email = cell("email").toLowerCase();
    const year = Number(/20\d\d/.exec(cell("year"))?.[0] ?? 0);
    const papers = Number(cell("papers"));
    const studentNo = cell("no").replace(/\.0+$/, "").toUpperCase();
    const district = cell("district");
    const missing = !email ? "email" : !name ? "name" : !year ? "exam year" : null;
    const values = { name, email, no: studentNo, district };
    const long = (Object.keys(LIMITS) as (keyof typeof LIMITS)[]).find((key) => values[key].length > LIMITS[key]);
    if (missing || long) {
      const who = (long !== "name" && name) || email.slice(0, LIMITS.email) || `Row ${rowNo}`;
      problems.push(`${who} has ${missing ? `no ${missing}` : `${LIMIT_NAMES[long!]} that is too long`}`);
      return;
    }
    rows.push({
      rowNo,
      name,
      email,
      studentNo,
      year,
      district,
      // Anything that cannot be a count, such as a phone number, is read as an empty cell.
      papers: cell("papers") && papers >= 0 && papers <= 10000 ? Math.round(papers) : null,
    });
  });
  const listed = rows.length;
  rows = joinRepeats(rows);
  const repeats = listed - rows.length;
  rows = holdBackRepeats(rows, (r) => r.email, "email", problems);
  rows = holdBackRepeats(rows, (r) => r.studentNo, "student ID", problems);

  const years = [...new Set(rows.map((r) => r.year))]
    .sort((a, b) => b - a)
    .map((year) => {
      const own = rows.filter((r) => r.year === year);
      return { year, count: own.length, noId: own.filter((r) => !r.studentNo).length };
    });
  return { rows, years, problems, repeats, hasIds: col.no >= 0 };
}

export async function parseDetailsFile(fileName: string, buffer: ArrayBuffer): Promise<DetailsFile> {
  if (/\.xlsx$/i.test(fileName)) return parseDetailsSheets(await parseXlsx(buffer));
  if (/\.csv$/i.test(fileName))
    return parseDetailsSheets([{ name: fileName, rows: parseCsv(new TextDecoder().decode(buffer)) }]);
  throw new Error("Choose an Excel (.xlsx) or CSV file");
}
