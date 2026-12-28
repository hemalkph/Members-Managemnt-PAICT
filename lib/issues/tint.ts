import type { IssueKind } from "@/lib/issues/types";

/** The colour of each category, the same for the team and for students. */
export const KIND_TINT: Record<IssueKind, string> = {
  tute: "bg-violet-500/14 text-violet-800 dark:text-violet-200",
  post: "bg-cyan-500/16 text-cyan-800 dark:text-cyan-200",
  payment: "bg-orange-500/16 text-orange-800 dark:text-orange-200",
  lms: "bg-lime-500/20 text-lime-800 dark:text-lime-200",
  paper: "bg-fuchsia-500/14 text-fuchsia-800 dark:text-fuchsia-200",
  returned: "bg-stone-500/18 text-stone-800 dark:text-stone-200",
  other: "bg-slate-500/14 text-slate-700 dark:text-slate-200",
};
