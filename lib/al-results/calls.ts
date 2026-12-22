// The calling list on the progress page: who is on it, in what order, and the counts.
// The database keeps a plain log of calls; everything shown is worked out from it here.

import { contactLinks, type AlContact, type AlContactLink } from "@/lib/al-results/contact";
import { byZ } from "@/lib/al-results/export";
import { isResultRecorded, type AlStudent } from "@/lib/al-results/types";
import { dateInColombo } from "@/lib/core/month";

export const CALL_OUTCOMES = ["answered", "no_answer", "busy", "call_back", "wrong_number", "do_not_call"] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];
export type CallKind = "call" | "whatsapp";

export const OUTCOME_LABEL: Record<CallOutcome, string> = {
  answered: "Answered",
  no_answer: "No answer",
  busy: "Busy or switched off",
  call_back: "Call back later",
  wrong_number: "Wrong number",
  do_not_call: "Do not call again",
};

export type CallRow = {
  /** Only for calls made in this browser. */
  id: string | null;
  studentId: string;
  kind: CallKind;
  outcome: CallOutcome | null;
  caller: string;
  startedAt: string;
  callBackAt: string | null;
};

/** What the server sends for the list: never numbers or notes. */
export type CallBoard = {
  /** The server's clock. */
  now: string;
  rows: CallRow[];
  holds: { studentId: string; by: string }[];
};

export type CallHistoryRow = CallRow & { note: string };

/** One opened student. */
export type CallCard = {
  /** Somebody else is on this student right now. */
  heldBy: string | null;
  contact: AlContact;
  publishOk: boolean | null;
  photoReceived: boolean;
  history: CallHistoryRow[];
};

/** A call as this browser knows it, kept until the server has it. */
export type CallDraft = {
  id: string;
  studentId: string;
  kind: CallKind;
  /** When Call was tapped, on this device's clock. */
  startedAt: number;
  outcome: CallOutcome | null;
  callBackAt: string | null;
  note: string;
  undone: boolean;
};

export const CALL_LISTS = [
  { key: "top50", label: "Top 50 by Z-score", top: 50 },
  { key: "top100", label: "Top 100 by Z-score", top: 100 },
  { key: "top200", label: "Top 200 by Z-score", top: 200 },
  { key: "ictA", label: "ICT A", has: (s: AlStudent) => s.ictGrade.trim().toUpperCase() === "A" },
  { key: "threeA", label: "3A", has: (s: AlStudent) => s.resultSummary.trim().toUpperCase() === "3A" },
  { key: "island1000", label: "Island rank 1 to 1,000", has: (s: AlStudent) => s.islandRank !== null && s.islandRank <= 1000 },
  { key: "district100", label: "District rank 1 to 100", has: (s: AlStudent) => s.districtRank !== null && s.districtRank <= 100 },
] as const satisfies readonly { key: string; label: string; top?: number; has?: (s: AlStudent) => boolean }[];
export type CallListKey = (typeof CALL_LISTS)[number]["key"];
export type CallFilters = { stream: string; district: string; search: string };

/** The students of one list, highest Z-score first. A search looks at everyone with a result instead. */
export function callList(students: AlStudent[], key: CallListKey, { stream, district, search }: CallFilters): AlStudent[] {
  const everyone = students.filter(isResultRecorded).sort(byZ);
  const words = search.trim().toLowerCase();
  if (words) return everyone.filter((s) => `${s.fullName} ${s.school}`.toLowerCase().includes(words));
  const list = CALL_LISTS.find((l) => l.key === key)!;
  const chosen = "top" in list ? everyone.filter((s) => s.zScore !== null).slice(0, list.top) : everyone.filter(list.has);
  return chosen.filter((s) => (!stream || s.stream === stream) && (!district || s.district === district));
}

/** In the order they are shown. */
export const CALL_GROUPS = [
  { key: "missing", label: "Add what happened" },
  { key: "due", label: "Call back now" },
  { key: "new", label: "Not called yet" },
  { key: "retry", label: "Try again" },
  { key: "waiting", label: "Waiting" },
  { key: "tried", label: "Tried 3 times, send a WhatsApp message" },
  { key: "done", label: "Finished" },
] as const;
export type CallGroup = (typeof CALL_GROUPS)[number]["key"];

export type CallItem = {
  student: AlStudent;
  group: CallGroup;
  attempts: number;
  messages: number;
  last: CallRow | null;
};

// Not Map.groupBy: phones a few years old don't have it.
function groupRows(rows: CallRow[], key: (r: CallRow) => string): Map<string, CallRow[]> {
  const groups = new Map<string, CallRow[]>();
  for (const r of rows) {
    const group = groups.get(key(r));
    if (group) group.push(r);
    else groups.set(key(r), [r]);
  }
  return groups;
}

const RETRY_AFTER = 2 * 3_600_000;
const MAX_MISSES = 3;
const isMiss = (c: CallRow) => c.outcome === "no_answer" || c.outcome === "busy";

function groupOf(calls: CallRow[], now: number): CallGroup {
  const last = calls.at(-1);
  if (!last) return "new";
  if (calls.some((c) => c.id && !c.outcome)) return "missing";
  if (calls.some((c) => c.outcome === "do_not_call")) return "done";
  if (last.outcome === "answered" || last.outcome === "wrong_number") return "done";
  if (last.outcome === "call_back") return Date.parse(last.callBackAt!) <= now ? "due" : "waiting";
  const answered = calls.findLastIndex((c) => c.outcome && !isMiss(c));
  if (calls.slice(answered + 1).filter(isMiss).length >= MAX_MISSES) return "tried";
  return now - Date.parse(last.startedAt) >= RETRY_AFTER ? "retry" : "waiting";
}

/** The list in calling order. Inside a group the students keep the order they came in. */
export function callQueue(students: AlStudent[], rows: CallRow[], now: number): CallItem[] {
  const byStudent = groupRows(
    [...rows].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt)),
    (r) => r.studentId,
  );
  const rank = (g: CallGroup) => CALL_GROUPS.findIndex((x) => x.key === g);
  return students
    .map((student): CallItem => {
      const all = byStudent.get(student.id) ?? [];
      const calls = all.filter((r) => r.kind === "call");
      return {
        student,
        group: groupOf(calls, now),
        attempts: calls.length,
        messages: all.length - calls.length,
        last: calls.at(-1) ?? null,
      };
    })
    .sort((a, b) => rank(a.group) - rank(b.group));
}

/** The first student to ring now: nobody else has them and they were not skipped. */
export function nextToCall(queue: CallItem[], held: ReadonlySet<string>, skipped: ReadonlySet<string>): CallItem | null {
  const ready: CallGroup[] = ["missing", "due", "new", "retry"];
  return queue.find((i) => ready.includes(i.group) && !held.has(i.student.id) && !skipped.has(i.student.id)) ?? null;
}

/** Each student counted once, by their last call. `due` is part of `callBack`. */
export function callTotals(queue: CallItem[]) {
  const totals = { answered: 0, callBack: 0, noAnswer: 0, notCalled: 0, closed: 0, due: 0 };
  for (const { last, group } of queue) {
    if (group === "due") totals.due += 1;
    if (!last?.outcome) totals.notCalled += 1;
    else if (last.outcome === "answered") totals.answered += 1;
    else if (last.outcome === "call_back") totals.callBack += 1;
    else if (isMiss(last)) totals.noAnswer += 1;
    else totals.closed += 1;
  }
  return totals;
}

/** Calls per person today (Sri Lanka), most first. */
export function callsToday(rows: CallRow[], now: number): { caller: string; calls: number; answered: number }[] {
  const today = dateInColombo(new Date(now).toISOString());
  const todays = rows.filter((r) => r.kind === "call" && dateInColombo(r.startedAt) === today);
  return [...groupRows(todays, (r) => r.caller)]
    .map(([caller, calls]) => ({ caller, calls: calls.length, answered: calls.filter((c) => c.outcome === "answered").length }))
    .sort((a, b) => b.calls - a.calls || a.caller.localeCompare(b.caller));
}

/** The saved calls with this browser's unsaved ones laid over them. */
export function withDrafts(rows: CallRow[], drafts: CallDraft[], caller: string): CallRow[] {
  const ids = new Set(drafts.map((d) => d.id));
  return [
    ...rows.filter((r) => !r.id || !ids.has(r.id)),
    ...drafts
      .filter((d) => !d.undone)
      .map((d) => ({
        id: d.id,
        studentId: d.studentId,
        kind: d.kind,
        outcome: d.outcome,
        caller,
        startedAt: new Date(d.startedAt).toISOString(),
        callBackAt: d.callBackAt,
      })),
  ];
}

/** Every different number that can be rung, mobile first. */
export function callNumbers({ mobile, whatsapp }: AlContact): AlContactLink[] {
  const links = [mobile, whatsapp].flatMap((n) => contactLinks({ mobile: n, whatsapp: "" }).call ?? []);
  return links.filter((l, i) => links.findIndex((x) => x.href === l.href) === i);
}
