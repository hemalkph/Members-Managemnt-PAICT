import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

export type PostBlocker =
  | "address"
  | "month"
  | "extras-pending"
  | "empty-set"
  | "qty-range"
  | "qty-differs"
  | "prior-qty"
  | "choice-stale";

/** One tray: parcels with identical contents (bulk), or one special parcel. */
export type PostGroup = { tray: number; key: string; kind: "bulk" | "special"; parcels: number; books: number; titles: number };

/** What the draft would post, from post_draft_preview. Row details are read in pages elsewhere. */
export type PostPreview = {
  revision: number;
  /** Release compares this, so a change outside the draft (class tutes, cards, earlier parcels) is caught. */
  fingerprint: string;
  grouping: "contents" | "card";
  state: "open" | "released" | "discarded";
  totals: {
    rows: number;
    learners: number;
    parcels: number;
    base_sets: number;
    extras: number;
    books: number;
    held: number;
    done: number;
  };
  groups: PostGroup[];
  pick: { tute_id: string; name: string; code: string; qty: number }[];
  holds: { row_id: string; reason: string }[];
  blockers: { row_id: string; issue: PostBlocker }[];
};

export async function previewPost(supabase: Client, draftId: string): Promise<PostPreview> {
  const { data, error } = await supabase.rpc("post_draft_preview", { p_draft: draftId });
  if (error) throw error;
  return data as unknown as PostPreview;
}

/**
 * The Adjust choices worth saving. A quantity equal to the class set, or a change to a title that has left
 * the set, is dropped, so a parcel put back to the class set stops being a special. Without a known set
 * (another month's), every choice is kept.
 */
export function adjustedChoices(
  base: { tute_id: string; qty: number }[] | null,
  sets: number,
  removed: string[],
  finals: Record<string, number>,
): ({ action: "exclude"; tute_id: string } | { action: "final"; tute_id: string; qty: number })[] {
  const out = removed.filter((id) => !base || base.some((t) => t.tute_id === id));
  const changed = Object.entries(finals).filter(
    ([id, qty]) => !removed.includes(id) && (!base || base.some((t) => t.tute_id === id && t.qty * sets !== qty)),
  );
  return [
    ...out.map((id) => ({ action: "exclude" as const, tute_id: id })),
    ...changed.map(([id, qty]) => ({ action: "final" as const, tute_id: id, qty })),
  ];
}

/** Tray letters in packing order: A–Z, then AA, AB… */
export function trayLetter(index: number): string {
  let s = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Recommended A4 sheet count (shared-specials mode: each bulk tray starts a fresh sheet, specials share one). */
export function estimateSharedSpecialsSheets(groups: Pick<PostGroup, "kind" | "parcels">[], perSheet = 16): number {
  let sheets = 0;
  let specials = 0;
  for (const g of groups) {
    if (g.parcels <= 0) continue;
    if (g.kind === "special") specials += g.parcels;
    else sheets += Math.ceil(g.parcels / perSheet);
  }
  if (specials > 0) sheets += Math.ceil(specials / perSheet);
  return sheets;
}
