// Reads a paper's Google Form sheet: who sent their online answer, and the Drive file they uploaded.
import { parseCsv } from "@/lib/students/csv";

export type AnswerRow = {
  /** The row number in the sheet, counting the heading as 1. */
  row: number;
  no: string | null;
  email: string | null;
  name: string;
  file: string | null;
  sent: string | null;
};

const SHEET = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/;

/** The CSV link of the same tab, or null for a link that is not a Google sheet. */
export function sheetExportUrl(url: string): string | null {
  const id = SHEET.exec(url.trim())?.[1];
  if (!id) return null;
  const gid = /[#&?]gid=(\d+)/.exec(url)?.[1];
  return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ""}`;
}

export function driveFileId(url: string): string | null {
  const m = /drive\.google\.com\/(?:open\?id=|file\/d\/|uc\?(?:[^#]*&)?id=)([A-Za-z0-9_-]{10,200})/.exec(url);
  return m?.[1] ?? null;
}

const COLUMNS = [
  { key: "email", label: "Email Address", test: /e-?mail/i, needed: false },
  { key: "no", label: "Index", test: /index/i, needed: true },
  { key: "file", label: "Upload", test: /upload/i, needed: true },
  { key: "sent", label: "Timestamp", test: /timestamp/i, needed: false },
  { key: "name", label: "Name", test: /name/i, needed: true },
] as const;

/**
 * Form timestamps are written in the sheet's own date order and Sri Lankan time.
 * shortcut: a sheet whose days are all 12 or less is read month first (Google's default), change if a sheet says otherwise.
 */
function readTimes(texts: string[]): (string | null)[] {
  const parts = texts.map((t) => /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2})$/.exec(t.trim()));
  const dayFirst = parts.some((p) => p && Number(p[1]) > 12);
  return parts.map((p) => {
    if (!p) return null;
    const [day, month] = dayFirst ? [p[1], p[2]] : [p[2], p[1]];
    const pad = (v: string) => v.padStart(2, "0");
    const iso = `${p[3]}-${pad(month)}-${pad(day)}T${pad(p[4])}:${p[5]}:${p[6]}+05:30`;
    const time = new Date(iso);
    return Number.isNaN(time.getTime()) ? null : time.toISOString();
  });
}

export function parseAnswerSheet(csv: string): { rows: AnswerRow[]; missing: string[] } {
  const [head = [], ...body] = parseCsv(csv);
  const at = Object.fromEntries(COLUMNS.map((c) => [c.key, head.findIndex((h) => c.test.test(h))])) as Record<
    (typeof COLUMNS)[number]["key"],
    number
  >;
  const missing = COLUMNS.filter((c) => c.needed && at[c.key] < 0).map((c) => c.label);
  if (missing.length > 0) return { rows: [], missing };

  const cell = (r: string[], key: keyof typeof at) => (at[key] < 0 ? "" : (r[at[key]] ?? "").trim());
  const filled = body.map((r, i) => ({ r, row: i + 2 })).filter(({ r }) => r.some((c) => c.trim()));
  const times = readTimes(filled.map(({ r }) => cell(r, "sent")));
  const rows = filled.map(({ r, row }, i) => ({
    row,
    no: cell(r, "no").replace(/[#\s]/g, "").toUpperCase() || null,
    email: cell(r, "email").toLowerCase() || null,
    name: cell(r, "name"),
    file: driveFileId(cell(r, "file")),
    sent: times[i],
  }));
  return { rows, missing };
}

/** The hall online answers go into. */
export const onlineHallId = (centres: { id: string; name: string; active: boolean }[]) =>
  centres.find((c) => c.active && c.name.trim().toLowerCase() === "online")?.id ?? null;
