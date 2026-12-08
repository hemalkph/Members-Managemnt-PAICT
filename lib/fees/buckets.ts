import { plural, type TodoItem } from "@/lib/class-desk/todos";
import type { ComparedStudent } from "@/lib/fees/compare";
import { isClosedFollowup } from "@/lib/fees/renewals";

/** The ways the fee list can be cut. A due student can sit in two (messaged and new number). */
export type FeeBucket = "to_message" | "new_number" | "messaged" | "promised" | "closed" | "due_all" | "paid" | "new";

type Row = Pick<ComparedStudent, "kind" | "followupStatus" | "contactPhoneChanged">;

export function inBucket(row: Row, bucket: FeeBucket): boolean {
  if (bucket === "paid" || bucket === "new") return row.kind === bucket;
  if (row.kind !== "due") return false;
  switch (bucket) {
    case "to_message":
      return row.followupStatus === "pending";
    case "new_number":
      return row.contactPhoneChanged;
    case "messaged":
      return row.followupStatus === "messaged";
    case "promised":
      return row.followupStatus === "promised";
    case "closed":
      return isClosedFollowup(row.followupStatus);
    case "due_all":
      return true;
  }
}

const BUCKETS: FeeBucket[] = ["to_message", "new_number", "messaged", "promised", "closed", "due_all", "paid", "new"];

export function bucketCounts(rows: Row[]): Record<FeeBucket, number> {
  const counts = Object.fromEntries(BUCKETS.map((b) => [b, 0])) as Record<FeeBucket, number>;
  for (const r of rows) for (const b of BUCKETS) if (inBucket(r, b)) counts[b] += 1;
  return counts;
}

/** The list as filtered: bucket, then label ("__all__", "__unlabeled__" or a label), institute, free cards, search. */
export function filterFeeRows(
  rows: ComparedStudent[],
  f: { bucket: FeeBucket; search: string; label: string; institute: string; hideFree: boolean },
): ComparedStudent[] {
  const q = f.search.trim().toLowerCase();
  return rows.filter((r) => {
    if (!inBucket(r, f.bucket)) return false;
    if (f.hideFree && /free/i.test(r.primaryLabel)) return false;
    if (f.label === "__unlabeled__" && r.primaryLabel !== "") return false;
    if (f.label !== "__all__" && f.label !== "__unlabeled__" && r.primaryLabel !== f.label) return false;
    if (f.institute !== "__all__" && r.institute !== f.institute) return false;
    if (q) {
      const hay =
        `${r.fullName} ${r.email} ${r.currentEmail ?? ""} ${r.contactPhone ?? ""} ${r.mobileNorm ?? ""} ${r.primaryLabel} ${r.district} ${r.note}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

type FlowKey = "paid" | "promised" | "messaged" | "to_message" | "closed";

/** Last month's paid students, split by where they are this month. */
export function flowSegments(
  counts: Record<FeeBucket, number>,
  prevCount: number,
): { total: number; parts: { key: FlowKey; count: number; pct: number }[] } {
  const total = prevCount;
  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 1000) / 10 : 0);
  const parts = (
    [
      ["paid", Math.max(prevCount - counts.due_all, 0)],
      ["promised", counts.promised],
      ["messaged", counts.messaged],
      ["to_message", counts.to_message],
      ["closed", counts.closed],
    ] as [FlowKey, number][]
  ).map(([key, count]) => ({ key, count, pct: pct(count) }));
  return { total, parts };
}

/** What Fee reminders asks for next. */
export function feeTodos({
  counts,
  canEdit,
  onFilter,
}: {
  counts: Record<FeeBucket, number>;
  canEdit: boolean;
  onFilter: (bucket: FeeBucket) => void;
}): TodoItem[] {
  const items: (TodoItem & { bucket: FeeBucket })[] = [
    {
      key: "to_message",
      bucket: "to_message",
      count: counts.to_message,
      text: `Message ${plural(counts.to_message, "student")}`,
    },
    {
      key: "new_number",
      bucket: "new_number",
      count: counts.new_number,
      text: `Message ${plural(counts.new_number, "student")} again on a new number`,
    },
    {
      key: "promised",
      bucket: "promised",
      count: counts.promised,
      text: `Check ${plural(counts.promised, "promise")} to pay`,
    },
  ];
  return items
    .filter((i) => i.count > 0)
    .map(({ bucket, ...i }) => (canEdit ? { ...i, action: { onSelect: () => onFilter(bucket) } } : i));
}
