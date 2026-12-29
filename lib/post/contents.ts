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
  | "choice-stale"
  | "sent-before"
  | "special";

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

/** A tray as its labels show it. From round 2 the round comes first, "2A", so piles of two rounds never mix. */
export const trayCode = (round: number, tray: number) => `${round > 1 ? round : ""}${trayLetter(tray - 1)}`;

/** Tray letters in packing order: A–Z, then AA, AB… */
export function trayLetter(index: number): string {
  let s = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
