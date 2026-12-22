import { OUTCOME_LABEL, type CallItem, type CallRow } from "@/lib/al-results/calls";
import { dateInColombo } from "@/lib/core/month";

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Colombo", hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Colombo", weekday: "short", day: "numeric", month: "short" });

/** "today 10:40" or "Fri 26 Dec 10:40", in Sri Lanka time. */
export function callTime(iso: string, now: number): string {
  const at = new Date(iso);
  const today = dateInColombo(iso) === dateInColombo(new Date(now).toISOString());
  return `${today ? "today" : day.format(at).replace(",", "")} ${clock.format(at)}`;
}

export function outcomeText(row: CallRow, now: number): string {
  if (row.kind === "whatsapp") return "WhatsApp opened";
  if (!row.outcome) return "No outcome yet";
  if (row.outcome === "call_back" && row.callBackAt) return `Call back ${callTime(row.callBackAt, now)}`;
  return OUTCOME_LABEL[row.outcome];
}

export const tries = (n: number) => `${n} ${n === 1 ? "try" : "tries"}`;

/** What happened so far, under a student's name. */
export function itemText({ last, attempts, messages }: CallItem, now: number): string {
  const parts = last ? [outcomeText(last, now), tries(attempts), `${callTime(last.startedAt, now)} by ${last.caller}`] : [];
  if (messages) parts.push("WhatsApp opened");
  return parts.join(" · ");
}
