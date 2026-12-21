// Personal milestones on My performance. Private to the member: no ranking, no pay change, and
// leave never counts against anyone. Pure, so tests can check every rule.

export type MilestoneHistory = {
  /** Colombo date of the request. A task counts as judged once it is done or its day has passed. */
  today: string;
  /** Approved work. `corrected`: it was sent back or its quantity changed before approval. */
  approved: {
    id: string;
    approvedAt: string;
    corrected: boolean;
    title: string;
    /** Its pay month, "2027-01". */ month: string;
  }[];
  /** Tasks with a due date. Days are Colombo dates, "2027-01-05". */
  tasks: {
    id: string;
    title: string;
    status: "waiting" | "open" | "done" | "cancelled";
    dueDay: string | null;
    doneDay: string | null;
  }[];
  /** Approved leave. */
  leave: { from: string; to: string }[];
};

export type Milestone = {
  key: "first_approved" | "on_time" | "clean_approvals";
  title: string;
  rule: string;
  target: number;
  progress: number;
  /** "pending": not enough history to judge yet. */
  state: "reached" | "in_progress" | "pending";
  /** When the target was met. */
  reachedAt: string | null;
  /** The work behind it, newest first. */
  evidence: { id: string; label: string; at: string; href: string }[];
};

/** Each source counts once, however often it appears. */
function distinct<T extends { id: string }>(rows: T[]): T[] {
  return [...new Map(rows.map((r) => [r.id, r])).values()];
}

function milestone(
  base: Pick<Milestone, "key" | "title" | "rule" | "target">,
  hits: { id: string; label: string; at: string; href: string }[],
  hasHistory: boolean,
): Milestone {
  const sorted = [...hits].sort((a, b) => a.at.localeCompare(b.at));
  const reached = sorted.length >= base.target;
  return {
    ...base,
    progress: Math.min(sorted.length, base.target),
    state: reached ? "reached" : hasHistory ? "in_progress" : "pending",
    reachedAt: reached ? sorted[base.target - 1].at : null,
    evidence: sorted.slice(0, base.target).reverse(),
  };
}

export function personalMilestones(history: MilestoneHistory): Milestone[] {
  const approved = distinct(history.approved);
  const onLeave = (day: string) => history.leave.some((l) => l.from <= day && day <= l.to);
  // Cancelled tasks and tasks due on a day of approved leave never count, either way.
  const eligible = distinct(history.tasks).filter((t) => t.status !== "cancelled" && t.dueDay && !onLeave(t.dueDay));
  const finishedOnTime = eligible.filter((t) => t.status === "done" && t.doneDay && t.doneDay <= t.dueDay!);
  const judged = eligible.filter((t) => t.status === "done" || (t.dueDay ?? "") < history.today);

  const work = (a: MilestoneHistory["approved"][number]) => ({
    id: a.id,
    label: a.title,
    at: a.approvedAt,
    href: `/work?month=${a.month}`,
  });

  return [
    milestone(
      {
        key: "first_approved",
        title: "First approved work",
        rule: "One piece of your work approved.",
        target: 1,
      },
      approved.map(work),
      true,
    ),
    milestone(
      {
        key: "on_time",
        title: "Five tasks on time",
        rule: "Five tasks with a due date finished on or before that day. Cancelled tasks and days of approved leave don't count.",
        target: 5,
      },
      finishedOnTime.map((t) => ({ id: t.id, label: t.title, at: t.doneDay!, href: "/tasks" })),
      judged.length > 0,
    ),
    milestone(
      {
        key: "clean_approvals",
        title: "Five approvals first time",
        rule: "Five pieces of work approved without being sent back or changed.",
        target: 5,
      },
      approved.filter((a) => !a.corrected).map(work),
      approved.length > 0,
    ),
  ];
}
