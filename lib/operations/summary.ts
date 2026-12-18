// What needs attention today, one group per source page. Each group is shown only
// to someone who can open that page: a hidden source gives neither a count nor a label.

import { pageAccess, type PageKey } from "@/lib/auth/page-access";

export const OPERATION_KEYS = ["late_tasks", "late_stages", "blockers", "review", "tutes", "sessions"] as const;
export type OperationKey = (typeof OPERATION_KEYS)[number];

export const OPERATION_SOURCE: Record<OperationKey, { page: PageKey; label: string; href: string }> = {
  late_tasks: { page: "tasks", label: "Late tasks", href: "/admin/tasks" },
  late_stages: { page: "papers", label: "Late paper stages", href: "/admin/papers" },
  blockers: { page: "tasks", label: "Blocked work", href: "/admin/tasks" },
  review: { page: "review", label: "Work over the review limit", href: "/admin/review?status=pending" },
  tutes: { page: "tutes", label: "Tute stock", href: "/admin/tutes" },
  sessions: { page: "class_ops", label: "Class sessions", href: "/admin/class-ops?tab=sessions" },
};

export type OperationGroup = {
  key: OperationKey;
  label: string;
  /** null when the source could not be checked: never shown as zero. */
  count: number | null;
  detail: string;
  severity: "clear" | "watch" | "act";
  href: string;
  checkedAt: string;
};

type Account = Parameters<typeof pageAccess>[0];

/** The groups this account may see, in display order. */
export function visibleOperations(account: Account): OperationKey[] {
  return OPERATION_KEYS.filter((k) => pageAccess(account, OPERATION_SOURCE[k].page) !== "none");
}

export const isOperationKey = (v: unknown): v is OperationKey => OPERATION_KEYS.includes(v as OperationKey);

export function unavailable(key: OperationKey, now = new Date()): OperationGroup {
  const s = OPERATION_SOURCE[key];
  return { key, label: s.label, count: null, detail: "Could not check", severity: "watch", href: s.href, checkedAt: now.toISOString() };
}
