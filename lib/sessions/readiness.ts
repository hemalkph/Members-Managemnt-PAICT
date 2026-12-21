// Whether a class session is ready, worked out from its checks and what the app
// already knows (hall bookings, duties, paper edits, tute stock). Never stored.

import type { SessionCheckKind, SessionMode, ShiftState } from "@/lib/supabase/database.types";

export type CheckState = "ok" | "todo" | "problem" | "unknown" | "skipped";
export type Readiness = "ready" | "needs_attention" | "unknown";
export type ReadinessItem = { kind: SessionCheckKind; state: CheckState; reason: string };

export const CHECK_LABEL: Record<SessionCheckKind, string> = {
  hall: "Hall",
  link: "Meeting link",
  staff: "Staff",
  paper: "Paper",
  printing: "Printing",
  tutes: "Tutes",
  lms: "LMS upload",
};
export const CHECK_ORDER: SessionCheckKind[] = ["hall", "link", "staff", "paper", "printing", "tutes", "lms"];

export const READINESS_LABEL: Record<Readiness, string> = {
  ready: "Ready",
  needs_attention: "Needs attention",
  unknown: "Not known yet",
};

/**
 * A known gap or failure comes first, then anything that can't be checked.
 * A session with no applicable check is unknown, never ready.
 */
export function sessionReadiness(items: ReadinessItem[]): Readiness {
  const applicable = items.filter((i) => i.state !== "skipped");
  if (applicable.length === 0) return "unknown";
  if (applicable.some((i) => i.state === "problem" || i.state === "todo")) return "needs_attention";
  if (applicable.some((i) => i.state === "unknown")) return "unknown";
  return "ready";
}

export type CheckInput = {
  kind: SessionCheckKind;
  done: boolean;
  skipped: boolean;
  evidence: string;
  paperId: string | null;
  tuteIds: string[];
  checkedAt: string | null;
};

export type CheckContext = {
  mode: SessionMode;
  hall: string | null;
  link: string | null;
  /** Another session booked in the same hall at an overlapping time. */
  clashWith: string | null;
  /** Published duties on the session. */
  duties: { assigneeId: string | null; state: ShiftState }[];
  /** When the linked paper was last edited. */
  paperUpdatedAt: string | null;
  /** Copies on hand per tute. Missing means the stock isn't known. */
  stock: Map<string, number>;
};

const at = (iso: string) => Date.parse(iso);

export function checkState(c: CheckInput, ctx: CheckContext): ReadinessItem {
  const item = (state: CheckState, reason: string): ReadinessItem => ({ kind: c.kind, state, reason });
  if (c.skipped) return item("skipped", "Not needed");

  switch (c.kind) {
    case "hall":
      if (!ctx.hall) return item("todo", "No hall chosen");
      if (ctx.clashWith) return item("problem", `Hall also booked for ${ctx.clashWith}`);
      break;
    case "link":
      if (!ctx.link) return item("todo", "No meeting link");
      break;
    case "staff": {
      // Duties decide this once any are published. Without them, a confirmation stands in.
      const live = ctx.duties.filter((d) => d.state === "published");
      if (live.length > 0) {
        const empty = live.filter((d) => !d.assigneeId).length;
        if (empty > 0) return item("problem", empty === 1 ? "1 duty has no one" : `${empty} duties have no one`);
        return item("ok", live.length === 1 ? "1 person on duty" : `${live.length} people on duty`);
      }
      if (!c.done) return item("todo", "No one on duty yet");
      break;
    }
    case "paper":
      if (!c.paperId) return item("todo", "No paper linked");
      if (c.done && c.checkedAt && ctx.paperUpdatedAt && at(ctx.paperUpdatedAt) > at(c.checkedAt)) {
        return item("todo", "The paper changed after it was checked");
      }
      break;
    case "tutes": {
      if (c.tuteIds.length === 0) return item("todo", "No tutes linked");
      const levels = c.tuteIds.map((id) => ctx.stock.get(id));
      if (levels.some((n) => n === 0)) return item("problem", "A tute is out of stock");
      if (c.done && levels.some((n) => n === undefined)) return item("unknown", "Stock not known");
      break;
    }
  }
  return c.done ? item("ok", c.evidence || "Confirmed") : item("todo", "Not confirmed yet");
}

/** The first other live session in the same hall whose time overlaps, by name. */
export function hallClash(
  me: { id: string; centreId: string | null; startsAt: string; endsAt: string },
  all: { id: string; centreId: string | null; startsAt: string; endsAt: string; state: string; name: string }[],
): string | null {
  if (!me.centreId) return null;
  const hit = all.find(
    (o) =>
      o.id !== me.id &&
      o.centreId === me.centreId &&
      o.state !== "cancelled" &&
      at(o.startsAt) < at(me.endsAt) &&
      at(me.startsAt) < at(o.endsAt),
  );
  return hit?.name ?? null;
}
