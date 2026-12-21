import type { PostBlocker } from "@/lib/post/contents";

/** What Prepare post knows about the month's draft, enough to pick the one next job. */
export type DraftSummary = {
  state: "open" | "released";
  roundId: string | null;
  rows: number;
  parcels: number;
  blockers: Partial<Record<PostBlocker, number>>;
  /** Unconfirmed rows with nothing to fix: one click confirms them all. */
  cleanAddresses: number;
  /** Rows on different cards that may be one learner, not yet decided. */
  overlaps: number;
  shortages: { name: string; short: number }[];
};

/** `tab:<tab>[:<filter>]`, `action:<name>` or a path. */
export type NextAction = { label: string; target: string };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function nextAction(s: DraftSummary): NextAction {
  if (s.state === "released") return { label: "Open the packing round", target: `/admin/post/${s.roundId}` };
  if (s.rows === 0) return { label: "Upload a class list", target: "tab:lists" };
  const b = (k: PostBlocker) => s.blockers[k] ?? 0;
  if (s.overlaps) return { label: `Review ${plural(s.overlaps, "cross-card overlap")}`, target: "tab:review:matches" };
  if (s.cleanAddresses) return { label: `Confirm ${plural(s.cleanAddresses, "clean address", "clean addresses")}`, target: "action:confirm-clean" };
  if (b("address")) return { label: `Fix ${plural(b("address"), "address", "addresses")}`, target: "tab:review:issues" };
  if (b("month")) return { label: `Choose the month for ${plural(b("month"), "row")}`, target: "tab:review:issues" };
  if (b("extras-pending")) return { label: `Choose extras for ${b("extras-pending")}`, target: "tab:review:new" };
  if (b("empty-set")) return { label: `Choose tutes for ${plural(b("empty-set"), "row")}`, target: "tab:lists" };
  const contents = b("qty-range") + b("qty-differs") + b("prior-qty") + b("choice-stale");
  if (contents) return { label: `Check ${plural(contents, "parcel")}`, target: "tab:specials" };
  if (s.shortages.length === 1) {
    const [t] = s.shortages;
    return { label: `Resolve shortage of ${t.short} ${t.name}`, target: "/admin/tutes" };
  }
  if (s.shortages.length) return { label: `Resolve shortage of ${s.shortages.length} titles`, target: "/admin/tutes" };
  if (!s.parcels) return { label: "Nothing to post yet", target: "tab:review" };
  return { label: "Release to packing", target: "action:release" };
}

/**
 * Where a packing round stands, from its parcel counts. The stored round status stays "packing";
 * this is only what the header shows. Pack-only staff have no label counts, so they see Packed.
 */
export function packingStage(c: { total: number; packed: number; applied: number | null; tracked: number | null }): string {
  if (c.total === 0) return "Packing";
  if (c.packed < c.total) return "Packing";
  if (c.applied === null || c.tracked === null) return "Packed";
  if (c.applied < c.total) return "Labelling";
  if (c.tracked < c.total) return "Tracking";
  return "Ready to hand over";
}
