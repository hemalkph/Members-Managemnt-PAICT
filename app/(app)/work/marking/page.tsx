import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardPenIcon, UserRoundXIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { MarkingForm, type Counts } from "@/components/member/marking-form";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireCompleteProfile } from "@/lib/auth";
import { formatDate, formatNumber } from "@/lib/core/format";
import { uuid } from "@/lib/core/validation";
import { getMarkingRates } from "@/lib/work/marking";
import { deskMarking, loadMarkingPapers, type PaperSet } from "@/lib/work/marking-desk";
import { createClient } from "@/lib/supabase/server";

type Rates = Awaited<ReturnType<typeof getMarkingRates>>;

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
  const [papers, { data: centres }, { data: recent }] = await Promise.all([
    loadMarkingPapers(supabase),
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
  const desk = await deskMarking(supabase, examId, me, rates, papers);
  if (!desk) return null;
  const { exam, paper, result } = desk;
  if (!paper || !result)
    return { notes: [`${exam.name} is not handed over in Papers yet, so its marking cannot be logged.`] };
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
