// Reads the "Students Issues" workbook: one tab per exam year, one row per issue. Runs in the browser.

import { normalizeWaPhone } from "@/lib/fees/phone";
import type { XlsxSheet } from "@/lib/fees/xlsx";
import { tutesFrom } from "@/lib/issues/tutes";
import type { IssueKind, IssueStatus } from "@/lib/issues/types";

export type SheetRow = {
  ref: string;
  year: number | null;
  name: string;
  phone: string | null;
  kind: IssueKind;
  details: string;
  tutes: string[];
  reported_on: string;
  solved: boolean;
  status: IssueStatus;
  person: string;
  waybill: string;
  /** The row exactly as it was written, by column name. */
  sheet: Record<string, string>;
};
export type SheetRead = {
  rows: SheetRow[];
  /** Rows with only an issue ID, waiting for an issue that never came. */
  empty: number;
  /** Rows brought in with something we could not read. */
  look: { ref: string; tab: string; why: string }[];
  /** Names in "Assigned To", with how many issues each has. */
  people: { name: string; issues: number }[];
};

const KINDS: [RegExp, IssueKind][] = [
  [/lms/i, "lms"],
  [/pay/i, "payment"],
  [/paper/i, "paper"],
  [/return/i, "returned"],
  [/dispatch|post|courier/i, "post"],
  [/tute/i, "tute"],
];
const kindOf = (category: string): IssueKind => KINDS.find(([re]) => re.test(category))?.[1] ?? "other";

const statusOf = (text: string): IssueStatus =>
  /resolved|solved|done|closed/i.test(text) ? "resolved" : /progress/i.test(text) ? "in_progress" : /block/i.test(text) ? "blocked" : "pending";

/** "46293" (how Excel keeps a date), "27.12.2026", "27/12/2026" or "2026-12-27" as "2026-12-27". */
export function sheetDate(raw: string): string | null {
  const text = raw.trim();
  if (/^\d{5}(\.\d+)?$/.test(text)) return new Date((Math.floor(Number(text)) - 25569) * 86_400_000).toISOString().slice(0, 10);
  const dmy = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  const iso = dmy ? `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}` : text.slice(0, 10);
  const date = new Date(`${iso}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

export function readIssueSheet(tabs: XlsxSheet[], knownTutes: string[], today: string): SheetRead {
  const out: SheetRead = { rows: [], empty: 0, look: [], people: [] };
  const refs = new Map<string, number>();
  const people = new Map<string, number>();

  for (const tab of tabs) {
    const head = tab.rows.findIndex((r) => r.some((c) => /student name/i.test(c)) && r.some((c) => /category/i.test(c)));
    if (head < 0) continue;
    const names = tab.rows[head].map((c) => c.trim());
    const col = (re: RegExp) => names.findIndex((n) => re.test(n));
    const at = {
      name: col(/student name/i),
      phone: col(/whatsapp|phone/i),
      kind: col(/category/i),
      details: col(/description/i),
      date: col(/date/i),
      status: col(/status/i),
      person: col(/assigned/i),
      waybill: col(/waybill/i),
    };
    let lastDate: string | null = null;

    for (const cells of tab.rows.slice(head + 1)) {
      const cell = (i: number) => (i < 0 ? "" : (cells[i] ?? "").trim());
      const name = cell(at.name).replace(/\s+/g, " ");
      const details = cell(at.details);
      const category = cell(at.kind);
      const id = cell(0);
      if (!name && !details && !category && !cell(at.phone)) {
        if (id) out.empty++;
        continue;
      }
      // The same ID twice stays two issues.
      const base = id || `${tab.name} ${name} ${cell(at.date)}`.slice(0, 50);
      const seen = refs.get(base) ?? 0;
      refs.set(base, seen + 1);
      const ref = seen ? `${base} (${seen + 1})` : base;
      const look = (why: string) => out.look.push({ ref, tab: tab.name, why });

      const phone = normalizeWaPhone(cell(at.phone));
      if (!phone) look(cell(at.phone) ? "The WhatsApp number could not be read" : "No WhatsApp number");
      const date = sheetDate(cell(at.date));
      if (!date) look("The date could not be read, so it has the date of the row above");
      lastDate = date ?? lastDate;
      if (!name) look("No student name");

      const kind = kindOf(category);
      const person = cell(at.person);
      const status = statusOf(cell(at.status));
      if (person) people.set(person, (people.get(person) ?? 0) + 1);
      out.rows.push({
        ref,
        year: Number(`${tab.name} ${id.replace(/^(\d\d)(?=\D)/, "20$1")}`.match(/20\d\d/)?.[0]) || null,
        name: name || "No name in the sheet",
        phone,
        kind,
        details,
        tutes: kind === "tute" ? tutesFrom(details, knownTutes) : [],
        reported_on: date ?? lastDate ?? today,
        solved: status === "resolved",
        status,
        person,
        waybill: cell(at.waybill),
        sheet: Object.fromEntries(
          names.map((n, i) => [i === 0 ? "Issue ID" : n, i === at.date ? (date ?? cell(i)) : cell(i)]).filter(([n, v]) => n && v),
        ),
      });
    }
  }
  out.people = [...people].map(([name, issues]) => ({ name, issues })).sort((a, b) => b.issues - a.issues);
  return out;
}

/** The teammate a name in the sheet most likely is: the same first name, when only one has it. */
export function guessPerson(name: string, team: { id: string; name: string }[]): string {
  const first = (s: string) => s.trim().toLowerCase().split(/\s+/)[0];
  const hits = team.filter((t) => first(t.name) === first(name));
  return hits.length === 1 ? hits[0].id : "";
}
