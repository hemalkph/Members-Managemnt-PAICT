"use client";

import { SlidingTabs } from "@/components/fx/sliding-tabs";
import { useUrlFilters } from "./url-filters";

export type StatusCounts = { pending: number; approved: number; rejected: number };

const TABS = [
  { key: "pending", label: "Waiting" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Sent back" },
  { key: "all", label: "All" },
] as const;

/** Waiting, Approved, Sent back and All, with counts. Writes `?status=` and keeps the other filters. */
export function ReviewStatusTabs({ counts, active }: { counts: StatusCounts; active: string }) {
  const { setParams, pending } = useUrlFilters();
  const all = counts.pending + counts.approved + counts.rejected;
  return (
    <div className="-mx-1 overflow-x-auto px-1 pb-1">
      <SlidingTabs
        aria-label="Status"
        value={active}
        className={pending ? "opacity-70" : undefined}
        tabs={TABS.map((t) => ({
          key: t.key,
          label: t.label,
          count: t.key === "all" ? all : counts[t.key],
          onSelect: () => setParams({ status: t.key }),
        }))}
      />
    </div>
  );
}
