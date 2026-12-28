// How the sheet and the board read, filter and order issues, and the messages to the student. No database here.

import { formatDay } from "@/lib/core/format";
import { formatPhoneDisplay } from "@/lib/fees/phone";
import { nameKey } from "@/lib/marks/names";
import { KIND, STATUS, type Entry, type Issue, type IssueKind, type IssueStatus, type LastStep, type Teammate } from "@/lib/issues/types";

/** A student waiting longer than this many days is waiting too long. */
export const LATE_DAYS = 3;

const dayNo = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
export const daysWaiting = (i: Pick<Issue, "waiting_since">, today: string) => Math.max(0, dayNo(today) - dayNo(i.waiting_since));
export const isLate = (i: Pick<Issue, "waiting_since" | "status">, today: string) => i.status !== "resolved" && daysWaiting(i, today) > LATE_DAYS;

/** "today", "5 days", "3 weeks", "2 months". */
export function waited(days: number): string {
  if (days < 1) return "today";
  if (days < 14) return days === 1 ? "1 day" : `${days} days`;
  if (days < 61) return `${Math.floor(days / 7)} weeks`;
  return `${Math.floor(days / 30.4)} months`;
}

/** What is wrong, in the words that were written. */
export const issueText = (i: Pick<Issue, "details" | "tutes">) => i.details || i.tutes.join(", ");

/** Who has the issue. Someone who left the team no longer has it. */
export const holderOf = (i: Pick<Issue, "holder">, team: Teammate[]) => team.find((t) => t.id === i.holder) ?? null;

const plain = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const digits = (s: string) => s.replace(/\D/g, "");

/** "28 Dec", and the year when it is another one. */
export const shortDay = (iso: string, today: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC", ...(iso.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }) }).format(new Date(`${iso}T00:00:00Z`));

/** 077 099 0001, the way the team writes numbers. Another country keeps its code. */
export const showPhone = (phone: string | null): string =>
  phone?.match(/^94\d{9}$/) ? `0${phone.slice(2, 4)} ${phone.slice(4, 7)} ${phone.slice(7)}` : formatPhoneDisplay(phone);

/**
 * Whose student ID a report has, when that is somebody else. Initials do not count, every other word the student
 * wrote must be in the name we have: a warning too many costs a look, one too few puts an issue on the wrong student.
 */
export function idIsOf(i: Pick<Issue, "id" | "student_no" | "student_name">, names: Record<string, string>): string | null {
  const ours = names[i.id];
  if (!i.student_no || !ours) return null;
  const words = nameKey(i.student_name).split(" ").filter((w) => w.length > 2);
  const known = nameKey(ours).split(" ");
  return words.length && words.every((w) => known.includes(w)) ? null : ours;
}

/** The same student: the same ID or the same number. Without either, the same name in the same exam year. */
export function sameStudent(a: Who, b: Who): boolean {
  if (a.student_no && a.student_no === b.student_no) return true;
  if (a.phone && b.phone) return a.phone === b.phone;
  return a.exam_year === b.exam_year && plain(a.student_name) === plain(b.student_name);
}
type Who = Pick<Issue, "student_no" | "phone" | "exam_year" | "student_name">;

/** How many issues each student has, by issue id. */
export function issuesPerStudent(issues: Issue[]): Map<string, number> {
  const groups = new Map<string, Issue[]>();
  const keys = (i: Issue) => [i.student_no && `id ${i.student_no}`, i.phone && `phone ${i.phone}`, `name ${i.exam_year} ${plain(i.student_name)}`].filter(Boolean) as string[];
  for (const i of issues) for (const k of keys(i)) groups.set(k, [...(groups.get(k) ?? []), i]);
  return new Map(issues.map((i) => [i.id, new Set(keys(i).flatMap((k) => groups.get(k) ?? []).filter((o) => sameStudent(i, o))).size]));
}

export type Filter = {
  q: string;
  year: number | null;
  status: IssueStatus | "open" | null;
  kind: IssueKind | null;
  /** A teammate's id, or "" for issues nobody has. */
  holder: string | null;
  late: boolean;
  noId: boolean;
};
export const NO_FILTER: Filter = { q: "", year: null, status: null, kind: null, holder: null, late: false, noId: false };

export function matches(i: Issue, f: Filter, team: Teammate[], today: string): boolean {
  if (f.year !== null && i.exam_year !== f.year) return false;
  if (f.status && (f.status === "open" ? i.status === "resolved" : i.status !== f.status)) return false;
  if (f.kind && i.kind !== f.kind) return false;
  if (f.holder !== null && (holderOf(i, team)?.id ?? "") !== f.holder) return false;
  if (f.late && !isLate(i, today)) return false;
  if (f.noId && i.student_no) return false;
  const q = plain(f.q);
  if (!q) return true;
  const n = digits(q);
  // 0771234567, 94771234567 and 077 123 4567 are one number.
  if (n.length >= 4 && /^[\d\s+()-]+$/.test(q)) return `${i.phone ?? ""} ${i.student_no ?? ""} ${i.ticket}`.includes(n.replace(/^0(?=\d{9}$)/, ""));
  return plain(`${i.ticket} ${i.sheet_ref ?? ""} ${i.student_name} ${issueText(i)} ${KIND[i.kind].label} ${i.waybill ?? ""} ${i.last_note ?? ""}`).includes(q);
}

export type SortBy = "ticket" | "student" | "kind" | "status" | "holder" | "reported";
export type Sort = { by: SortBy; down: boolean };

/** Newest first when nothing is chosen, so a new issue is right under the empty row. */
export function sorted(issues: Issue[], sort: Sort, team: Teammate[]): Issue[] {
  const order: IssueStatus[] = ["pending", "in_progress", "blocked", "resolved"];
  const key = (i: Issue): string | number =>
    ({
      ticket: i.no,
      student: plain(i.student_name),
      kind: KIND[i.kind].label,
      status: order.indexOf(i.status),
      holder: holderOf(i, team)?.name ?? "\uffff",
      reported: i.reported_on,
    })[sort.by];
  const dir = sort.down ? -1 : 1;
  return [...issues].sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    return (x < y ? -1 : x > y ? 1 : 0) * dir || b.no - a.no;
  });
}

/** The words people wrote more than once for this category, then the usual ones, then the tutes. */
export function usualWords(issues: Issue[], kind: IssueKind, tutes: string[]): string[] {
  const seen = new Map<string, { text: string; n: number }>();
  for (const i of issues) {
    const text = issueText(i);
    if (i.kind !== kind || !text || text.length > 60) continue;
    const w = seen.get(plain(text)) ?? { text, n: 0 };
    seen.set(plain(text), { ...w, n: w.n + 1 });
  }
  const often = [...seen.values()].filter((w) => w.n > 1).sort((a, b) => b.n - a.n).map((w) => w.text);
  return [...new Set([...often, ...KIND[kind].words, ...(kind === "tute" ? tutes : [])])];
}

const FIELD: Record<string, string> = { status: "the status", kind: "the category", waybill: "the waybill", student_no: "the student ID", phone: "the number" };
const shown = (field: string, value: string) =>
  field === "status" ? STATUS[value as IssueStatus] : field === "kind" ? KIND[value as IssueKind].label : field === "phone" ? showPhone(value) : value;
const firstName = (name: string | null | undefined) => name?.split(" ")[0] ?? "someone";

/** What somebody did, after their name: "moved it to Blocked", "gave it to Nimali". */
export function didWhat(e: Pick<LastStep, "kind" | "to" | "field" | "old" | "new"> & { by?: string } & Partial<Pick<Entry, "until" | "tutes">>): string {
  switch (e.kind) {
    case "recorded":
      return e.to && e.to !== e.by ? `added it for ${firstName(e.to)}` : "added it";
    case "took":
      return "took it";
    case "passed":
      return `gave it to ${firstName(e.to)}`;
    case "put_back":
      return "left it for anyone";
    case "note":
      return "wrote a note";
    case "later":
      return `put it off to ${formatDay(e.until)}`;
    case "sent":
      return `sent ${e.tutes?.join(", ") || "part of it"}`;
    case "solved":
      return "resolved it";
    case "reopened":
      return e.new ? `opened it again as ${shown("status", e.new)}` : "opened it again";
    case "changed":
      return "corrected the details";
    case "removed":
      return "removed it";
    case "sheet":
      return "";
    case "set":
      if (!e.field) return "changed it";
      if (e.field === "status" && e.new) return `moved it to ${shown("status", e.new)}`;
      if (!e.new) return `cleared ${FIELD[e.field]}${e.old ? `, it was ${shown(e.field, e.old)}` : ""}`;
      return e.old ? `changed ${FIELD[e.field]} from ${shown(e.field, e.old)} to ${shown(e.field, e.new)}` : `added ${FIELD[e.field]} ${shown(e.field, e.new)}`;
  }
}

/** A name to use when writing to someone: the first word that is not only initials. */
export const callName = (name: string) => name.split(/[\s.]+/).find((w) => w.length > 2) ?? name;

const sentence = (s: string) => `${s.replace(/[.\s]+$/, "")}.`;

/** Tells the student we have it, with their ticket number. */
export const ticketMessage = (i: Pick<Issue, "student_name" | "ticket" | "details" | "tutes">) =>
  [
    `Hello ${callName(i.student_name)}, this is the PA ICT team.`,
    `We have your message: ${sentence(issueText(i))}`,
    `Your ticket number is ${i.ticket}. Please write this number when you ask us about it.`,
    "Thank you.",
  ].join("\n");

/** What WhatsApp Business answers by itself: where to report a problem, in both languages. */
export const formGreeting = (url: string) =>
  [
    "ආයුබෝවන්, මේ PA ICT කණ්ඩායමයි. ටියුට්, පාර්සල්, ගෙවීම්, LMS හෝ ප්‍රශ්න පත්‍ර ගැන ගැටලුවක්ද? මෙතැනින් දන්වා ඔබේ ටිකට් අංකය ලබාගන්න:",
    url,
    "",
    "Hello, this is the PA ICT team. Have a problem with a tute, parcel, payment, LMS or paper? Report it with the link above and get your ticket number.",
  ].join("\n");

/** Tells the student it is done, with their own page when the students have an address. */
export const doneMessage = (i: Pick<Issue, "student_name" | "ticket" | "details" | "tutes" | "waybill" | "link">, url: string | null) =>
  [
    `Hello ${callName(i.student_name)}, this is the PA ICT team.`,
    `Your ticket ${i.ticket} is done: ${sentence(issueText(i))}`,
    i.waybill ? `Speed Post tracking number: ${i.waybill}` : null,
    url && i.link ? `See it here and tell us how we did: ${url}/${i.link}` : null,
    "If anything is still wrong, reply here with this number. Thank you.",
  ]
    .filter(Boolean)
    .join("\n");
