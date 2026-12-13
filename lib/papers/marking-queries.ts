import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getDesk, getDeskExams } from "@/lib/marks/queries";
import type { PaperPart } from "@/lib/papers";
import { paperMarking, type PaperMarking } from "@/lib/papers/marking";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

/** The Marking card of a paper, for people who can open the Marks desk. null when its exam is not on the desk. */
export async function getPaperMarking(
  supabase: Client,
  paper: { examId: string | null; part: PaperPart },
  names: ReadonlyMap<string, string>,
): Promise<PaperMarking | null> {
  if (!paper.examId) return null;
  const exam = (await getDeskExams(supabase, false)).find((e) => e.id === paper.examId && e.state);
  if (!exam) return null;
  const [desk, { data: centres }] = await Promise.all([
    getDesk(supabase, exam, false),
    supabase.from("centres").select("id, name").order("sort_order").order("name"),
  ]);
  if (!desk) return null;
  return paperMarking({
    rows: desk.rows,
    config: desk.config,
    centres: centres ?? [],
    part: paper.part,
    names,
    answers: desk.answers,
  });
}

export type PaperProgress = { total: number; done: number; locked: boolean };

/** "Marking 212 of 347" for each paper of these exams, for anyone signed in. Keyed by exam id and part. */
export async function getPaperProgress(supabase: Client, examIds: string[]): Promise<Map<string, PaperProgress>> {
  const out = new Map<string, PaperProgress>();
  if (!examIds.length) return out;
  const { data } = await supabase.rpc("mark_paper_progress", { p_exams: [...new Set(examIds)] });
  for (const r of data ?? []) {
    const add = (key: string) => {
      const was = out.get(key);
      // A full paper is as far as its slowest part.
      out.set(key, { total: r.total, done: was ? Math.min(was.done, r.done) : r.done, locked: r.state === "locked" });
    };
    add(`${r.exam_id}:${r.part_kind}`);
    add(`${r.exam_id}:full`);
  }
  return out;
}
