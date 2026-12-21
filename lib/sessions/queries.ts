import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Database,
  LeaveState,
  SessionCheckKind,
  SessionMode,
  SessionState,
  ShiftKind,
  ShiftState,
} from "@/lib/supabase/database.types";
import { addDays } from "@/lib/sessions/time";
import {
  CHECK_ORDER,
  checkState,
  hallClash,
  sessionReadiness,
  type Readiness,
  type ReadinessItem,
} from "@/lib/sessions/readiness";

type Client = SupabaseClient<Database>;

export type SessionCheckView = ReadinessItem & {
  id: string;
  done: boolean;
  skipped: boolean;
  evidence: string;
  ownerId: string | null;
  paperId: string | null;
  tuteIds: string[];
};

export type SessionView = {
  id: string;
  version: number;
  classId: string;
  className: string;
  mode: SessionMode;
  centreId: string | null;
  centre: string | null;
  examId: string | null;
  link: string | null;
  topic: string;
  coordinatorId: string | null;
  startsAt: string;
  endsAt: string;
  state: SessionState;
  startReason: string;
  closeNote: string;
  checks: SessionCheckView[];
  readiness: Readiness;
};

export type ShiftView = {
  id: string;
  version: number;
  sessionId: string | null;
  kind: ShiftKind;
  roleId: string | null;
  venue: string;
  startsAt: string;
  endsAt: string;
  state: ShiftState;
  assigneeId: string | null;
  vacancyOwnerId: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  handover: string;
};

type SessionRow = Database["public"]["Tables"]["class_sessions"]["Row"] & {
  class: { name: string } | null;
  centre: { name: string } | null;
  checks: Database["public"]["Tables"]["session_checks"]["Row"][];
};
type ShiftRow = Database["public"]["Tables"]["staff_shifts"]["Row"];

const toShift = (s: ShiftRow): ShiftView => ({
  id: s.id,
  version: s.version,
  sessionId: s.session_id,
  kind: s.kind,
  roleId: s.role_id,
  venue: s.venue,
  startsAt: s.starts_at,
  endsAt: s.ends_at,
  state: s.state,
  assigneeId: s.assignee_id,
  vacancyOwnerId: s.vacancy_owner_id,
  startedAt: s.started_at,
  finishedAt: s.finished_at,
  handover: s.handover,
});

/** Sessions and duties from the day before `from` to `days` days on, with each session's readiness. */
export async function getSessionBoard(client: Client, from: string, days = 14) {
  const start = `${addDays(from, -1)}T00:00:00+05:30`;
  const end = `${addDays(from, days)}T00:00:00+05:30`;
  const [sessionsRes, shiftsRes] = await Promise.all([
    client
      .from("class_sessions")
      .select("*, class:fee_classes(name), centre:centres(name), checks:session_checks(*)")
      .gte("starts_at", start)
      .lt("starts_at", end)
      .order("starts_at"),
    client.from("staff_shifts").select("*").gte("starts_at", start).lt("starts_at", end).order("starts_at"),
  ]);
  if (sessionsRes.error) throw new Error(sessionsRes.error.message);
  if (shiftsRes.error) throw new Error(shiftsRes.error.message);
  const rows = (sessionsRes.data ?? []) as unknown as SessionRow[];
  const shifts = ((shiftsRes.data ?? []) as ShiftRow[]).map(toShift);

  const paperIds = [...new Set(rows.flatMap((r) => r.checks.map((c) => c.paper_id)).filter((x): x is string => !!x))];
  const tuteIds = [...new Set(rows.flatMap((r) => r.checks.flatMap((c) => c.tute_ids)))];
  const [papers, stock] = await Promise.all([
    paperIds.length ? client.from("papers").select("id, updated_at").in("id", paperIds) : Promise.resolve({ data: [] }),
    tuteIds.length ? client.rpc("tute_stock_levels", { p_tute_ids: tuteIds }) : Promise.resolve({ data: [] }),
  ]);
  const paperEdited = new Map((papers.data ?? []).map((p) => [p.id, p.updated_at]));
  // A failed or hidden stock read leaves the map empty, so stock shows as not known.
  const onHand = new Map((stock.data ?? []).map((t) => [t.tute_id, t.on_hand]));

  const named = rows.map((r) => ({
    id: r.id,
    centreId: r.centre_id,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    state: r.state,
    name: r.class?.name ?? "another class",
  }));

  const sessions: SessionView[] = rows.map((r) => {
    const ctx = {
      mode: r.mode,
      hall: r.centre?.name ?? null,
      link: r.meeting_link,
      clashWith:
        r.state === "cancelled"
          ? null
          : hallClash(
              named.find((n) => n.id === r.id)!,
              named,
            ),
      duties: shifts.filter((s) => s.sessionId === r.id).map((s) => ({ assigneeId: s.assigneeId, state: s.state })),
      paperUpdatedAt: null as string | null,
      stock: onHand,
    };
    const checks = [...r.checks]
      .sort((a, b) => CHECK_ORDER.indexOf(a.kind) - CHECK_ORDER.indexOf(b.kind))
      .map((c): SessionCheckView => {
        const state = checkState(
          {
            kind: c.kind as SessionCheckKind,
            done: c.done,
            skipped: c.skipped,
            evidence: c.evidence,
            paperId: c.paper_id,
            tuteIds: c.tute_ids,
            checkedAt: c.checked_at,
          },
          { ...ctx, paperUpdatedAt: c.paper_id ? (paperEdited.get(c.paper_id) ?? null) : null },
        );
        return {
          ...state,
          id: c.id,
          done: c.done,
          skipped: c.skipped,
          evidence: c.evidence,
          ownerId: c.owner_id,
          paperId: c.paper_id,
          tuteIds: c.tute_ids,
        };
      });
    return {
      id: r.id,
      version: r.version,
      classId: r.class_id,
      className: r.class?.name ?? "Class",
      mode: r.mode,
      centreId: r.centre_id,
      centre: r.centre?.name ?? null,
      examId: r.exam_id,
      link: r.meeting_link,
      topic: r.topic,
      coordinatorId: r.coordinator_id,
      startsAt: r.starts_at,
      endsAt: r.ends_at,
      state: r.state,
      startReason: r.start_reason,
      closeNote: r.close_note,
      checks,
      readiness: sessionReadiness(checks),
    };
  });
  return { sessions, shifts };
}

export type LeaveView = {
  id: string;
  version: number;
  userId: string;
  from: string;
  to: string;
  reason: string;
  state: LeaveState;
  decisionNote: string;
  covers: {
    shiftId: string;
    proposedId: string | null;
    response: "pending" | "accepted" | "declined";
    stale: boolean;
  }[];
};

/** Leave requests a planner (or the member themself) can read, newest first. */
export async function getLeaveRequests(client: Client, opts: { state?: LeaveState; userId?: string } = {}) {
  let query = client
    .from("leave_requests")
    .select("*, covers:leave_covers(shift_id, proposed_id, response, shift_version, shift:staff_shifts(version))")
    .order("created_at", { ascending: false })
    .limit(50);
  if (opts.state) query = query.eq("state", opts.state);
  if (opts.userId) query = query.eq("user_id", opts.userId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  type Row = Database["public"]["Tables"]["leave_requests"]["Row"] & {
    covers: {
      shift_id: string;
      proposed_id: string | null;
      response: "pending" | "accepted" | "declined";
      shift_version: number;
      shift: { version: number } | null;
    }[];
  };
  return ((data ?? []) as unknown as Row[]).map((r): LeaveView => ({
    id: r.id,
    version: r.version,
    userId: r.user_id,
    from: r.day_from,
    to: r.day_to,
    reason: r.reason,
    state: r.state,
    decisionNote: r.decision_note,
    covers: r.covers.map((c) => ({
      shiftId: c.shift_id,
      proposedId: c.proposed_id,
      response: c.response,
      stale: c.shift != null && c.shift.version !== c.shift_version,
    })),
  }));
}

/** My published duties from today on, for My Day, My week and the leave request. */
export async function getMyShifts(client: Client, me: string, fromDay: string, days = 60): Promise<ShiftView[]> {
  const { data, error } = await client
    .from("staff_shifts")
    .select("*")
    .eq("assignee_id", me)
    .eq("state", "published")
    .gte("starts_at", `${fromDay}T00:00:00+05:30`)
    .lt("starts_at", `${addDays(fromDay, days)}T00:00:00+05:30`)
    .order("starts_at");
  if (error) throw new Error(error.message);
  return ((data ?? []) as ShiftRow[]).map(toShift);
}

/** Cover I've been asked for and haven't answered: the duty and who asks, never why. */
export async function getMyCoverAsks(client: Client) {
  const { data } = await client.rpc("my_cover_asks");
  return (data ?? []).map((r) => ({
    requestId: r.request_id,
    shiftId: r.shift_id,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    kind: r.kind,
    venue: r.venue,
    askedBy: r.asked_by ?? "A member",
  }));
}
export type CoverAsk = Awaited<ReturnType<typeof getMyCoverAsks>>[number];

/** Choices for the session and duty dialogs. Lists a reader can't open come back empty. */
export async function getOpsOptions(client: Client) {
  const [centres, exams, members, papers, roles] = await Promise.all([
    client.from("centres").select("id, name").eq("is_active", true).order("sort_order").order("name"),
    client
      .from("exams")
      .select("id, name, exam_date")
      .eq("is_active", true)
      .order("exam_date", { ascending: false })
      .limit(60),
    client.rpc("active_member_names"),
    client
      .from("papers")
      .select("id, title")
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(80),
    client.from("roles").select("id, name").order("sort_order").order("name"),
  ]);
  return {
    centres: (centres.data ?? []).map((c) => ({ id: c.id, name: c.name })),
    exams: (exams.data ?? []).map((e) => ({ id: e.id, name: e.name })),
    members: (members.data ?? []).map((m) => ({ id: m.id, name: m.name })),
    papers: (papers.data ?? []).map((p) => ({ id: p.id, name: p.title })),
    roles: (roles.data ?? []).map((r) => ({ id: r.id, name: r.name })),
  };
}
export type OpsOptions = Awaited<ReturnType<typeof getOpsOptions>>;

/** Duties starting on Colombo days from..to, for the duties a leave request touches. */
export async function getShiftsBetween(client: Client, fromDay: string, toDay: string): Promise<ShiftView[]> {
  const { data, error } = await client
    .from("staff_shifts")
    .select("*")
    .gte("starts_at", `${fromDay}T00:00:00+05:30`)
    .lt("starts_at", `${addDays(toDay, 1)}T00:00:00+05:30`)
    .order("starts_at")
    .limit(500);
  if (error) throw new Error(error.message);
  return ((data ?? []) as ShiftRow[]).map(toShift);
}
