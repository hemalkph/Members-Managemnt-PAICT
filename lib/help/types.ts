import type { IssueKind } from "@/lib/issues/types";

export const HELP_KINDS = ["tute", "post", "payment", "lms", "paper", "other"] as const satisfies readonly IssueKind[];

/** Everything the holder of a ticket's secret link can see. */
export type HelpTicket = {
  ticket: string;
  kind: IssueKind;
  /** Only what the student wrote. */
  words: string | null;
  status: "pending" | "in_progress" | "resolved";
  received: string;
  working: string | null;
  resolved: string | null;
  waybill: string | null;
  stars: number | null;
};

export type HelpStop = "closed" | "many" | "busy" | "check" | "failed";
/** photo is false when the ticket was saved and its photo was not. */
export type HelpAnswer = { ticket: string; link: string; photo: boolean } | { have: string } | { stop: HelpStop };
