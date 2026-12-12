import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardPenIcon, UserRoundXIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { MarkingForm, type Counts, type MarkingPaper } from "@/components/member/marking-form";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireCompleteProfile } from "@/lib/auth";
import { formatDate, formatDay, formatNumber } from "@/lib/core/format";
import { uuid } from "@/lib/core/validation";
import { markingLeft, matchExamToPaper, type Logged } from "@/lib/marks/pay";
import { partKind } from "@/lib/marks/types";
import { allRows } from "@/lib/supabase/all-rows";
import { getMarkingRates, MARKING_LABEL, markingKind, setKey, setParts, setTitle } from "@/lib/work/marking";
import { addDays, PART_LABEL } from "@/lib/papers";
import { todayISO } from "@/lib/core/month";
import { createClient } from "@/lib/supabase/server";

type Rates = Awaited<ReturnType<typeof getMarkingRates>>;
type PaperSet = MarkingPaper & { examIds: (string | null)[] };

export const metadata: Metadata = { title: "Log marking" };

/** Marking team: how many MCQ / Essay papers were marked at each centre. */
export default async function MarkingPage({ searchParams }: PageProps<"/work/marking">) {
  const profile = await requireCompleteProfile();
  const asked = uuid.safeParse((await searchParams).exam);
  const supabase = await createClient();

  const rates = await getMarkingRates(supabase, profile.id);
  const rateIds = [rates.mcq?.rateItemId, rates.essay?.rateItemId, rates.full?.rateItemId].filter((x): x is string =>
    Boolean(x),
  );
  const [{ data: paperRows }, { data: centres }, { data: recent }] = await Promise.all([
    supabase
      .from("papers")
      .select("id, title, part, exam_day, handed_over_at, exam_id")
      .eq("kind", "paper")
      .neq("status", "cancelled")
      // Recent exams, plus papers handed over recently (e.g. past papers just added).
      .or(
        `exam_day.gte.${addDays(todayISO(), -120)},exam_day.is.null,handed_over_at.gte.${addDays(todayISO(), -120)}T00:00:00Z`,
      )
      .order("exam_day", { ascending: false })
      .limit(100),
    supabase.from("centres").select("id, name, is_active").order("sort_order").order("name"),
    rateIds.length
      ? supabase
          .from("submissions")
          .select("id, title, quantity, status, created_at")
          .eq("user_id", profile.id)
          .in("rate_item_id", rateIds)
          .order("created_at", { ascending: false })
          .limit(15)
      : Promise.resolve({
          data: [] as { id: string; title: string; quantity: number; status: "pending"; created_at: string }[],
        }),
  ]);

  // Paper sets: "RFP 04 - MCQ" + "RFP 04 - SE & Essay" are marked together as
  // "RFP 04". A set shows once one of its papers was handed over (or its exam day is here).
  const today = todayISO();
  const sets = new Map<string, NonNullable<typeof paperRows>>();
  for (const p of paperRows ?? []) sets.set(setKey(p.title), [...(sets.get(setKey(p.title)) ?? []), p]);
  const papers: PaperSet[] = [...sets.values()]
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

  const desk = asked.success ? await fromDesk(supabase, asked.data, profile.id, rates, papers) : null;
  const shownCentres = (centres ?? []).filter((c) => c.is_active || desk?.start?.counts[c.id]);

  const noRates = !rates.mcq && !rates.essay && !rates.full;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        title="Log marking"
        description="Enter how many papers you marked at each centre. You're paid per marked paper: full, MCQ or Essay."
        actions={
          <Button asChild variant="outline">
            <Link href="/work/new">Other work</Link>
          </Button>
        }
      />

      {noRates ? (
        <EmptyState
          icon={UserRoundXIcon}
          title="No marking rate yet"
          description='An admin needs to give your role the "Full paper marking", "MCQ paper marking" and "Essay paper marking" rates.'
        />
      ) : papers.length === 0 ? (
        <EmptyState
          icon={ClipboardPenIcon}
          title="No papers to mark yet"
          description="Papers show here once they are handed over."
        />
      ) : (
        <Card>
          <CardContent className="space-y-5">
            {desk && (
              <div className="bg-muted/50 space-y-1 rounded-lg p-3 text-sm">
                {desk.notes.map((note) => (
                  <p key={note}>{note}</p>
                ))}
                <Link href={`/admin/marks?exam=${asked.data}`} className="underline underline-offset-4">
                  Back to the Marks desk
                </Link>
              </div>
            )}
            <MarkingForm
              key={asked.data}
              papers={papers}
              centres={shownCentres}
              start={desk?.start}
              canMcq={Boolean(rates.mcq)}
              canEssay={Boolean(rates.essay)}
              canFull={Boolean(rates.full)}
            />
          </CardContent>
        </Card>
      )}

      {(recent ?? []).length > 0 && (
        <Card className="gap-3">
          <CardHeader>
            <CardTitle>Your recent marking</CardTitle>
            <CardDescription>Check here before sending, so nothing is logged twice.</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {(recent ?? []).map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{s.title}</p>
                  <p className="text-muted-foreground text-xs">
                    {formatNumber(s.quantity)} papers · {formatDate(s.created_at)}
                  </p>
                </div>
                <StatusBadge status={s.status} />
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** The papers this person marked on the Marks desk for one exam and has not logged yet. Only fills in the form. */
async function fromDesk(
  supabase: Awaited<ReturnType<typeof createClient>>,
  examId: string,
  me: string,
  rates: Rates,
  papers: PaperSet[],
): Promise<{ notes: string[]; start?: { paperId: string; counts: Counts } } | null> {
  const { data: exam } = await supabase.from("exams").select("id, name").eq("id", examId).maybeSingle();
  if (!exam) return null;
  const paper = matchExamToPaper(exam, papers);
  if (!paper) return { notes: [`${exam.name} is not handed over in Papers yet, so its marking cannot be logged.`] };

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
  const some = Object.keys(result.left).length > 0;
  return {
    notes: [
      some
        ? `Filled in with the papers of ${exam.name} you marked on the Marks desk. Check the numbers before you send.`
        : `There is nothing left to log for ${exam.name} from the Marks desk.`,
      ...(result.logged ? ["What you logged before is left out."] : []),
      ...(result.noHall
        ? [
            `${result.noHall} ${result.noHall === 1 ? "paper has" : "papers have"} no centre yet and cannot be logged. Choose the hall on the Marks desk first.`,
          ]
        : []),
    ],
    start: {
      paperId: paper.id,
      counts: Object.fromEntries(
        Object.entries(result.left).map(([id, c]) => [
          id,
          Object.fromEntries(Object.entries(c).map(([part, n]) => [part, String(n)])),
        ]),
      ),
    },
  };
}
