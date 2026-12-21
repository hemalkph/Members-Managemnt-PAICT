import type { SupabaseClient } from "@supabase/supabase-js";
import type { PostalRow } from "@/lib/post/roster";
import type { Database, PostDraftStageRow } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

type DiffRow = { key: string; source_row: number; name: string };

/** What a staged list would change on its card, from post_draft_review. */
export type UploadDiff = {
  cardId: string;
  fileName: string;
  revision: number;
  added: (DiffRow & { match: boolean })[];
  changed: (DiffRow & { id: string; fields: string[]; conflict: boolean })[];
  removed: (DiffRow & { id: string; conflict: boolean })[];
  unchanged: number;
  conflicts: { id: string; key: string; name: string; kind: "changed" | "removed" }[];
};

export type ApplyResult = { revision: number; added: number; changed: number; removed: number; repeat: boolean };

/** Rows as post_draft_stage takes them. */
export function toStageRows(rows: PostalRow[]): PostDraftStageRow[] {
  return rows.map((r) => ({
    source_row: r.sourceRow,
    stable_key: r.stableKey,
    name: r.name,
    address: r.address,
    city: r.city,
    mobile1: r.mobile1,
    mobile2: r.mobile2,
    description: r.description,
    display_name: r.displayName,
    phone1: r.phone1,
    phone2: r.phone2,
    card_code: r.cardCode,
    content_month: r.contentMonth,
    sets: r.sets,
    new_student: r.newStudent,
    issues: r.issues,
  }));
}

export async function reviewUpload(supabase: Client, draftId: string, uploadId: string): Promise<UploadDiff> {
  const { data, error } = await supabase.rpc("post_draft_review", { p_draft: draftId, p_upload: uploadId });
  if (error) throw error;
  const d = data as Record<string, unknown>;
  return {
    cardId: d.card_id as string,
    fileName: d.file_name as string,
    revision: d.revision as number,
    added: d.added as UploadDiff["added"],
    changed: d.changed as UploadDiff["changed"],
    removed: d.removed as UploadDiff["removed"],
    unchanged: d.unchanged as number,
    conflicts: d.conflicts as UploadDiff["conflicts"],
  };
}

/** Apply a reviewed upload. A stale revision fails with code 40001; a repeat returns repeat: true. */
export async function applyUpload(supabase: Client, draftId: string, uploadId: string, expectedRevision: number) {
  const { data, error } = await supabase.rpc("post_draft_apply", {
    p_draft: draftId,
    p_upload: uploadId,
    p_revision: expectedRevision,
  });
  if (error) throw error;
  return data as unknown as ApplyResult;
}
