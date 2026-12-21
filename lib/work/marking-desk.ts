import "server-only";

// What a marker marked on the Marks desk and has not logged yet. Shared by Log marking and Ready to log.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { MarkingPaper } from "@/components/member/marking-form";
import { formatDay } from "@/lib/core/format";
import { todayISO } from "@/lib/core/month";
import { markingLeft, matchExamToPaper, type Logged } from "@/lib/marks/pay";
import { partKind } from "@/lib/marks/types";
import { addDays, PART_LABEL } from "@/lib/papers";
import { allRows } from "@/lib/supabase/all-rows";
import type { Database } from "@/lib/supabase/database.types";
import { MARKING_LABEL, markingKind, setKey, setParts, setTitle, type MarkingRates } from "@/lib/work/marking";

type Client = SupabaseClient<Database>;

export type PaperSet = MarkingPaper & { examIds: (string | null)[] };

/**
 * Paper sets to log marking for: "RFP 04 - MCQ" + "RFP 04 - SE & Essay" are marked together as
 * "RFP 04". A set shows once one of its papers was handed over (or its exam day is here).
 */
export async function loadMarkingPapers(supabase: Client): Promise<PaperSet[]> {
  const today = todayISO();
  const { data: paperRows } = await supabase
    .from("papers")
    .select("id, title, part, exam_day, handed_over_at, exam_id")
    .eq("kind", "paper")
    .neq("status", "cancelled")
    // Recent exams, plus papers handed over recently (e.g. past papers just added).
    .or(`exam_day.gte.${addDays(today, -120)},exam_day.is.null,handed_over_at.gte.${addDays(today, -120)}T00:00:00Z`)
    .order("exam_day", { ascending: false })
    .limit(100);

  const sets = new Map<string, NonNullable<typeof paperRows>>();
  for (const p of paperRows ?? []) sets.set(setKey(p.title), [...(sets.get(setKey(p.title)) ?? []), p]);
  return [...sets.values()]
    .filter((set) => set.some((p) => p.handed_over_at || (p.exam_day && p.exam_day <= today)))
    .map((set) => {
      const parts = setParts(set);
      const day = set
        .map((p) => p.exam_day)
        .filter((d): d is string => Boolean(d))
        .sort()[0];
      const single = parts.length === 1 ? PART_LABEL[markingKind(set[0].part, set[0].title)] : null;
      return {
        id: set.map((p) => p.id).join(","),
        paperIds: set.map((p) => p.id),
        examIds: set.map((p) => p.exam_id),
        title: set.length > 1 || parts.length > 1 ? setTitle(set[0].title) : set[0].title,
        sub: [
          parts.length > 1
            ? set.length > 1
              ? "MCQ + Essay"
              : "Full paper"
            : single && !set[0].title.toLowerCase().includes(single.toLowerCase())
              ? single
              : null,
          day ? formatDay(day) : null,
        ]
          .filter(Boolean)
          .join(" · "),
        parts,
      };
    });
}

export type DeskMarking = {
  exam: { id: string; name: string };
  /** Null when the exam's papers are not handed over yet, so nothing can be logged. */
  paper: PaperSet | null;
  result: ReturnType<typeof markingLeft> | null;
};

/** The papers this person marked on the Marks desk for one exam, less what they logged before. */
export async function deskMarking(
  supabase: Client,
  examId: string,
  me: string,
  rates: MarkingRates,
  papers: PaperSet[],
): Promise<DeskMarking | null> {
  const { data: exam } = await supabase.from("exams").select("id, name").eq("id", examId).maybeSingle();
  if (!exam) return null;
  const paper = matchExamToPaper(exam, papers);
  if (!paper) return { exam, paper: null, result: null };

  const PARTS = ["mcq", "essay", "full"] as const;
  // By the rate, or by the title where the rate was another one then.
  const partOf = (s: { rate_item_id: string | null; title: string }) =>
    PARTS.find((p) => rates[p] && rates[p].rateItemId === s.rate_item_id) ??
    PARTS.find((p) => s.title.includes(` – ${MARKING_LABEL[p]} marking – `));
  const [marked, parts, logged] = await Promise.all([
    allRows((from, to) =>
      supabase
        .from("mark_entries")
        .select("sheet_id, part_id, sheet:mark_sheets!inner(exam_id, centre_id)")
        .eq("sheet.exam_id", examId)
        .eq("marked_by", me)
        .eq("status", "marked")
        .order("sheet_id")
        .order("part_id")
        .range(from, to),
    ),
    supabase.from("exam_parts").select("id, name").eq("exam_id", examId),
    supabase
      .from("submissions")
      .select("title, rate_item_id, centre_id, quantity, exam_id")
      .eq("user_id", me)
      .neq("status", "rejected")
      .or(`exam_id.eq.${examId},exam_id.is.null`)
      .order("created_at", { ascending: false }),
  ]);
  if (parts.error || logged.error) throw new Error((parts.error ?? logged.error)!.message);

  const kind = new Map(parts.data.map((p) => [p.id, partKind(p.name)]));
  const result = markingLeft(
    marked.map((e) => ({ sheetId: e.sheet_id, centreId: e.sheet.centre_id, kind: kind.get(e.part_id) ?? "other" })),
    logged.data.flatMap((s): Logged[] => {
      const part = partOf(s);
      // Where the paper was not linked to an exam, the entry only has its title.
      const same = s.exam_id || s.title.startsWith(`${setTitle(paper.title)} – `);
      return same && s.centre_id && part ? [{ centreId: s.centre_id, part, count: s.quantity }] : [];
    }),
    { mcq: Boolean(rates.mcq), essay: Boolean(rates.essay), full: Boolean(rates.full) },
  );
  return { exam, paper, result };
}
