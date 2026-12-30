// Speed Post monthly lists: the LMS export's six postal columns, read without losing a field.
// Kept apart from lib/fees/parse-sheet.ts (the paid list), which merges city into the address
// and drops Mobile 2 and Description. Nothing here dedupes: every source row stays a row.

import { areNamesCompatible } from "@/lib/fees/parse-sheet";
import { expandExcelNumericString } from "@/lib/fees/phone";
import { parseXlsx } from "@/lib/fees/xlsx";
import { parseCsv, toCsv } from "@/lib/students/csv";

export const ROSTER_HEADERS = ["name", "Address", "Nearest city", "Mobile 1", "Mobile 2", "Description"] as const;
export const ROSTER_MAX_BYTES = 10 * 1024 * 1024;
export const ROSTER_MAX_ROWS = 5000;

export type RosterIssue =
  | "no-address"
  | "vague-city"
  | "short-phone"
  | "bad-phone"
  | "no-reference"
  | "unknown-code"
  | "month-differs"
  | "ambiguous-month"
  | "household"
  | "unprintable";

export type PostalRow = {
  /** 1-based line in the source sheet, header included. */
  sourceRow: number;
  /** LMS or Student Details ID when the file has one. */
  stableKey: string | null;
  /** The six columns as the file gave them. */
  name: string;
  address: string;
  city: string;
  mobile1: string;
  mobile2: string;
  description: string;
  /** Print-only name, the original until someone shortens it. */
  displayName: string;
  /** Suggested 07XXXXXXXX numbers, null when not recognised. */
  phone1: string | null;
  phone2: string | null;
  /** Suggestions read from Description; a person confirms them. */
  cardCode: string | null;
  contentMonth: string | null;
  sets: number;
  newStudent: boolean;
  issues: RosterIssue[];
};

export type RosterOptions = { cardCodes?: string[]; postingMonth?: string };

type Field = "name" | "address" | "city" | "mobile1" | "mobile2" | "description" | "stableKey";

export type ImportPreview = {
  fileName: string;
  rows: PostalRow[];
  headers: string[];
  mapping: Partial<Record<Field, number>>;
  issues: Partial<Record<RosterIssue, number>>;
  warnings: string[];
};

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** "27GRF.PDEC", "278MRDEC-N", "27GRDEC - 2" → card, content month, new student, sets. */
export function parseReference(text: string, opts: RosterOptions = {}) {
  const issues: RosterIssue[] = [];
  const ref = text.trim().toUpperCase().replace(/\s+/g, " ");
  const out = { cardCode: null as string | null, contentMonth: null as string | null, newStudent: false, sets: 1, issues };
  if (!ref) {
    issues.push("no-reference");
    return out;
  }

  const tail = ref.match(/\s*-\s*(N|\d{1,2})$/);
  const body = tail ? ref.slice(0, tail.index).trim() : ref;
  if (tail?.[1] === "N") out.newStudent = true;
  else if (tail) out.sets = Number(tail[1]);

  const codes = [...(opts.cardCodes ?? [])].map((c) => c.toUpperCase()).sort((a, b) => b.length - a.length);
  const known = codes.find((c) => body.startsWith(c) && MONTHS.includes(body.slice(c.length)));
  const generic = body.match(new RegExp(`^(.+?)(${MONTHS.join("|")})$`));
  out.cardCode = known ?? (codes.length ? null : (generic?.[1] ?? null));
  const monthName = known ? body.slice(known.length) : generic?.[2];
  if (!out.cardCode) issues.push("unknown-code");
  if (out.sets < 1 || out.sets > 10) {
    issues.push("unknown-code");
    out.sets = 1;
  }

  if (monthName && opts.postingMonth) {
    const [py, pm] = opts.postingMonth.split("-").map(Number);
    const m = MONTHS.indexOf(monthName) + 1;
    // The year that puts the month nearest the posting month; a tie (six months away) needs a person.
    const options = [py - 1, py, py + 1].map((y) => ({ y, d: Math.abs(y * 12 + m - (py * 12 + pm)) })).sort((a, b) => a.d - b.d);
    if (options[0].d === options[1].d) issues.push("ambiguous-month");
    else {
      out.contentMonth = `${options[0].y}-${String(m).padStart(2, "0")}`;
      if (out.contentMonth !== opts.postingMonth) issues.push("month-differs");
    }
  }
  return out;
}

/** "94 77 123 4567", "+94771234567", "771234567" → "0771234567". Short numbers are kept for review. */
export function localPhone(raw: string): { phone: string | null; issue: RosterIssue | null } {
  const digits = expandExcelNumericString(raw).replace(/\D/g, "");
  if (!digits) return { phone: null, issue: null };
  const local = digits.startsWith("94") && digits.length === 11 ? `0${digits.slice(2)}` : digits.length === 9 ? `0${digits}` : digits;
  if (/^0\d{9}$/.test(local)) return { phone: local, issue: null };
  return { phone: null, issue: local.length < 10 ? "short-phone" : "bad-phone" };
}

/** The TEL line: a repeated second number is shown once. */
export function labelPhones(row: Pick<PostalRow, "phone1" | "phone2">) {
  return [...new Set([row.phone1, row.phone2].filter(Boolean))].join(" / ");
}

const VAGUE_CITY = /^(town|city|village|home|-+|\.+|n\/?a|none|nil|no)$/i;
// Control characters (a line break in an address is fine) and the replacement character from a bad encoding.
const UNPRINTABLE = /[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F\uFFFD]/;

const ALIASES: [Field, string[]][] = [
  ["name", ["name", "student name", "full name"]],
  ["address", ["address", "postal address", "home address", "delivery address"]],
  ["city", ["nearest city", "city", "town"]],
  ["mobile1", ["mobile 1", "mobile1", "mobile", "mobile number", "phone", "phone 1", "phone number", "contact", "whatsapp", "whatsapp number"]],
  ["mobile2", ["mobile 2", "mobile2", "phone 2", "second mobile", "other mobile", "whatsapp", "whatsapp number"]],
  ["description", ["description", "reference", "ref", "ref no"]],
  ["stableKey", ["student id", "student index", "lms id", "index no"]],
];

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function mapHeaders(row: string[]) {
  const headers = row.map(norm);
  const used = new Set<number>();
  const mapping: Partial<Record<Field, number>> = {};
  for (const [field, aliases] of ALIASES) {
    for (const alias of aliases) {
      const i = headers.findIndex((h, idx) => h === alias && !used.has(idx));
      if (i >= 0) {
        mapping[field] = i;
        used.add(i);
        break;
      }
    }
  }
  return mapping;
}

/** Undo the export's formula guard: a leading ' before = + - @ is ours. */
const unguard = (v: string) => (/^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v);

/** The courier's own sheet has two rows of headings, the sender first. Only the receiver's columns are ours. */
function fromCourier(table: string[][]): string[][] {
  const at = table.slice(0, 20).findIndex((r) => r.some((c) => norm(c).startsWith("receiver s address")));
  if (at < 0 || !table[at + 1]) return table;
  const first = table[at].findIndex((c) => norm(c).startsWith("receiver s address"));
  const heads = table[at + 1].map(norm);
  const col = (test: (h: string) => boolean) => heads.findIndex((h, i) => i >= first && test(h));
  const lines = [1, 2, 3].map((n) => col((h) => h.startsWith(`address line ${n}`))).filter((i) => i >= 0);
  const one = [col((h) => h === "name"), col((h) => h.endsWith("city")), col((h) => h === "contact number 1"), col((h) => h === "contact number 2"), col((h) => h === "description")];
  return table.map((r, i) => {
    if (i <= at) return [];
    if (i === at + 1) return [...ROSTER_HEADERS];
    const [name, city, mobile1, mobile2, description] = one.map((c) => (c < 0 ? "" : (r[c] ?? "")));
    return [name, lines.map((c) => (r[c] ?? "").trim()).filter(Boolean).join(", "), city, mobile1, mobile2, description];
  });
}

/** Rows of a CSV or one worksheet → reviewed-ready postal rows. Throws on files a person must fix first. */
export function parseRosterTable(given: string[][], opts: RosterOptions = {}, fileName = ""): ImportPreview {
  const table = fromCourier(given);
  const headerAt = table.slice(0, 20).findIndex((r) => {
    const m = mapHeaders(r);
    return m.name !== undefined && (m.address !== undefined || m.mobile1 !== undefined);
  });
  if (headerAt < 0) throw new Error("Could not find the header row. The list needs a name column and an Address or Mobile column.");
  const headers = table[headerAt];
  const mapping = mapHeaders(headers);
  if (mapping.address === undefined) throw new Error("The list has no Address column.");

  const warnings: string[] = [];
  const names = headers.map(norm).filter(Boolean);
  const twice = [...new Set(names.filter((h, i) => names.indexOf(h) !== i))];
  if (twice.length) warnings.push(`Repeated column headers: ${twice.join(", ")}. The first of each is used.`);

  const headerKey = headers.map(norm).join("|");
  const body = table.slice(headerAt + 1);
  let repeatedRows = 0;
  const cell = (r: string[], f: Field) => (mapping[f] === undefined ? "" : unguard((r[mapping[f]!] ?? "").trim()));

  const rows: PostalRow[] = [];
  body.forEach((r, i) => {
    if (r.map(norm).join("|") === headerKey) return void repeatedRows++;
    const name = cell(r, "name");
    if (!name) return;
    const [address, city, mobile1, mobile2, description] = (["address", "city", "mobile1", "mobile2", "description"] as const).map((f) => cell(r, f));
    const ref = parseReference(description, opts);
    const p1 = localPhone(mobile1);
    const p2 = localPhone(mobile2);
    const issues = new Set<RosterIssue>(ref.issues);
    if (!address) issues.add("no-address");
    if (!city || VAGUE_CITY.test(city)) issues.add("vague-city");
    for (const p of [p1, p2]) if (p.issue) issues.add(p.issue);
    if (name.includes("/")) issues.add("household");
    if ([name, address, city].some((v) => UNPRINTABLE.test(v))) issues.add("unprintable");
    rows.push({
      sourceRow: headerAt + i + 2,
      stableKey: cell(r, "stableKey") || null,
      name,
      address,
      city,
      mobile1,
      mobile2,
      description,
      displayName: name,
      phone1: p1.phone,
      phone2: p2.phone,
      cardCode: ref.cardCode,
      contentMonth: ref.contentMonth,
      sets: ref.sets,
      newStudent: ref.newStudent,
      issues: [...issues],
    });
  });

  if (repeatedRows) warnings.push(`Skipped ${repeatedRows} repeated header row${repeatedRows === 1 ? "" : "s"} inside the list.`);
  if (rows.length === 0) throw new Error("The list has no rows with a name.");
  if (rows.length > ROSTER_MAX_ROWS) {
    throw new Error(`The list has ${rows.length.toLocaleString("en")} rows. The limit is 5,000, so split it into smaller files.`);
  }
  const issues: Partial<Record<RosterIssue, number>> = {};
  for (const r of rows) for (const k of r.issues) issues[k] = (issues[k] ?? 0) + 1;
  return { fileName, rows, headers, mapping, issues, warnings };
}

/** Parse file bytes (CSV or the first worksheet with a header row). Runs in the worker too. */
export async function parseRosterBuffer(fileName: string, buffer: ArrayBuffer, opts: RosterOptions = {}) {
  if (/\.csv$/i.test(fileName)) return parseRosterTable(parseCsv(new TextDecoder("utf-8").decode(buffer)), opts, fileName);
  const sheets = await parseXlsx(buffer);
  let firstError: unknown = null;
  for (const s of sheets) {
    try {
      return parseRosterTable(s.rows, opts, fileName);
    } catch (err) {
      firstError ??= err;
    }
  }
  throw firstError ?? new Error("The workbook has no sheets.");
}

/** Spreadsheet apps run cells starting with = + - @; a leading ' keeps them as text. */
export const guard = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

type RosterColumns = Pick<PostalRow, "name" | "address" | "city" | "mobile1" | "mobile2" | "description">;

/** The reviewed list as CSV with the same six headings, ready to open in Excel. */
export function writeRoster(rows: RosterColumns[]): string {
  return toCsv([
    [...ROSTER_HEADERS],
    ...rows.map((r) => [r.name, r.address, r.city, r.mobile1, r.mobile2, r.description].map(guard)),
  ]);
}

export type OverlapCandidate = { a: { card: string; row: PostalRow }; b: { card: string; row: PostalRow } };

/** Rows on two different cards that may be the same learner. A shared phone alone never decides it. */
export function findOverlaps(lists: { card: string; rows: PostalRow[] }[]): OverlapCandidate[] {
  const out: OverlapCandidate[] = [];
  const seen = new Map<string, { card: string; row: PostalRow }[]>();
  for (const { card, rows } of lists) {
    for (const row of rows) {
      const keys = [row.stableKey && `id:${row.stableKey}`, row.phone1 && `tel:${row.phone1}`].filter(Boolean) as string[];
      const matched = new Set<PostalRow>();
      for (const key of keys) {
        for (const other of seen.get(key) ?? []) {
          if (other.card === card || matched.has(other.row)) continue;
          const sameId = key.startsWith("id:");
          if (sameId || areNamesCompatible(row.name, other.row.name)) {
            matched.add(other.row);
            out.push({ a: other, b: { card, row } });
          }
        }
      }
      for (const key of keys) seen.set(key, [...(seen.get(key) ?? []), { card, row }]);
    }
  }
  return out;
}
