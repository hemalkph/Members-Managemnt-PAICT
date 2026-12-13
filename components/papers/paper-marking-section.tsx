import { Skeleton } from "@/components/ui/skeleton";
import { AnswerSheetForm } from "@/components/papers/answer-sheet-form";
import { MarkingLine, PaperMarkingCard } from "@/components/papers/paper-marking";
import { getAnswerSheets } from "@/lib/marks/queries";
import type { PaperPart } from "@/lib/papers";
import { getPaperMarking, getPaperProgress } from "@/lib/papers/marking-queries";
import { createClient } from "@/lib/supabase/server";

type Props = {
  paper: { id: string; examId: string; part: PaperPart };
  /** Can open the Marks desk: sees marks and answers. */
  staff: boolean;
  operator: boolean;
  names: ReadonlyMap<string, string>;
};

/** The paper's marking, read on its own so the rest of the page does not wait for it. */
export async function PaperMarkingSection({ paper, staff, operator, names }: Props) {
  const supabase = await createClient();
  if (!staff) {
    const progress = (await getPaperProgress(supabase, [paper.examId])).get(`${paper.examId}:${paper.part}`);
    return progress ? (
      <div className="bg-card rounded-2xl border px-5 py-4 text-sm">
        <MarkingLine {...progress} />
      </div>
    ) : null;
  }
  const [marking, sheets] = await Promise.all([
    getPaperMarking(supabase, paper, names),
    operator && paper.part !== "full" ? getAnswerSheets(supabase, paper.examId) : Promise.resolve([]),
  ]);
  const sheet = sheets.find((s) => s.paperId === paper.id);
  if (!marking && !sheet) return null;
  return (
    <div className="grid gap-4">
      {marking && <PaperMarkingCard m={marking} />}
      {sheet && (
        <div className="bg-card rounded-2xl border p-5">
          <AnswerSheetForm paperId={paper.id} url={sheet.url} />
        </div>
      )}
    </div>
  );
}

export function PaperMarkingSkeleton() {
  return <Skeleton className="h-96 rounded-2xl" aria-label="Loading the marking" />;
}
