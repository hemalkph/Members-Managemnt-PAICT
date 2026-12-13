"use server";

import { NOT_ALLOWED } from "@/lib/auth";
import type { ActionResult } from "@/lib/core/action-result";
import { uuid } from "@/lib/core/validation";
import { deskContext } from "@/lib/marks/access";
import { getAnswerSheets } from "@/lib/marks/queries";
import { schemeGroups } from "@/lib/papers/schemes";

export type SchemeFile = { id: string; fileName: string; when: string };
export type SchemeGroup = {
  key: string;
  title: string | null;
  files: { stage: string; label: string; file: SchemeFile }[];
};

/** The exam's marking schemes, once each is in the Paper library, grouped by paper. */
export async function markingSchemesAction(examId: string): Promise<ActionResult<SchemeGroup[]>> {
  const ctx = await deskContext("view");
  if (!ctx || !uuid.safeParse(examId).success) return { ok: false, error: NOT_ALLOWED };
  const [papers, { data, error }] = await Promise.all([
    getAnswerSheets(ctx.supabase, examId),
    ctx.supabase.rpc("paper_library"),
  ]);
  if (error) return { ok: false, error: "The marking schemes could not be read. Try again." };
  const byPaper = papers.map((p) => ({ id: p.paperId, part: p.part, files: {} as Record<string, SchemeFile> }));
  for (const r of data ?? []) {
    const paper = byPaper.find((p) => p.id === r.paper_id);
    if (paper) paper.files[r.stage] = { id: r.file_id, fileName: r.file_name, when: r.created_at };
  }
  return { ok: true, data: schemeGroups(byPaper) };
}
